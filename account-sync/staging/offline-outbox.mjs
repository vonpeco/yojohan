// Encrypted offline outbox prototype. Storage adapter must commit add/remove
// durably before resolving. No plaintext, token or key is persisted here.
// Conflicts (including ambiguous lost acknowledgements) are retained, never rebased.
import {encryptRecord,decryptRecord} from "./record-crypto.mjs";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const collections=new Set(["challenges","categories","missions","criteriaPacks","feedPosts","favorites","stacks","seasonalPlanner","settings","profiles","commands","dateOverrides","ruleTemplates","activityLog","externalEntries","media","askPeco","askSettings","feedLikes","feedComments","feedCommentSettings","publications"]);
function validate(op){
 if(!op||!collections.has(op.collection)||typeof op.recordId!=="string"||!op.recordId.trim()||op.recordId.length>200||!Number.isSafeInteger(op.expectedRevision)||op.expectedRevision<0||op.expectedRevision>=Number.MAX_SAFE_INTEGER||!["save","delete"].includes(op.action))throw Error("Invalid queued operation");
 if(op.action==="delete"&&op.expectedRevision===0)throw Error("Invalid queued delete");
 if(op.action==="save"&&(!op.payload||typeof op.payload!=="object"||Array.isArray(op.payload)))throw Error("Invalid queued payload");
 if(Object.keys(op).sort().join(",")!==(op.action==="save"?"action,collection,expectedRevision,payload,recordId":"action,collection,expectedRevision,recordId"))throw Error("Unexpected operation fields");
}
export function createOfflineOutbox({owner,key,storage,client}){
 if(typeof owner!=="string"||!uuid.test(owner)||!key||!storage||!client)throw Error("Invalid outbox context");
 owner=owner.toLowerCase();
 let closed=false,tail=Promise.resolve();
 const check=()=>{if(closed)throw Error("Outbox locked");};
 function serial(fn){
  const work=tail.then(()=>{check();return fn();});
  tail=work.catch(()=>{});return work;
 }
 async function read(){
  const rows=await storage.list(owner);check();
  if(!Array.isArray(rows)||rows.length>1000)throw Error("Invalid outbox");
  const seen=new Set(),result=[];
  for(const row of rows){
   if(row?.owner!==owner||typeof row.id!=="string"||!uuid.test(row.id)||seen.has(row.id))throw Error("Invalid queued identity");
   seen.add(row.id);
   const value=await decryptRecord(key,owner,"outbox",row.id,row.envelope);check();
   validate(value.operation);
   if(!Number.isSafeInteger(value.createdAt))throw Error("Invalid queued date");
   result.push({id:row.id,...value});
  }
  return result.sort((a,b)=>a.createdAt-b.createdAt||a.id.localeCompare(b.id));
 }
 return {
  enqueue(operation){return serial(async()=>{
   validate(operation);const existing=await read();
   if(existing.length>=1000)throw Error("Outbox full");
   // Require explicit conflict resolution before accepting another edit to the same record.
   if(existing.some(x=>x.operation.collection===operation.collection&&x.operation.recordId===operation.recordId))throw Error("Record already pending");
   const id=crypto.randomUUID();
   const envelope=await encryptRecord(key,owner,"outbox",id,{createdAt:Date.now(),operation});check();
   await storage.add({owner,id,envelope});
   return {id,queued:true};
  });},
  pending(){return serial(read);},
  flush(){return serial(async()=>{
   const rows=await read(),conflicts=[];let synced=0;
   for(const row of rows){
    check();const op=row.operation;let result;
    try{
     result=op.action==="save"?await client.save(op.collection,op.recordId,op.expectedRevision,op.payload):await client.remove(op.collection,op.recordId,op.expectedRevision);
    }catch{return {synced,conflicts,paused:true};}
    check();
    if(result?.ok===false&&result.conflict===true){conflicts.push(row.id);continue;}
    if(result?.ok!==true||result.revision!==op.expectedRevision+1)return {synced,conflicts,paused:true};
    // A crash between commit and acknowledgement leaves a pending item.
    // Retrying with the original revision cannot overwrite the committed record.
    await storage.remove(owner,row.id);synced++;
   }
   return {synced,conflicts,paused:false};
  });},
  lock(){closed=true;key=null;client.lock?.();}
 };
}
