// Staging-only client adapter for the fixture export API. No production endpoint.
// A single private snapshot supplies all five interaction artifacts; no sync code or bearer
// token is included in the archive. Construct a fresh reader set for every backup attempt.
import {parseSyncCode} from "../../src/cloudSync.js";
import {signExportChallenge} from "./legacy-proof.mjs";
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
export function privateInteractionReaders({origin,owner,syncCode,slug,getAccessToken,request=fetch}){
 if(typeof origin!=="string"||!(origin==="https://yojohan-auth-staging.vercel.app"||/^https:\/\/[a-z0-9-]+\.pages\.dev$/.test(origin))||typeof getAccessToken!=="function")throw Error("Invalid staging export configuration");
 const legacy=typeof syncCode==="string"?parseSyncCode(syncCode):null;
 if(typeof slug!=="string"||!/^[a-z0-9-]{3,48}$/.test(slug)||!legacy||typeof owner!=="string"||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(owner))throw Error("Invalid account context");
 async function post(path,body){
  const token=await getAccessToken();
  if(typeof token!=="string"||token.length>8192||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(token))throw Error("Session unavailable");
  const response=await request(origin+path,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify(body),cache:"no-store",credentials:"omit",redirect:"error"});
  if(!response.ok)throw Error("Private export unavailable");
  return response.json();
 }
 async function load(){
  const challenge=await post("/api/export/challenge",{workspaceId:legacy.id});
  if(!exact(challenge,["workspaceId","nonce","expiresAt"])||challenge.workspaceId!==legacy.id||!Number.isSafeInteger(challenge.expiresAt)||challenge.expiresAt<Date.now()||challenge.expiresAt>Date.now()+120000)throw Error("Invalid export challenge");
  const proof=await signExportChallenge(syncCode,owner,challenge);
  return validatePrivateInteractionSnapshot(await post("/api/export/interactions",{challenge,proof}),slug);
 }
 let snapshot;
 return new Map(sources.map(source=>[source,async()=>{
  snapshot??=load();
  const item=(await snapshot).get(source);
  return {...item,bytes:item.bytes.slice()};
 }]));
}
