const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {socialFixture,mutate,befriend}=require('./support/social');
const labelsPath='/api/conversations?contractVersion=2&voiceLabels=1&limit=50';
const sorted=items=>items.sort((a,b)=>(a.conversationId+a.userId).localeCompare(b.conversationId+b.userId));
async function direct(actor,peer){await befriend(actor,peer);const r=await mutate(actor,'POST','/api/conversations/dm',{recipientId:peer.id});assert.equal(r.status,201);return r.body.conversation.id;}
async function nickname(actor,id,target,value){const r=await mutate(actor,'PATCH',`/api/conversations/${id}/preferences?contractVersion=2`,{nicknames:{[target.id]:value},operationId:randomUUID()});assert.equal(r.status,200);return r;}

test('Voice labels use shared per-conversation peer nicknames from either editor; room records keep canonical names',async t=>{
 const f=await socialFixture(t),ab=await direct(f.alice,f.bob),cb=await direct(f.carol,f.bob);
 await nickname(f.alice,ab,f.bob,'Bob shared');await nickname(f.bob,ab,f.alice,'Alice shared');
 await nickname(f.carol,cb,f.bob,'Bob for Carol');
 const room=await mutate(f.bob,'POST','/api/voice/rooms/lounge/messages',{body:'Room text',requestId:randomUUID()});assert.equal(room.status,201);
 const before=f.db.prepare('SELECT * FROM VoiceRoomMessages').all();
 const a=await f.alice.browser.request(labelsPath),b=await f.bob.browser.request(labelsPath),c=await f.carol.browser.request(labelsPath);
 assert.deepEqual(sorted(a.body.items),sorted([{conversationId:ab,userId:f.alice.id,nickname:'Alice shared'},{conversationId:ab,userId:f.bob.id,nickname:'Bob shared'}]));
 assert.deepEqual(sorted(b.body.items),sorted([{conversationId:ab,userId:f.alice.id,nickname:'Alice shared'},{conversationId:ab,userId:f.bob.id,nickname:'Bob shared'},
  {conversationId:cb,userId:f.bob.id,nickname:'Bob for Carol'},{conversationId:cb,userId:f.carol.id,nickname:null}]));
 assert.deepEqual(sorted(c.body.items),sorted([{conversationId:cb,userId:f.bob.id,nickname:'Bob for Carol'},{conversationId:cb,userId:f.carol.id,nickname:null}]));
 const abA=await f.alice.browser.request(`/api/conversations/${ab}?contractVersion=2`),abB=await f.bob.browser.request(`/api/conversations/${ab}?contractVersion=2`);
 assert.deepEqual(abA.body.conversation.nicknames,abB.body.conversation.nicknames);
 const history=await f.alice.browser.request('/api/voice/rooms/lounge/messages');assert.equal(history.body.items[0].senderName,'Bob');
 assert(!JSON.stringify(history.body).includes('Bob shared'));assert.deepEqual(f.db.prepare('SELECT * FROM VoiceRoomMessages').all(),before);
});

test('old rows are preserved but never imported; blocked and archived DMs have no Voice alias projection',async t=>{
 const f=await socialFixture(t),ab=await direct(f.alice,f.bob);
 f.db.prepare('INSERT INTO ConversationNicknames(conversation_id,target_user_id,nickname,updated_by) VALUES(?,?,?,NULL)').run(ab,f.bob.id,'Old shared');
 f.db.prepare('INSERT INTO ViewerConversationNicknames(conversation_id,viewer_user_id,target_user_id,nickname) VALUES(?,?,?,?)').run(ab,f.alice.id,f.bob.id,'Old private');
 assert.deepEqual(sorted((await f.alice.browser.request(labelsPath)).body.items),sorted([{conversationId:ab,userId:f.alice.id,nickname:null},{conversationId:ab,userId:f.bob.id,nickname:null}]));
 await nickname(f.bob,ab,f.bob,'New shared');
 assert.deepEqual(sorted((await f.alice.browser.request(labelsPath)).body.items),sorted([{conversationId:ab,userId:f.alice.id,nickname:null},{conversationId:ab,userId:f.bob.id,nickname:'New shared'}]));
 assert.deepEqual(sorted((await f.bob.browser.request(labelsPath)).body.items),sorted([{conversationId:ab,userId:f.alice.id,nickname:null},{conversationId:ab,userId:f.bob.id,nickname:'New shared'}]));
 assert.equal((await mutate(f.alice,'POST','/api/blocks',{userId:f.bob.id})).status,204);
 assert.deepEqual((await f.alice.browser.request(labelsPath)).body.items,[]);
 assert.equal((await mutate(f.alice,'DELETE',`/api/blocks/${f.bob.id}`)).status,204);
 f.db.prepare('UPDATE Conversations SET archived_at=? WHERE conversation_id=?').run(new Date().toISOString(),ab);
 assert.deepEqual((await f.alice.browser.request(labelsPath)).body.items,[]);
});

test('Voice label projection keeps actor-bound pagination and rejects forged query context',async t=>{
 const f=await socialFixture(t),ab=await direct(f.alice,f.bob),ac=await direct(f.alice,f.carol);
 await nickname(f.alice,ab,f.bob,'Bob alias');await nickname(f.carol,ac,f.carol,'Carol alias');
 assert.equal((await f.browser().request(labelsPath)).status,401);
 for(const query of ['voiceLabels=1','contractVersion=1&voiceLabels=1','contractVersion=2&voiceLabels=0','contractVersion=2&voiceLabels=1&viewerId='+f.bob.id])
  assert.equal((await f.alice.browser.request(`/api/conversations?${query}`)).status,400);
 const first=await f.alice.browser.request(labelsPath.replace('limit=50','limit=1'));assert.equal(first.status,200);assert.equal(first.body.items.length,2);assert.ok(first.body.nextCursor);
 const next=await f.alice.browser.request(`${labelsPath}&cursor=${encodeURIComponent(first.body.nextCursor)}`);assert.equal(next.status,200);assert.equal(next.body.items.length,2);
 assert.equal((await f.bob.browser.request(`${labelsPath}&cursor=${encodeURIComponent(first.body.nextCursor)}`)).status,400);
});
