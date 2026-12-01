const { createSocialRepository } = require('../database/socialRepository');
const { createHash, randomUUID } = require('node:crypto');
const { createSqliteRateLimiter } = require('../auth/rateLimiter');
const { AuthError } = require('../auth/errors');
const v = require('./validation');
const notFound = () => { throw new AuthError('NOT_FOUND',404); };
const forbidden = () => { throw new AuthError('FORBIDDEN',403); };

function timestamp(value) {
    const text=typeof value==='string' && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value) ? value.replace(' ','T')+'Z' : value;
    const parsed=Date.parse(text);
    if (!Number.isFinite(parsed)) throw new AuthError('INTERNAL_ERROR',500);
    return new Date(parsed).toISOString();
}
function project(row, nicknames = {}, contractVersion = 1) {
    const participant=(id,username,displayName,avatar,sha256)=>{
        const result={id,username,displayName,avatar};
        if(contractVersion===2)result.avatarUrl=sha256 ? `/api/users/${id}/avatar?v=${sha256.slice(0,12)}` : null;
        return result;
    };
    const result={id:row.conversation_id,type:'direct',participants:[
        participant(row.dm_user_low,row.low_username,row.low_display_name,row.low_avatar,row.low_avatar_sha256),
        participant(row.dm_user_high,row.high_username,row.high_display_name,row.high_avatar,row.high_avatar_sha256)],
    createdAt:timestamp(row.created_at),updatedAt:timestamp(row.updated_at),interactionAllowed:Boolean(row.interaction_allowed)};
    if(contractVersion===2){
        result.themeId=row.theme_id || 'default';
        result.nicknames=nicknames;
    }
    return result;
}

