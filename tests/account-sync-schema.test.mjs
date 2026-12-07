import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

test('account schema protects record identity, revision, history and deletion',()=>{
  const schema=fileURLToPath(new URL('../account-sync/staging/0001_accounts.sql',import.meta.url));
  const script=`
import sqlite3, sys
db=sqlite3.connect(':memory:')
db.execute('PRAGMA foreign_keys=ON')
db.executescript(open(sys.argv[1]).read())
def reject(sql, params=()):
    try:
        db.execute(sql,params)
    except sqlite3.IntegrityError:
        return
    raise AssertionError('expected integrity error')
db.executemany('INSERT INTO account_users(user_id) VALUES(?)',[('alice',),('bob',)])
for user in ['alice','bob']:
    db.execute("INSERT INTO account_records(user_id,collection,record_id,payload) VALUES(?,'feedPosts','same',?)",(user,'{"text":"'+user+'"}'))
reject("INSERT INTO account_records(user_id,collection,record_id,payload) VALUES('unknown','feedPosts','x','{}')")
reject("INSERT INTO account_records(user_id,collection,record_id,revision,payload) VALUES('alice','feedPosts','x',2,'{}')")
reject("UPDATE account_records SET payload='{}' WHERE user_id='alice'")
reject("UPDATE account_records SET user_id='bob',revision=2 WHERE user_id='alice'")
db.execute("UPDATE account_records SET revision=2,payload='{}' WHERE user_id='alice' AND collection='feedPosts' AND record_id='same' AND revision=1")
assert db.execute("SELECT payload FROM account_records WHERE user_id='bob'").fetchone()[0]=='{"text":"bob"}'
assert db.execute("SELECT payload FROM account_record_history WHERE user_id='alice' AND revision=1").fetchone()[0]=='{"text":"alice"}'
assert db.execute("UPDATE account_records SET revision=3 WHERE user_id='alice' AND revision=1").rowcount==0
reject("DELETE FROM account_records WHERE user_id='alice'")
db.execute("UPDATE account_records SET revision=3,deleted_at='2026-12-07' WHERE user_id='alice' AND revision=2")
assert db.execute("SELECT deleted_at FROM account_records WHERE user_id='alice'").fetchone()[0] is not None
db.execute("UPDATE account_records SET revision=4,deleted_at=NULL WHERE user_id='alice' AND revision=3")
assert db.execute("SELECT deleted_at FROM account_records WHERE user_id='alice'").fetchone()[0] is None
reject("INSERT INTO account_legacy_claims(legacy_workspace_id,user_id,state,source_manifest) VALUES('old','alice','completed','{}')")
for collection in ['askSettings','feedLikes','feedComments','feedCommentSettings','publications','stacks','seasonalPlanner','media']:
    for user in ['alice','bob']:
        db.execute('INSERT INTO account_records(user_id,collection,record_id,payload) VALUES(?,?,?,?)',(user,collection,'fixture','{}'))
    reject("INSERT INTO account_records(user_id,collection,record_id,payload) VALUES('alice',?,'fixture','{}')",(collection,))
    db.execute("UPDATE account_records SET revision=2,deleted_at='2026-12-07' WHERE user_id='alice' AND collection=? AND record_id='fixture' AND revision=1",(collection,))
    assert db.execute("SELECT revision,deleted_at FROM account_records WHERE user_id='bob' AND collection=?",(collection,)).fetchone()==(1,None)
    assert db.execute("SELECT count(*) FROM account_record_history WHERE user_id='alice' AND collection=? AND revision=1",(collection,)).fetchone()[0]==1
reject("INSERT INTO account_records(user_id,collection,record_id,payload) VALUES('alice','syncCode','x','{}')")
assert db.execute('PRAGMA foreign_key_check').fetchall()==[]
`;
  const result=spawnSync('python3',['-c',script,schema],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr||String(result.error??''));
});
