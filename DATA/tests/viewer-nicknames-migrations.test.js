const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {fixture,temporary}=require('./support/database');const {migrate,loadPinnedMigrations}=require('../server/database/migrate');
const snap=(db,table)=>db.prepare('SELECT * FROM "'+table.replaceAll('"','""')+'"').all().map(r=>JSON.stringify(r)).sort();
test('0020 adds an empty viewer-keyed table and preserves every v19 row, historical writer and old ledger timestamp on repeat',t=>{
 const {db}=fixture(t,{migrate:false});const dir=temporary(t);for(const m of loadPinnedMigrations('fullstack').filter(m=>m.version<=19))fs.writeFileSync(path.join(dir,m.name),m.sql);assert.equal(migrate(db,{directory:dir}).version,19);
 db.prepare('INSERT INTO Users(user_id,username,display_name) VALUES(?,?,?)').run('a','a','A');db.prepare('INSERT INTO Users(user_id,username,display_name) VALUES(?,?,?)').run('b','b','B');
 db.prepare("INSERT INTO Conversations(conversation_id,kind,dm_user_low,dm_user_high) VALUES('nick-dm','direct','a','b')").run();
 db.prepare('INSERT INTO ConversationNicknames(conversation_id,target_user_id,nickname,updated_by) VALUES(?,?,?,?)').run('nick-dm','a','unknown owner',null);
 db.prepare('INSERT INTO ConversationNicknames(conversation_id,target_user_id,nickname,updated_by) VALUES(?,?,?,?)').run('nick-dm','b','last writer only','b');
 const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r=>r.name);const before=Object.fromEntries(tables.map(n=>[n,snap(db,n)]));
 assert.deepEqual(migrate(db),{version:27,applied:loadPinnedMigrations('fullstack').slice(19).map(m=>m.name)});
 for(const table of tables)if(table!=='SchemaMigrations')assert.deepEqual(snap(db,table),
    table==='VoiceRooms'?before[table].map(row=>JSON.stringify({...JSON.parse(row),group_id:null})).sort():before[table],table);
 assert.deepEqual(db.prepare('SELECT * FROM SchemaMigrations WHERE version<=19 ORDER BY version').all().map(r=>JSON.stringify(r)).sort(),before.SchemaMigrations);
 assert.equal(db.prepare('SELECT count(*) AS n FROM ViewerConversationNicknames').get().n,0);assert.deepEqual(migrate(db),{version:27,applied:[]});
 assert.equal(db.pragma('integrity_check',{simple:true}),'ok');assert.deepEqual(db.pragma('foreign_key_check'),[]);
 const key=db.pragma('table_info(ViewerConversationNicknames)').filter(r=>r.pk).sort((a,b)=>a.pk-b.pk).map(r=>r.name);assert.deepEqual(key,['conversation_id','viewer_user_id','target_user_id']);
 const insert=db.prepare('INSERT INTO ViewerConversationNicknames(conversation_id,viewer_user_id,target_user_id,nickname) VALUES(?,?,?,?)');insert.run('nick-dm','a','b','A peer');insert.run('nick-dm','b','b','B self');
 assert.throws(()=>insert.run('nick-dm','missing','b','No user'),/FOREIGN KEY/);assert.throws(()=>insert.run('nick-dm','a','a',' '),/CHECK/);assert.throws(()=>insert.run('nick-dm','a','b','Duplicate'),/UNIQUE/);
});
