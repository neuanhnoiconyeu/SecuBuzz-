import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {TokenVerifier} from 'livekit-server-sdk';
import {DataStack, delay, ORIGIN} from './support/stack.ts';
import {loadLiveKitConfig} from '../../src/livekit/index.ts';
import {catalogRoomName} from '../../src/livekit/config.ts';
import {SERVER_EVENTS} from '../../src/realtime/protocol.ts';
import {groupVoiceRoomId} from '../../../shared/livekit.ts';

test('DATA sessions issue shared-room tokens, enforce owner changes and disconnect deleted rooms without affecting DMs',async()=>{
 const apiKey='synthetic-room-key',apiSecret='synthetic-room-signing-secret-at-least-32';
 const config=loadLiveKitConfig({NODE_ENV:'test',LIVEKIT_ENABLED:'true',LIVEKIT_URL:'ws://localhost:7880',LIVEKIT_API_KEY:apiKey,LIVEKIT_API_SECRET:apiSecret});
 const removed:string[]=[],prepared:{name:string;maxParticipants:number}[]=[];
 config.createRoomService=()=>({async deleteRoom(name:string){removed.push(name);},async createRoom(options:{name:string;maxParticipants:number}){prepared.push(options);}} as unknown as ReturnType<typeof config.createRoomService>);
 const stack=await DataStack.start({bridge:{livekit:config,voiceRoomsEnabled:true}});
 try {
  const a=await stack.person('rooms-a','Alice'),b=await stack.person('rooms-b','Bob');
  const defaults=(await a.browser.request('/api/voice/rooms')).body.items;
  assert.deepEqual(defaults.map((r:{id:string;name:string})=>[r.id,r.name]),[['lounge','Lounge'],['study-room','Study Room'],['dev-corner','Gaming Room']]);
  const requestId=randomUUID();
  const created=await a.browser.mutate('POST','/api/voice/rooms',{name:'Shared room',requestId});assert.equal(created.status,201);
  const id=created.body.room.id;
  for(const actor of [a,b]){
   for(const roomId of [id,'lounge','study-room','dev-corner']){
    const response=await actor.browser.mutate('POST','/api/voice/token',{roomId});assert.equal(response.status,200);
    const claims=await new TokenVerifier(apiKey,apiSecret).verify(response.body.token);
    assert.equal(claims.name,actor.displayName);assert.equal(claims.video?.room,catalogRoomName(roomId));
    assert.equal(claims.video?.canPublishData,false);assert.deepEqual(claims.video?.canPublishSources,['microphone','camera','screen_share']);assert.ok((claims.exp as number)-(claims.nbf as number)<=30);
   }
  }
  assert.equal((await b.browser.mutate('DELETE',`/api/voice/rooms/${id}`)).status,403);assert.equal(removed.length,0);
  assert.equal(prepared.length,8);assert.ok(prepared.every(room=>room.maxParticipants===32));
  assert.equal((await a.browser.mutate('PATCH',`/api/voice/rooms/${id}`,{name:'Renamed room'})).status,200);
  assert.ok((await b.browser.request('/api/voice/rooms')).body.items.some((r:{name:string})=>r.name==='Renamed room'));
  assert.equal((await a.browser.mutate('DELETE',`/api/voice/rooms/${id}`)).status,204);assert.ok(removed.includes(catalogRoomName(id)));
  assert.equal((await b.browser.mutate('POST','/api/voice/token',{roomId:id})).status,403);
  assert.equal((await b.browser.mutate('POST','/api/voice/token',{roomId:'unknown'})).status,403);
  assert.equal((await b.browser.request('/api/voice/token',{method:'POST',body:{roomId:'lounge'}})).status,403);
  assert.equal(stack.data.application.db.prepare('SELECT count(*) n FROM Conversations').get().n,0);
  assert.equal(stack.data.application.db.prepare('SELECT count(*) n FROM Messages').get().n,0);
 }finally{await stack.close();}
});

