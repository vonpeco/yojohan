import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {readInteractionSnapshot} from "../account-sync/staging/interaction-export.mjs";
const alice="a".repeat(32),bob="b".repeat(32);
const schema=[1,2,3,4,5].map((n,i)=>fileURLToPath(new URL("../migrations/000"+n+"_"+["create_awc_workspaces","create_awc_publications","create_ask_peco","create_feed_likes","create_feed_comments"][i]+".sql",import.meta.url)));
function fixture({overflow=false}={}){
 return {prepare(sql){return {bind(...args){return {sql,args};}};},async batch(statements){
  const code=`
import sqlite3,json,sys
db=sqlite3.connect(':memory:'); db.row_factory=sqlite3.Row
for path in sys.argv[1:]: db.executescript(open(path).read())
q=json.load(sys.stdin)
for owner,slug in [('a'*32,'alice'),('b'*32,'bob')]:
    db.execute("INSERT INTO awc_publications(slug,workspace_id,updated_at,payload) VALUES(?,?,'2026-12-08','{}')",(slug,owner))
    for status in ['pending','answered','archived']:
        db.execute("INSERT INTO ask_questions(id,slug,question,status,created_at) VALUES(?,?,?,?,'2026-12-08')",(slug+status,slug,slug+' question',status))
    db.execute("INSERT INTO ask_settings VALUES(?,1)",(slug,))
    db.execute("INSERT INTO feed_likes VALUES(?,'post',?)",(slug,slug+' visitor'))
    db.execute("INSERT INTO feed_comment_settings VALUES(?,'post',0)",(slug,))
    for status in ['pending','approved','archived']:
        db.execute("INSERT INTO feed_comments(id,slug,post_id,name,body,created_at,status) VALUES(?,?,'post','name',?,'2026-12-08',?)",(slug+status,slug,slug+' comment',status))
if q['overflow']:
    db.executemany("INSERT INTO feed_likes VALUES('alice','post',?)",[(str(i),) for i in range(2000)])
out=[]
for s in q['statements']:
    assert s['sql'].startswith('SELECT ')
    rows=[dict(r) for r in db.execute(s['sql'],s['args'])]
    out.append({'success':True,'results':rows})
print(json.dumps(out))
`;
  const r=spawnSync("python3",["-c",code,...schema],{input:JSON.stringify({statements,overflow}),encoding:"utf8"});assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);
 }};
}
test("exports all statuses and original associations for only the verified workspace",async()=>{
 const db=fixture(),a=await readInteractionSnapshot(db,alice),b=await readInteractionSnapshot(db,bob);
 assert.deepEqual(Object.keys(a),["askQuestions","askSettings","feedLikes","feedComments","feedCommentSettings"]);
 assert.deepEqual(a.askQuestions.rows.map(x=>x.status).sort(),["answered","archived","pending"]);
 assert.deepEqual(a.feedComments.rows.map(x=>x.status).sort(),["approved","archived","pending"]);
 for(const x of Object.values(a)){assert.equal(x.complete,true);assert.equal(x.recordCount,x.rows.length);assert.ok(x.rows.every(row=>row.slug==="alice"));}
 assert.equal(a.feedLikes.rows[0].visitor,"alice visitor");assert.equal(b.feedLikes.rows[0].visitor,"bob visitor");
});
test("unknown ownership and excessive row count fail closed",async()=>{
 await assert.rejects(readInteractionSnapshot(fixture(),"c".repeat(32)),/publication not verified/);
 await assert.rejects(readInteractionSnapshot(fixture({overflow:true}),alice),/oversized feedLikes/);
 await assert.rejects(readInteractionSnapshot(fixture(),"not-an-id"),/Verified/);
});
test("incomplete batch does not become an empty successful backup",async()=>{
 const db=fixture();db.batch=async()=>[];
 await assert.rejects(readInteractionSnapshot(db,alice),/Incomplete/);
});
