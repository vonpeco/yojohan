// Explicit, staging-only conflict resolution. Never silently rebase or discard.
// Share the coordinator lock so a reviewed operation cannot be flushed concurrently.
import {decryptRecord,encryptRecord} from "./record-crypto.mjs";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function createConflictReview({owner,key,storage,client,locks=globalThis.navigator?.locks}){
 if(typeof owner!=="string"||!uuid.test(owner)||!key||!storage||!client)throw Error("Invalid conflict context");
 owner=owner.toLowerCase();
 let closed=false;
 function check(){if(closed)throw Error("Conflict review locked");}
 async function inspect(id){
  check();if(typeof id!=="string"||!uuid.test(id))throw Error("Invalid operation");
  const rows=await storage.list(owner);check();
  const row=rows.find(r=>r.id===id&&r.owner===owner);
  if(!row)throw Error("Pending change no longer exists");
  const queued=await decryptRecord(key,owner,"outbox",id,row.envelope);check();
  const op=queued.operation;
  if(!op||!["save","delete"].includes(op.action)||typeof op.collection!=="string"||typeof op.recordId!=="string"||!Number.isSafeInteger(op.expectedRevision)||op.expectedRevision<0)throw Error("Invalid queued change");
  const {record}=await client.history(op.collection,op.recordId);check();
  if(record.id!==op.recordId||!Number.isSafeInteger(record.revision)||record.revision<=op.expectedRevision)throw Error("No confirmed newer cloud revision");
  return {row,queued,remote:record};
 }
 return {
  async review(id){
   const {row,queued,remote}=await inspect(id);
   return {id,local:queued.operation,remote,reviewToken:row.envelope.iv,canRetry:remote.deletedAt===null};
  },
  async resolve({id,reviewToken,reviewedRevision,decision,confirmed}){
   check();
   if(confirmed!==true||!["keepRemote","retryLocal"].includes(decision)||typeof reviewToken!=="string"||!Number.isSafeInteger(reviewedRevision))throw Error("Explicit reviewed decision required");
   if(!locks||typeof locks.request!=="function")throw Error("Safe cross-tab lock unavailable");
   return locks.request("yojohan-staging-outbox:"+owner,{mode:"exclusive",ifAvailable:true},async lock=>{
    check();if(!lock)return {ok:false,busy:true};
    const {row,queued,remote}=await inspect(id);
    if(row.envelope.iv!==reviewToken||remote.revision!==reviewedRevision)return {ok:false,stale:true};
    if(decision==="retryLocal"&&remote.deletedAt!==null)throw Error("Restore deleted record before retry");
    let replacement=null;
    if(decision==="retryLocal"){
     const operation={...queued.operation,expectedRevision:remote.revision};
     replacement=await encryptRecord(key,owner,"outbox",id,{createdAt:Date.now(),operation});
    }
    check();
    const archiveId=crypto.randomUUID();
    const committed=await storage.resolve(owner,id,row.envelope,archiveId,replacement);
    return committed?{ok:true,archiveId,requeued:replacement!==null}:{ok:false,stale:true};
   });
  },
  async archived(){
   check();const rows=await storage.resolved(owner);check();
   if(!Array.isArray(rows)||rows.length>1000)throw Error("Archive exceeds preview limit");
   const result=[];
   for(const row of rows){
    if(row.owner!==owner||!uuid.test(row.id)||!uuid.test(row.archiveId))throw Error("Invalid archive row");
    const value=await decryptRecord(key,owner,"outbox",row.id,row.envelope);check();
    result.push({archiveId:row.archiveId,id:row.id,...value});
   }
   return result;
  },
  lock(){closed=true;key=null;}
 };
}