/** Conversation policy over the existing injected DAL; no messages, sockets or second store. */
function createConversationService({db,auth,limiter=createSqliteRateLimiter(db)}) {
    const social=createSocialRepository(db);
    const repositories=social.repositories;
    const conversations=repositories.conversations;
    function activeContext(context) {
        const result=auth.checkSession({sessionId:context.sessionId,userId:context.userId});
        if (result.status!=='active') throw new AuthError(result.status==='expired' ? 'SESSION_EXPIRED' : 'UNAUTHENTICATED',401);
    }
    function read(context,work) { return social.read(()=>{activeContext(context);return work(context.userId);}); }
    function write(context,proof,work) {
        return social.write(()=>{
            activeContext(context);
            if (!proof || proof.type!=='session' || proof.sessionId!==context.sessionId || proof.userId!==context.userId) throw new AuthError('CSRF_INVALID',403);
            auth.repository.verifyProof(proof,auth.now());
            return work(context.userId);
        });
    }
    function authorized(actor,id,interaction=false) {
        const row=conversations.getDirectForUser(actor,id);
        if (!row) notFound();
        if (interaction && !row.interaction_allowed) forbidden();
        return row;
    }
    function authorizeInTransaction(context,id,{interaction=false}={}) {
        if (!db.inTransaction) throw new TypeError('Conversation authorization requires the caller transaction.');
        v.conversationId(id); activeContext(context);
        const row=authorized(context.userId,id,interaction);
        return {conversationId:row.conversation_id,type:'direct',participantIds:[row.dm_user_low,row.dm_user_high],
            recipientId:row.dm_user_low===context.userId ? row.dm_user_high : row.dm_user_low,interactionAllowed:Boolean(row.interaction_allowed)};
    }
    function synchronous(work,...args) {
        if (typeof work!=='function' || work.constructor?.name==='AsyncFunction') throw new TypeError('Conversation work must be synchronous.');
        const result=work(...args);
        if (result && typeof result.then==='function') throw new TypeError('Conversation work must be synchronous.');
        return result;
    }
    return {
        repositories,
        // DB-4B can re-use this policy within its own immediate message transaction.
        authorizeInTransaction,
        withInteraction(context,proof,id,work) {
            if (typeof work!=='function' || work.constructor?.name==='AsyncFunction') throw new TypeError('Conversation work must be synchronous.');
            return write(context,proof,()=>synchronous(work,authorizeInTransaction(context,id,{interaction:true}),repositories));
        },
        rate(operation,context,source) {
            const buckets=operation==='read' ? [{key:`conversations:read:${context.userId}`,limit:120,windowMs:60000}] :
                [{key:`conversations:write:${context.userId}`,limit:60,windowMs:60000},{key:`conversations:write-source:${source}`,limit:120,windowMs:60000}];
            const result=limiter.consume(buckets,auth.now());
            if (!result.allowed) {const error=new AuthError('RATE_LIMITED',429);error.retryAfterSeconds=result.retryAfterSeconds;throw error;}
        },
        createDirect(context,proof,body,input={}) {
            const contractVersion=v.contractVersion(input);
            const recipient=v.recipient(body);
            if (recipient===context.userId) v.invalid('recipientId');
            return write(context,proof,actor=>{
                if (!social.active(recipient) || social.isBlocked(actor,recipient)) notFound();
                let existing=conversations.findDirect(actor,recipient);
                const created=!existing;
                const authenticated=existing?.origin==='authenticated';
                if (!authenticated && !social.friendship(actor,recipient)) forbidden();
                if (existing) {
                    // Never repair missing/left members or revive an archive through creation.
                    const members=repositories.members.list(existing.conversation_id);
                    if (existing.archived_at!==null || members.length!==2 || members.some(member=>member.left_at!==null || member.role!=='member') ||
                        !members.some(member=>member.user_id===actor) || !members.some(member=>member.user_id===recipient)) notFound();
                    v.conversationId(existing.conversation_id);
                    if (!authenticated) conversations.activateDirect(existing.conversation_id,new Date(auth.now()).toISOString());
                } else {
                    existing=conversations.createAuthenticatedDirect(actor,recipient);
                }
                if (!authenticated) repositories.audit.insert({actor_user_id:actor,event_type:'conversation.direct.ready',source:'conversations',subject_id:existing.conversation_id,
                    metadata:{operation:'direct.ready',outcome:'confirmed'}});
                const nicknames=conversations.nicknamesFor([existing.conversation_id]).get(existing.conversation_id) || {};
                return {created,conversation:project(authorized(actor,existing.conversation_id),nicknames,contractVersion)};
            });
        },
        detail(context,id,input={}) {
            const contractVersion=v.contractVersion(input);v.conversationId(id);
            return read(context,actor=>{
                const row=authorized(actor,id);
                const nicknames=conversations.nicknamesFor([id]).get(id) || {};
                return {conversation:project(row,nicknames,contractVersion)};
            });
        },
        list(context,input) {
            const pagination=v.page(input,context.userId);
            return read(context,actor=>{
                const rows=conversations.listDirectForUser(actor,pagination);
                const visible=rows.slice(0,pagination.limit);
                const last=visible.at(-1);
                const nextCursor=rows.length>pagination.limit ? Buffer.from(JSON.stringify({v:1,context:pagination.context,
                    last:[last.updated_at,last.conversation_id]})).toString('base64url') : null;
                // Both Messenger and Voice read only the new shared store. Historical rows
                // remain preserved without silently choosing a prior viewer's alias.
                if(pagination.voiceLabels){
                    // Include canonical (null) candidates so a nickname from one DM cannot
                    // silently win over the same person's unchanged name in another DM.
                    const nicknameMap=conversations.nicknamesFor(visible.map(row=>row.conversation_id));
                    const items=visible.flatMap(row=>[row.dm_user_low,row.dm_user_high].map(userId=>({
                        conversationId:row.conversation_id,userId,nickname:nicknameMap.get(row.conversation_id)?.[userId]??null,
                    })));
                    return {viewerId:actor,items,nextCursor};
                }
                const nicknameMap=conversations.nicknamesFor(visible.map(row=>row.conversation_id));
                return {items:visible.map(row=>project(row,nicknameMap.get(row.conversation_id) || {},pagination.contractVersion)),nextCursor};
            });
        },
        nicknameEvents(context,id,input={}) {
            v.conversationId(id);v.query(input,['limit','cursor']);
            const limit=input.limit===undefined?50:/^[1-9][0-9]?$/.test(input.limit)?Number(input.limit):0;
            if(limit<1||limit>50)v.invalid('limit');
            const scope=createHash('sha256').update(JSON.stringify([context.userId,id,'nickname-events-v1'])).digest('hex');
            let cursor=null;
            if(input.cursor!==undefined){
                if(typeof input.cursor!=='string'||input.cursor.length>512||!/^[A-Za-z0-9_-]+$/.test(input.cursor))v.invalid('cursor');
                try{cursor=JSON.parse(Buffer.from(input.cursor,'base64url').toString('utf8'));}catch{v.invalid('cursor');}
                if(!cursor||Object.keys(cursor).sort().join(',')!=='before,highWater,scope'||cursor.scope!==scope||
                    !Number.isSafeInteger(cursor.before)||cursor.before<1||!Number.isSafeInteger(cursor.highWater)||cursor.highWater<0||
                    cursor.before>cursor.highWater)v.invalid('cursor');
            }
            return read(context,actor=>{
                authorized(actor,id);
                const highWater=cursor?.highWater??db.prepare('SELECT coalesce(max(event_seq),0) AS n FROM ConversationNicknameEvents WHERE conversation_id=?').get(id).n;
                const rows=db.prepare(`SELECT event_id,event_seq,actor_user_id,target_user_id,actor_name,target_name,nickname,created_at
                    FROM ConversationNicknameEvents WHERE conversation_id=? AND event_seq<=? AND (? IS NULL OR event_seq<?)
                    ORDER BY event_seq DESC LIMIT ?`).all(id,highWater,cursor?.before??null,cursor?.before??null,limit+1);
                const items=rows.slice(0,limit).map(row=>({eventId:row.event_id,sequence:row.event_seq,actorId:row.actor_user_id,
                    targetId:row.target_user_id,actorName:row.actor_name,targetName:row.target_name,nickname:row.nickname,timestamp:row.created_at}));
                const nextCursor=rows.length>limit?Buffer.from(JSON.stringify({scope,highWater,before:items.at(-1).sequence})).toString('base64url'):null;
                return {items,nextCursor};
            });
        },
        updatePreferences(context,proof,id,body,input={}) {
            const contractVersion=v.contractVersion(input);v.conversationId(id);
            return this.withInteraction(context,proof,id,capability=>{
                const patch=v.preferencesPatch(body,capability.participantIds);
                const at=new Date(auth.now()).toISOString();
                if(patch.themeId!==undefined)conversations.setTheme(id,patch.themeId,context.userId,at);
                let nicknameChangeCount=0;
                if(patch.nicknames){
                    const fingerprint=createHash('sha256').update(JSON.stringify(Object.entries(patch.nicknames).sort(([a],[b])=>a.localeCompare(b)))).digest('hex');
                    const prior=db.prepare('SELECT fingerprint,change_count FROM ConversationNicknameOperations WHERE conversation_id=? AND actor_user_id=? AND operation_id=?')
                        .get(id,context.userId,patch.operationId);
                    if(prior){
                        if(prior.fingerprint!==fingerprint)throw new AuthError('IDEMPOTENCY_CONFLICT',409);
                    }else{
                        const row=authorized(context.userId,id);
                        const name=uid=>uid===row.dm_user_low?row.low_display_name:row.high_display_name;
                        for(const [targetId,nickname] of Object.entries(patch.nicknames)){
                            if(!conversations.setNickname(id,targetId,nickname,context.userId,at))continue;
                            db.prepare(`INSERT INTO ConversationNicknameEvents(event_id,conversation_id,actor_user_id,target_user_id,actor_name,target_name,nickname,created_at)
                                VALUES(?,?,?,?,?,?,?,?)`).run(randomUUID(),id,context.userId,targetId,name(context.userId),name(targetId),nickname,at);
                            nicknameChangeCount++;
                        }
                        db.prepare('INSERT INTO ConversationNicknameOperations(conversation_id,actor_user_id,operation_id,fingerprint,change_count,created_at) VALUES(?,?,?,?,?,?)')
                            .run(id,context.userId,patch.operationId,fingerprint,nicknameChangeCount,at);
                        if(nicknameChangeCount)db.prepare('UPDATE Conversations SET updated_at=? WHERE conversation_id=?').run(at,id);
                    }
                }
                repositories.audit.insert({actor_user_id:context.userId,event_type:'conversation.preferences.updated',source:'conversations',subject_id:id,
                    metadata:{operation:'preferences.updated',outcome:'confirmed'}});
                const nicknames=conversations.nicknamesFor([id]).get(id) || {};
                return {conversation:project(authorized(context.userId,id),nicknames,contractVersion),
                    ...(patch.nicknames ? {nicknameChangeCount} : {})};
            });
        }
    };
}
module.exports={createConversationService};