test('pre-join /api/voice/presence and voice-room:presence reflect live room membership, filter blocked users, update DB avatars, and report unavailable honestly',async()=>{
 const apiKey='synthetic-room-key',apiSecret='synthetic-room-signing-secret-at-least-32';
 const config=loadLiveKitConfig({NODE_ENV:'test',LIVEKIT_ENABLED:'true',LIVEKIT_URL:'ws://localhost:7880',LIVEKIT_API_KEY:apiKey,LIVEKIT_API_SECRET:apiSecret});
 const activeByRoom=new Map<string,Array<{identity:string;name:string;metadata?:string}>>();
 let simulateOutage=false;
 config.createRoomService=()=>({
  async createRoom(){},
  async deleteRoom(){},
  async listRooms(names?:string[]){
   if(simulateOutage)throw new Error('LiveKit unreachable');
   const keys=names?.length?names:[...activeByRoom.keys()];
   return keys.filter(name=>(activeByRoom.get(name)?.length??0)>0).map(name=>({name,numParticipants:activeByRoom.get(name)!.length}));
  },
  async listParticipants(roomName:string){
   if(simulateOutage)throw new Error('LiveKit unreachable');
   return activeByRoom.get(roomName)??[];
  },
 } as unknown as ReturnType<typeof config.createRoomService>);

 const stack=await DataStack.start({bridge:{livekit:config,voiceRoomsEnabled:true}});
 try{
  const alice=await stack.person('pres-a','Alice Viewer');
  const bob=await stack.person('pres-b','Bob Speaker');
  const carol=await stack.person('pres-c','Carol Blocked');
  const viewerSocket=await stack.connect(alice);

  assert.equal((await fetch(`${stack.url}/api/voice/presence`,{headers:{Origin:ORIGIN}})).status,401);
  assert.equal((await alice.browser.request('/api/voice/presence',{headers:{Origin:'http://evil.invalid'}})).status,403);

  // Empty rooms return status:available with count 0
  const empty=await alice.browser.request('/api/voice/presence');
  assert.equal(empty.status,200);
  assert.equal(empty.body.status,'available');
  assert.equal(empty.body.rooms.lounge.count,0);

  // Realtime applies room authorization as REST does; an unknown room must not leak a preview.
  const guardedAt=viewerSocket.mark(),guardVersion={epoch:randomUUID(),sequence:1};
  await stack.bridge.realtime.notifyVoiceRoomPresence({status:'available',version:guardVersion,rooms:{
   lounge:{count:0,participants:[]},
   'missing-room':{count:1,participants:[{id:bob.id,userId:bob.id,displayName:'Private Room Member',avatar:'initials',avatarUrl:null}]},
  }});
  const guarded=await viewerSocket.waitFor(SERVER_EVENTS.voiceRoomPresence,(e:{version?:{epoch:string}})=>e.version?.epoch===guardVersion.epoch,{since:guardedAt});
  assert.equal(guarded.rooms['missing-room'],undefined);
  assert.equal(guarded.rooms.lounge.count,0);

  // Bob and Carol join Lounge in LiveKit; Alice blocks Carol
  assert.equal((await alice.browser.mutate('POST','/api/blocks',{userId:carol.id})).status,204);
  assert.equal((await bob.browser.mutate('PATCH','/api/users/me',{displayName:'Bob Fresh'})).status,200);
  activeByRoom.set(catalogRoomName('lounge'),[
   {identity:'id-bob',name:'Stale Bob Name',metadata:JSON.stringify({userId:bob.id,avatar:'star',avatarUrl:null})},
   {identity:'id-carol',name:'Carol Blocked',metadata:JSON.stringify({userId:carol.id,avatar:'initials',avatarUrl:null})},
  ]);

  // Alice receives filtered pre-join GET /api/voice/presence without joining LiveKit
  const loaded=await alice.browser.request('/api/voice/presence');
  assert.equal(loaded.status,200);
  assert.equal(loaded.body.status,'available');
  assert.equal(loaded.body.rooms.lounge.count,1);
  assert.equal(loaded.body.rooms.lounge.participants[0].userId,bob.id);
  assert.equal(loaded.body.rooms.lounge.participants[0].displayName,'Bob Fresh');

  // Trigger voice token mint -> realtime pushes voice-room:presence to unjoined viewer Alice
  const mark=viewerSocket.mark();
  const tokenRes=await bob.browser.mutate('POST','/api/voice/token',{roomId:'study-room'});
  assert.equal(tokenRes.status,200);
  activeByRoom.set(catalogRoomName('study-room'),[
   {identity:'id-bob-2',name:'Bob Fresh',metadata:JSON.stringify({userId:bob.id,avatar:'star',avatarUrl:null})},
  ]);
  const event=await viewerSocket.waitFor(SERVER_EVENTS.voiceRoomPresence,(e:{status?:string;rooms?:Record<string,{count:number}>})=>e.status==='available'&&(e.rooms?.['study-room']?.count??0)===1,{since:mark});
  assert.equal(event.rooms['study-room'].participants[0].displayName,'Bob Fresh');
  assert.equal(event.rooms.lounge.count,1);

  // An unexpected LiveKit leave is observed by the central collector without another token request.
  const leftAt=viewerSocket.mark();
  activeByRoom.delete(catalogRoomName('study-room'));
  const left=await viewerSocket.waitFor(SERVER_EVENTS.voiceRoomPresence,(e:{status?:string;rooms?:Record<string,{count:number}>})=>e.status==='available'&&e.rooms?.['study-room']?.count===0,{since:leftAt,timeoutMs:6_000});
  assert.ok(left.version.sequence>event.version.sequence);
  const joinedAt=viewerSocket.mark();
  activeByRoom.set(catalogRoomName('study-room'),[
   {identity:'id-bob-reconnected',name:'Untrusted stale label',metadata:JSON.stringify({userId:bob.id})},
  ]);
  const rejoined=await viewerSocket.waitFor(SERVER_EVENTS.voiceRoomPresence,(e:{rooms?:Record<string,{count:number}>})=>e.rooms?.['study-room']?.count===1,{since:joinedAt,timeoutMs:6_000});
  assert.equal(rejoined.rooms['study-room'].participants[0].displayName,'Bob Fresh');
  assert.equal(rejoined.rooms.lounge.count,1);

  // A newly connected, unjoined viewer receives an unchanged snapshot through the bounded heartbeat.
  const lateViewer=await stack.connect(alice);
  const heartbeat=await lateViewer.waitFor(SERVER_EVENTS.voiceRoomPresence,(e:{rooms?:Record<string,{count:number}>})=>e.rooms?.['study-room']?.count===1,{timeoutMs:14_000});
  assert.ok(heartbeat.version.sequence>rejoined.version.sequence);
  assert.equal(heartbeat.rooms.lounge.count,1);

  // LiveKit outage reports status:unavailable rather than faking 0
  simulateOutage=true;
  const outage=await alice.browser.request('/api/voice/presence');
  assert.equal(outage.status,200);
  assert.equal(outage.body.status,'unavailable');
  assert.deepEqual(outage.body.rooms,{});
  assert.equal(outage.body.version.epoch,loaded.body.version.epoch);
  assert.ok(outage.body.version.sequence>loaded.body.version.sequence);
  viewerSocket.socket.disconnect();
  await delay(30);
 }finally{await stack.close();}
});

