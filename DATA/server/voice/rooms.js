const express = require('express');
const { AuthError } = require('../auth/errors');
const { createSqliteRateLimiter } = require('../auth/rateLimiter');
const { createSocialRepository } = require('../database/socialRepository');
const { createGroupRepository } = require('../database/groupRepository');
const invalid = () => { throw new AuthError('VALIDATION_ERROR',400); };
const notFound = () => { throw new AuthError('NOT_FOUND',404); };
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const idPattern = /^(?:lounge|study-room|dev-corner|g?room-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/;
// Migration 0014 default rows are trigger-immutable in SQLite; map stable IDs to current display names.
const DEFAULT_ROOM_NAMES = Object.freeze({ lounge: 'Lounge', 'study-room': 'Study Room', 'dev-corner': 'Gaming Room' });
function roomName(body,creating) {
    if (!body || typeof body!=='object' || Array.isArray(body) ||
        Object.keys(body).sort().join(',')!==(creating?'name,requestId':'name')) invalid();
    const name=typeof body.name==='string'?body.name.normalize('NFKC').trim().replace(/\s+/gu,' '):'';
    if (!name || name.length>64 || /[\p{Cc}\p{Cf}]/u.test(body.name)) invalid();
    if (creating && (typeof body.requestId!=='string' || !uuid.test(body.requestId))) invalid();
    return name;
}
function createVoiceRooms({db,auth,groupRoomsEnabled=false,legacyVoiceRoomsEnabled=true,limiter=createSqliteRateLimiter(db)}) {
    let cleanup=null;
    const {repositories}=createSocialRepository(db);
    const roomSelect="SELECT r.*,coalesce(nullif(trim(p.display_name),''),nullif(trim(u.display_name),''),u.username) AS owner_name FROM VoiceRooms r LEFT JOIN Users u ON u.user_id=r.owner_id LEFT JOIN UserProfiles p ON p.user_id=r.owner_id";
    const one=db.prepare(roomSelect+' WHERE room_id=?');
    const listScope=db.prepare(roomSelect+" WHERE r.group_id IS ? AND deleted_at IS NULL ORDER BY owner_id IS NOT NULL,CASE room_id WHEN 'lounge' THEN 0 WHEN 'study-room' THEN 1 WHEN 'dev-corner' THEN 2 ELSE 3 END,created_at,room_id");
    const groups=createGroupRepository(db);
    const storeGrant=db.prepare(`INSERT INTO GroupVoiceMediaGrants(room_id,participant_identity,user_id,session_id,retain_until_ms)
        VALUES(?,?,?,?,?) ON CONFLICT(room_id,participant_identity) DO UPDATE
        SET retain_until_ms=max(retain_until_ms,excluded.retain_until_ms)`);
    const removeGrant=db.prepare('DELETE FROM GroupVoiceMediaGrants WHERE room_id=? AND participant_identity=? AND retain_until_ms<=?');
    const canManage=(row,actor,role)=>row.owner_id===actor||role==='owner'||role==='admin';
    const project=(r,actor,role)=>({id:r.room_id,name:!r.owner_id&&DEFAULT_ROOM_NAMES[r.room_id]?DEFAULT_ROOM_NAMES[r.room_id]:r.name,
        description:r.group_id?'Available to active group members.':r.owner_id?'Shared with all signed-in users.':'A shared SecuBuzz voice room.',
        ownerId:r.owner_id,ownerName:r.owner_name??null,createdAt:r.created_at,
        ...(r.group_id?{groupId:r.group_id,canManage:canManage(r,actor,role)}:{})});
    function active(context) {
        if(auth.checkSession(context).status!=='active')throw new AuthError('UNAUTHENTICATED',401);
    }
    function write(context,proof,work) {
        return db.transaction(()=>{
            active(context);
            if(!proof || proof.type!=='session' || proof.userId!==context.userId || proof.sessionId!==context.sessionId)throw new AuthError('CSRF_INVALID',403);
            auth.repository.verifyProof(proof,auth.now());
            return work();
        }).immediate();
    }
    function groupRole(context,groupId) {
        if(!groupRoomsEnabled || typeof groupId!=='string' || !/^[A-Za-z0-9._:@-]{1,256}$/.test(groupId))notFound();
        const role=groups.voiceRoomRole(groupId,context.userId);
        if(!role)notFound();
        return role;
    }
    function get(context,id) {
        if(typeof id!=='string'||!idPattern.test(id))invalid();
        const row=one.get(id);
        if(!row||(!row.group_id&&!legacyVoiceRoomsEnabled))notFound();
        const role=row.group_id?groupRole(context,row.group_id):null;
        return {row,role};
    }
    function managed(context,id) {
        const {row,role}=get(context,id);
        if(!canManage(row,context.userId,role))throw new AuthError('FORBIDDEN',403);
        return row;
    }
    function available(name,groupId,id='') {
        const key=name.toLowerCase();
        if((groupId===null && Object.entries(DEFAULT_ROOM_NAMES).some(([defaultId,defaultName])=>defaultId!==id&&defaultName.toLowerCase()===key)) ||
            db.prepare('SELECT 1 FROM VoiceRooms WHERE group_id IS ? AND name_key=? AND deleted_at IS NULL AND room_id<>?').get(groupId,key,id))throw new AuthError('CONFLICT',409);
    }
    function audit(context,id,groupId,operation) {
        if(groupId)repositories.audit.insert({actor_user_id:context.userId,event_type:'group.voice_room.'+operation,
            source:'voice_rooms',subject_id:id,metadata:{operation,outcome:'confirmed'}});
    }
    return {
        setCleanup(fn){cleanup=fn;},
        authorize(context,id,{includeDeleted=false}={}){
            active(context);const {row}=get(context,id);
            return row.deleted_at&&!includeDeleted?null:{id:row.room_id,...(row.group_id?{groupId:row.group_id}:{})};
        },
        ids(){return legacyVoiceRoomsEnabled?listScope.all(null).map(r=>r.room_id):[];},
        groupIds(context){active(context);return groupRoomsEnabled?groups.voiceRoomIds(context.userId):[];},
        mediaGrants(){return db.prepare(`SELECT grant.room_id AS roomId,participant_identity AS identity,user_id AS userId,
            session_id AS sessionId,retain_until_ms AS retainUntil,r.group_id AS groupId
            FROM GroupVoiceMediaGrants grant JOIN VoiceRooms r ON r.room_id=grant.room_id`).all();},
        recordMediaGrant(context,id,identity,retainUntil){
            db.transaction(()=>{
                active(context);
                const {row}=get(context,id);
                if(!row.group_id||row.deleted_at)notFound();
                storeGrant.run(id,identity,context.userId,context.sessionId,retainUntil);
            }).immediate();
        },
        removeMediaGrant(id,identity,until){removeGrant.run(id,identity,until);},
        deleted(){return db.prepare('SELECT room_id AS id,deleted_at AS deletedAt FROM VoiceRooms WHERE deleted_at IS NOT NULL').all();},
        list(context,groupId=null){active(context);if(groupId===null&&!legacyVoiceRoomsEnabled)notFound();
            const role=groupId===null?null:groupRole(context,groupId);
            return {items:listScope.all(groupId).map(row=>project(row,context.userId,role))};},
        detail(context,id){active(context);const {row,role}=get(context,id);if(row.deleted_at)notFound();return {room:project(row,context.userId,role)};},
        rate(context,writing){const r=limiter.consume([{key:`voice:${writing?'write':'read'}:${context.userId}`,limit:writing?20:120,windowMs:60000}],auth.now());if(!r.allowed){const e=new AuthError('RATE_LIMITED',429);e.retryAfterSeconds=r.retryAfterSeconds;throw e;}},
        create(context,proof,body,groupId=null){const name=roomName(body,true),id=(groupId===null?'room-':'groom-')+body.requestId;return write(context,proof,()=>{
            if(groupId===null&&!legacyVoiceRoomsEnabled)notFound();
            const role=groupId===null?null:groupRole(context,groupId);
            const previous=one.get(id);
            if(previous){if(previous.owner_id!==context.userId||previous.group_id!==groupId||previous.deleted_at||previous.name!==name)throw new AuthError('CONFLICT',409);return {created:false,room:project(previous,context.userId,role)};}
            available(name,groupId);
            if(db.prepare('SELECT count(*) AS n FROM VoiceRooms WHERE group_id IS ? AND deleted_at IS NULL').get(groupId).n>=(groupId===null?200:50) ||
                db.prepare('SELECT count(*) AS n FROM VoiceRooms WHERE group_id IS ? AND owner_id=? AND deleted_at IS NULL').get(groupId,context.userId).n>=10)
                throw new AuthError('RATE_LIMITED',429);
            const now=new Date(auth.now()).toISOString();
            db.prepare('INSERT INTO VoiceRooms(room_id,owner_id,name,name_key,created_at,updated_at,group_id) VALUES(?,?,?,?,?,?,?)').run(id,context.userId,name,name.toLowerCase(),now,now,groupId);
            audit(context,id,groupId,'created');
            return {created:true,room:project(one.get(id),context.userId,role)};
        });},
        rename(context,proof,id,body){const name=roomName(body,false);return write(context,proof,()=>{
            const row=managed(context,id);if(row.deleted_at)notFound();available(name,row.group_id,id);
            db.prepare('UPDATE VoiceRooms SET name=?,name_key=?,updated_at=? WHERE room_id=?').run(name,name.toLowerCase(),new Date(auth.now()).toISOString(),id);
            audit(context,id,row.group_id,'renamed');
            return {room:project(one.get(id),context.userId,row.group_id?groupRole(context,row.group_id):null)};
        });},
        async remove(context,proof,id){write(context,proof,()=>{const row=managed(context,id);if(!row.deleted_at){
            const now=new Date(auth.now()).toISOString();db.prepare('UPDATE VoiceRooms SET deleted_at=?,updated_at=? WHERE room_id=?').run(now,now,id);
            audit(context,id,row.group_id,'deleted');
        }});try { await cleanup?.(id); } catch { throw new AuthError('SERVICE_UNAVAILABLE',503); }},
    };
}
function createVoiceRoomRouter(service,middleware) {
    const r=express.Router();r.use(middleware.requireAuth);
    r.use((req,res,next)=>{try{service.rate(req.auth,!['GET','HEAD'].includes(req.method));next();}catch(e){next(e);}});
    r.use((req,res,next)=>['GET','HEAD'].includes(req.method)?next():middleware.requireCsrf(req,res,next));
    r.use(express.json({limit:'2kb',strict:true,inflate:false}));
    const groupScope=req=>{
        if(Object.keys(req.query).some(key=>key!=='groupId'))invalid();
        return req.query.groupId===undefined?null:req.query.groupId;
    };
    r.get('/',(req,res)=>res.json(service.list(req.auth,groupScope(req))));
    r.post('/',(req,res)=>{const result=service.create(req.auth,req.csrfProof,req.body,groupScope(req));res.status(result.created?201:200).json({room:result.room});});
    r.get('/:id',(req,res)=>res.json(service.detail(req.auth,req.params.id)));
    r.patch('/:id',(req,res)=>res.json(service.rename(req.auth,req.csrfProof,req.params.id,req.body)));
    r.delete('/:id',(req,res,next)=>Promise.resolve(service.remove(req.auth,req.csrfProof,req.params.id)).then(()=>res.status(204).end(),next));
    return r;
}
module.exports={createVoiceRooms,createVoiceRoomRouter};
