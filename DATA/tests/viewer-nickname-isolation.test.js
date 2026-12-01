const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {setup}=require('./support/auth');
const {mutate,befriend}=require('./support/social');

async function fixture(t){
 const f=await setup(t),users=[];
 for(const username of ['hiepdao','bondao','outsider-shared']){
  const browser=f.browser();assert.equal((await browser.register(username,{displayName:username})).status,201);
  const login=await browser.login(username);assert.equal(login.status,200);
  users.push({username,browser,id:login.body.user.id,token:await browser.csrf()});
 }
 const[a,b,outsider]=users;await befriend(a,b);
 const created=await mutate(a,'POST','/api/conversations/dm',{recipientId:b.id});assert.equal(created.status,201);
 const id=created.body.conversation.id,path=`/api/conversations/${id}`;
 const save=(actor,nicknames,operationId=randomUUID())=>mutate(actor,'PATCH',`${path}/preferences?contractVersion=2`,{nicknames,operationId});
 const detail=async actor=>{const r=await actor.browser.request(`${path}?contractVersion=2`);assert.equal(r.status,200);return r.body.conversation.nicknames;};
 const events=async actor=>{const r=await actor.browser.request(`${path}/nickname-events?limit=50`);assert.equal(r.status,200);return r.body;};
 const voice=async actor=>{const r=await actor.browser.request('/api/conversations?contractVersion=2&voiceLabels=1&limit=50');assert.equal(r.status,200);return Object.fromEntries(r.body.items.map(v=>[v.userId,v.nickname]));};
 return {f,a,b,outsider,id,path,save,detail,events,voice};
}

test('either member changes self or peer nickname; both viewers and Voice see one shared mapping while historical rows remain intact',async t=>{
 const {f,a,b,id,save,detail,events,voice}=await fixture(t);
 f.db.prepare('INSERT INTO ConversationNicknames(conversation_id,target_user_id,nickname,updated_by) VALUES(?,?,?,NULL)').run(id,b.id,'Unowned historical');
 f.db.prepare('INSERT INTO ViewerConversationNicknames(conversation_id,viewer_user_id,target_user_id,nickname) VALUES(?,?,?,?)').run(id,a.id,b.id,'Private old alias');
 const historical=f.db.prepare('SELECT * FROM ConversationNicknames').all(),privateRows=f.db.prepare('SELECT * FROM ViewerConversationNicknames').all();
 assert.deepEqual(await detail(a),{});assert.deepEqual(await detail(b),{});
 const first=await save(a,{[a.id]:'hip',[b.id]:'Bon Cute'});assert.equal(first.status,200);assert.equal(first.body.nicknameChangeCount,2);
 assert.deepEqual(await detail(a),{[a.id]:'hip',[b.id]:'Bon Cute'});assert.deepEqual(await detail(b),{[a.id]:'hip',[b.id]:'Bon Cute'});
 assert.deepEqual(await voice(a),{[a.id]:'hip',[b.id]:'Bon Cute'});assert.deepEqual(await voice(b),{[a.id]:'hip',[b.id]:'Bon Cute'});
 const second=await save(b,{[a.id]:'Hiep'});assert.equal(second.status,200);assert.equal(second.body.nicknameChangeCount,1);
 assert.deepEqual(await detail(a),{[a.id]:'Hiep',[b.id]:'Bon Cute'});
 const history=await events(a);assert.equal(history.items.length,3);assert.deepEqual(history,await events(b));
 assert.deepEqual(history.items.map(e=>[e.actorId,e.targetId,e.nickname]),[[b.id,a.id,'Hiep'],[a.id,b.id,'Bon Cute'],[a.id,a.id,'hip']]);
 assert.deepEqual(f.db.prepare('SELECT * FROM ConversationNicknames').all(),historical);
 assert.deepEqual(f.db.prepare('SELECT * FROM ViewerConversationNicknames').all(),privateRows);
});

test('clear, no-op, retry and reused operation ID produce exactly the required durable notices',async t=>{
 const {f,a,b,id,save,detail,events}=await fixture(t),operationId=randomUUID();
 const first=await save(a,{[b.id]:'Bon Cute'},operationId);assert.equal(first.status,200);assert.equal(first.body.nicknameChangeCount,1);
 const retry=await save(a,{[b.id]:'Bon Cute'},operationId);assert.equal(retry.status,200);assert.equal(retry.body.nicknameChangeCount,0);
 const noOp=await save(b,{[b.id]:'Bon Cute'});assert.equal(noOp.status,200);assert.equal(noOp.body.nicknameChangeCount,0);
 assert.equal((await events(b)).items.length,1);
 const conflict=await save(a,{[b.id]:'Different'},operationId);assert.equal(conflict.status,409);
 const clear=await save(b,{[b.id]:null});assert.equal(clear.status,200);assert.equal(clear.body.nicknameChangeCount,1);
 assert.deepEqual(await detail(a),{});assert.deepEqual(await detail(b),{});
 const notices=await events(a);assert.equal(notices.items.length,2);assert.equal(notices.items[0].nickname,null);
 const reopened=await f.anotherServer();reopened.cookies=new Map(b.browser.cookies);
 const persisted=await reopened.request(`/api/conversations/${id}/nickname-events?limit=50`);assert.equal(persisted.status,200);assert.deepEqual(persisted.body,notices);
});

test('concurrent edits serialize, leave one shared value, and keep event order and E2EE messages intact',async t=>{
 const {f,a,b,id,save,detail,events}=await fixture(t);
 const before=f.db.prepare('SELECT * FROM Messages').all();
 const results=await Promise.all([save(a,{[b.id]:'First'}),save(b,{[b.id]:'Second'})]);
 assert(results.every(r=>r.status===200));const history=(await events(a)).items;
 assert.equal(history.length,2);assert(history[0].sequence>history[1].sequence);
 assert.equal((await detail(a))[b.id],history[0].nickname);assert.equal((await detail(b))[b.id],history[0].nickname);
 assert.deepEqual(f.db.prepare('SELECT * FROM Messages').all(),before);
});

test('outsiders, forged actors, missing CSRF and foreign event cursors cannot read or mutate another conversation',async t=>{
 const {a,b,outsider,path,save,detail,events}=await fixture(t);
 assert.equal((await save(a,{[b.id]:'Bon Cute'})).status,200);
 const evil={nicknames:{[b.id]:'forged'},operationId:randomUUID(),viewer_user_id:b.id};
 assert.equal((await mutate(a,'PATCH',`${path}/preferences`,evil)).status,400);
 assert.equal((await a.browser.request(`${path}/preferences`,{method:'PATCH',body:{nicknames:{[b.id]:'no proof'},operationId:randomUUID()}})).status,403);
 assert.equal((await outsider.browser.request(`${path}/nickname-events?limit=50`)).status,404);
 assert.equal((await mutate(outsider,'PATCH',`${path}/preferences`,{nicknames:{[b.id]:'outsider'},operationId:randomUUID()})).status,404);
 assert.deepEqual(await detail(b),{[b.id]:'Bon Cute'});assert.equal((await events(b)).items.length,1);
});
