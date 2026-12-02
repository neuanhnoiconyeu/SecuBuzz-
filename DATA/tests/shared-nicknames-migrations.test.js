const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {fixture,temporary}=require('./support/database');
const {migrate,loadPinnedMigrations}=require('../server/database/migrate');

test('0021 adds empty shared nickname, event and retry tables without importing historical or v20 viewer rows',t=>{
 const {db}=fixture(t,{migrate:false}),directory=temporary(t);
 for(const migration of loadPinnedMigrations('fullstack').filter(entry=>entry.version<=20))fs.writeFileSync(path.join(directory,migration.name),migration.sql);
 assert.equal(migrate(db,{directory}).version,20);
 for(const id of ['a','b'])db.prepare('INSERT INTO Users(user_id,username,display_name) VALUES(?,?,?)').run(id,id,id);
 db.prepare("INSERT INTO Conversations(conversation_id,kind,dm_user_low,dm_user_high) VALUES('dm','direct','a','b')").run();
 db.prepare("INSERT INTO ConversationNicknames(conversation_id,target_user_id,nickname,updated_by) VALUES('dm','b','historical',NULL)").run();
 db.prepare("INSERT INTO ViewerConversationNicknames(conversation_id,viewer_user_id,target_user_id,nickname) VALUES('dm','a','b','private')").run();
 const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name<>'SchemaMigrations'").all().map(row=>row.name);
 const before=Object.fromEntries(tables.map(name=>[name,db.prepare(`SELECT * FROM "${name}"`).all()]));
 const oldLedger=db.prepare('SELECT * FROM SchemaMigrations ORDER BY version').all();
 assert.deepEqual(migrate(db),{version:27,applied:loadPinnedMigrations('fullstack').slice(20).map(m=>m.name)});
 for(const name of tables)assert.deepEqual(db.prepare(`SELECT * FROM "${name}"`).all(),
    name==='VoiceRooms'?before[name].map(room=>({...room,group_id:null})):before[name],name);
 assert.deepEqual(db.prepare('SELECT * FROM SchemaMigrations WHERE version<=20 ORDER BY version').all(),oldLedger);
 for(const name of ['SharedConversationNicknames','ConversationNicknameEvents','ConversationNicknameOperations'])
  assert.equal(db.prepare(`SELECT count(*) AS n FROM "${name}"`).get().n,0,name);
 assert.equal(db.pragma('integrity_check',{simple:true}),'ok');assert.deepEqual(db.pragma('foreign_key_check'),[]);
 assert.deepEqual(migrate(db),{version:27,applied:[]});
});
