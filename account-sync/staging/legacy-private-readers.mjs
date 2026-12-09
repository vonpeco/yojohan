// Owner-only legacy interaction reads. The sync secret stays in the browser.
import {parseSyncCode,deriveWorkspaceAuthKey,signWorkspaceUpdate} from "../../src/cloudSync.js";
const sources=["askQuestions","askSettings","feedLikes","feedComments","feedCommentSettings"];
const fields={
 askQuestions:["id","slug","question","answer","status","created_at","answered_at"],
 askSettings:["slug","accepting"],
 feedLikes:["slug","post_id","visitor"],
 feedComments:["id","slug","post_id","name","body","created_at","status"],
 feedCommentSettings:["slug","post_id","accepting"]
};
const keys={askQuestions:["id"],askSettings:["slug"],feedLikes:["slug","post_id","visitor"],feedComments:["id"],feedCommentSettings:["slug","post_id"]};
const enc=new TextEncoder();
function exact(value,names){return value!==null&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).sort().join(",")===[...names].sort().join(",");}
export function validatePrivateInteractionSnapshot(body,expectedSlug){
 if(typeof expectedSlug!=="string"||!/^[a-z0-9-]{3,48}$/.test(expectedSlug))throw Error("Expected publication slug required");
 if(!exact(body,["format","version","snapshot"])||body.format!=="yojohan-private-interactions"||body.version!==1||!exact(body.snapshot,sources))throw Error("Invalid private export");
 const slug=expectedSlug;
 const output=new Map();
 for(const source of sources){
  const item=body.snapshot[source];
  if(!exact(item,["complete","recordCount","rows"])||item.complete!==true||!Number.isSafeInteger(item.recordCount)||item.recordCount<0||item.recordCount>2000||!Array.isArray(item.rows)||item.rows.length!==item.recordCount)throw Error("Incomplete private export");
  const seen=new Set();
  for(const row of item.rows){
   if(!exact(row,fields[source])||typeof row.slug!=="string"||!/^[a-z0-9-]{3,48}$/.test(row.slug)||slug!==row.slug)throw Error("Invalid private row");
   for(const field of fields[source]){
    if(field==="accepting"){if(row[field]!==0&&row[field]!==1)throw Error("Invalid setting");}
    else if(["answer","answered_at"].includes(field)){if(row[field]!==null&&typeof row[field]!=="string")throw Error("Invalid optional field");}
    else if(typeof row[field]!=="string")throw Error("Invalid private field");
   }
   if(source==="askQuestions"&&!["pending","answered","archived"].includes(row.status)||source==="feedComments"&&!["pending","approved","archived"].includes(row.status))throw Error("Invalid moderation state");
   if(keys[source].some(k=>!row[k]))throw Error("Missing identity");
   const key=JSON.stringify(keys[source].map(k=>row[k]));
   if(seen.has(key))throw Error("Duplicate interaction");seen.add(key);
  }
  output.set(source,{complete:true,recordCount:item.recordCount,bytes:enc.encode(JSON.stringify(item.rows))});
 }
 return output;
}

const endpoint="https://vonpeco-challenges-sync.madcapsoru.workers.dev/api/backup/interactions";
export function legacyPrivateReaders({syncCode,slug,request=fetch}){
 const owner=parseSyncCode(syncCode);
 if(!owner||typeof slug!=="string"||!/^[a-z0-9-]{3,48}$/.test(slug))throw Error("Invalid export context");
 let snapshot;
 async function read(){
  const updatedAt=new Date().toISOString();
  const auth=await signWorkspaceUpdate(await deriveWorkspaceAuthKey(owner.secret),0,{updatedAt,iv:"backup:interactions:"+owner.id,ciphertext:JSON.stringify({slug,action:"read"})});
  const response=await request(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({workspaceId:owner.id,slug,updatedAt,auth}),cache:"no-store",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error("Private backup unavailable");
  return validatePrivateInteractionSnapshot(await response.json(),slug);
 }
 return new Map(sources.map(source=>[source,async()=>{
  snapshot??=read();
  const item=(await snapshot).get(source);
  return {...item,bytes:item.bytes.slice()};
 }]));
}