test('group-scoped voice rooms authorize on active membership, stay out of the community catalog and broadcast, and appear only in per-viewer presence',async()=>{
 const apiKey='synthetic-room-key',apiSecret='synthetic-room-signing-secret-at-least-32';
 const config=loadLiveKitConfig({NODE_ENV:'test',LIVEKIT_ENABLED:'true',LIVEKIT_URL:'ws://localhost:7880',LIVEKIT_API_KEY:apiKey,LIVEKIT_API_SECRET:apiSecret});
 const activeByRoom=new Map<string,Array<{identity:string;name:string;metadata?:string}>>();
 config.createRoomService=()=>({
  async createRoom(){},
  async deleteRoom(){},
  async listRooms(names?:string[]){
   const keys=names?.length?names:[...activeByRoom.keys()];
   return keys.filter(name=>(activeByRoom.get(name)?.length??0)>0).map(name=>({name,numParticipants:activeByRoom.get(name)!.length}));
  },
  async listParticipants(roomName:string){return activeByRoom.get(roomName)??[];},
  async removeParticipant(roomName:string,identity:string){
   activeByRoom.set(roomName,(activeByRoom.get(roomName)??[]).filter(participant=>participant.identity!==identity));
  },
 } as unknown as ReturnType<typeof config.createRoomService>);

 const stack=await DataStack.start({
  // Group management rides DATA's feature gate; the injected object is test-harness
  // configuration with the same shape loadFeatureConfig produces.
  dependencies:{features:{groupApi:true,groupMessaging:true,groups:{maxMembers:50,maxPendingInvitationsPerGroup:20,maxPendingInvitationsPerInvitee:10}}},
  bridge:{livekit:config,voiceRoomsEnabled:true}});
 try{
  const alice=await stack.person('grp-a','Alice Owner');
  const bob=await stack.person('grp-b','Bob Member');
  const carol=await stack.person('grp-c','Carol Outsider');

  const created=await alice.browser.mutate('POST','/api/groups',{name:'Voice Group',description:null});
  assert.equal(created.status,201,JSON.stringify(created.body));
  const groupId=created.body.group.id as string;
  const roomId=groupVoiceRoomId(groupId);

  // Active members receive catalog-path tokens that map to the hashed group room name.
  const ownerToken=await alice.browser.mutate('POST','/api/voice/token',{roomId});
  assert.equal(ownerToken.status,200,JSON.stringify(ownerToken.body));
  const claims=await new TokenVerifier(apiKey,apiSecret).verify(ownerToken.body.token);
  assert.equal(claims.name,'Alice Owner');
  assert.equal(claims.video?.room,catalogRoomName(roomId));
  assert.equal(claims.video?.canPublishData,false);

  // Non-members are refused, and malformed group ids fail closed like unknown rooms.
  assert.equal((await carol.browser.mutate('POST','/api/voice/token',{roomId})).status,403);
  assert.equal((await alice.browser.mutate('POST','/api/voice/token',{roomId:'group-not-a-uuid'})).status,403);
  assert.equal((await alice.browser.mutate('POST','/api/voice/token',{roomId:'group-'})).status,403);

  // Membership granted through the invitation flow admits a second member.
  const invite=await alice.browser.mutate('POST',`/api/groups/${groupId}/invitations`,{userId:bob.id});
  assert.equal(invite.status,201,JSON.stringify(invite.body));
  const pending=await bob.browser.request('/api/groups/invitations');
  const invitationId=pending.body.items.find((item:{groupId:string})=>item.groupId===groupId)?.id;
  assert.ok(invitationId,'pending invitation is listed');
  assert.equal((await bob.browser.mutate('POST',`/api/groups/invitations/${invitationId}/accept`)).status,200);
  const memberToken=await bob.browser.mutate('POST','/api/voice/token',{roomId});
  assert.equal(memberToken.status,200);
  assert.equal((await new TokenVerifier(apiKey,apiSecret).verify(memberToken.body.token)).video?.room,catalogRoomName(roomId));

  // Group rooms never leak into the community catalog or its broadcast presence.
  const catalog=(await alice.browser.request('/api/voice/rooms')).body.items;
  assert.ok(!catalog.some((room:{id:string})=>room.id===roomId));
  const viewerSocket=await stack.connect(alice);
  const mark=viewerSocket.mark();
  activeByRoom.set(catalogRoomName(roomId),[
   {identity:ownerToken.body.participantIdentity,name:'Alice Live',metadata:JSON.stringify({userId:alice.id,avatar:'initials',avatarUrl:null})},
  ]);
  await bob.browser.mutate('POST','/api/voice/token',{roomId:'lounge'});
  const broadcast=await viewerSocket.waitFor(SERVER_EVENTS.voiceRoomPresence,(e:{status?:string;rooms?:Record<string,unknown>})=>e.status==='available',{since:mark,timeoutMs:6_000});
  assert.equal(broadcast.rooms[roomId],undefined);
  assert.ok('lounge' in broadcast.rooms);

  // Per-viewer HTTP presence includes the member's group room with live occupancy...
  const ownerPresence=await alice.browser.request('/api/voice/presence');
  assert.equal(ownerPresence.status,200);
  assert.equal(ownerPresence.body.status,'available');
  assert.equal(ownerPresence.body.rooms[roomId]?.count??0,1);
  assert.equal(ownerPresence.body.rooms[roomId]?.participants?.[0]?.userId,alice.id);

  // ...while a non-member never sees the room id at all.
  const outsiderPresence=await carol.browser.request('/api/voice/presence');
  assert.equal(outsiderPresence.status,200);
  assert.equal(outsiderPresence.body.status,'available');
  assert.ok(!(roomId in outsiderPresence.body.rooms));
  assert.ok('lounge' in outsiderPresence.body.rooms);

  // Removed membership revokes both further admission and an established media session.
  const roomName = catalogRoomName(roomId);
  activeByRoom.get(roomName)!.push({identity:memberToken.body.participantIdentity,name:'Bob Live'});
  const removed=await alice.browser.mutate('DELETE',`/api/groups/${groupId}/members/${bob.id}`);
  assert.ok([200,204].includes(removed.status),`remove member: ${removed.status}`);
  assert.equal((await bob.browser.mutate('POST','/api/voice/token',{roomId})).status,403);
  const removedPresence=await bob.browser.request('/api/voice/presence');
  assert.equal(removedPresence.body.status,'available');
  assert.ok(!(roomId in removedPresence.body.rooms));
  for(let attempt=0;attempt<30 && activeByRoom.get(roomName)?.some(person=>person.identity===memberToken.body.participantIdentity);attempt++)await delay(100);
  assert.deepEqual(activeByRoom.get(roomName)?.map(person=>person.identity),[ownerToken.body.participantIdentity]);
  assert.equal((await alice.browser.mutate('POST','/api/auth/logout')).status,204);
  for(let attempt=0;attempt<30 && activeByRoom.get(roomName)?.length;attempt++)await delay(100);
  assert.equal(activeByRoom.get(roomName)?.length,0);

  viewerSocket.socket.disconnect();
  await delay(30);
 }finally{await stack.close();}
});
