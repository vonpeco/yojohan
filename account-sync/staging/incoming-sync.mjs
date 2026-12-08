// Staging-only pull engine. The remote mirror and unsent outbox are independent.
// Commit a whole authenticated page and its cursor together; never replace local drafts.
import {encryptRecord,decryptRecord} from "./record-crypto.mjs";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const seq=n=>Number.isSafeInteger(n)&&n>=0;
const collectionId=x=>typeof x==="string"&&/^[A-Za-z]{1,40}$/.test(x);
const recordId=x=>typeof x==="string"&&x.trim().length>0&&x.length<=200;
const identity=(collection,id)=>JSON.stringify([collection,id]);
function validRecord(r){
 return r&&collectionId(r.collection)&&recordId(r.id)&&seq(r.sequence)&&r.sequence>0&&seq(r.revision)&&r.revision>0&&typeof r.updatedAt==="string"&&(r.deletedAt===null||typeof r.deletedAt==="string")&&r.payload&&typeof r.payload==="object"&&!Array.isArray(r.payload);
}
export function createIncomingSync({owner,key,storage,client,outbox}){
 if(typeof owner!=="string"||!uuid.test(owner)||!key||!storage||!client||!outbox)throw Error("Invalid incoming sync context");
 owner=owner.toLowerCase();
 let locked=false,inFlight=null;
 const check=()=>{if(locked)throw Error("Incoming sync locked");};
 async function pull(maxPages){
  check();let applied=0;
  for(let i=0;i<maxPages;i++){
   const after=await storage.cursor(owner);check();
   if(!seq(after))throw Error("Invalid local cursor");
   const page=await client.changes({after,limit:25});check();
   if(!page||!Array.isArray(page.changes)||page.changes.length>25||typeof page.hasMore!=="boolean"||!seq(page.cursor))throw Error("Invalid change page");
   let cursor=after;const latest=new Map();
   for(const change of page.changes){
    if(!validRecord(change)||change.sequence<=cursor)throw Error("Invalid incoming record");
    cursor=change.sequence;
    const id=identity(change.collection,change.id),previous=latest.get(id);
    if(previous&&change.revision<=previous.revision)throw Error("Nonmonotonic record revision");
    latest.set(id,change);
   }
   if(page.cursor!==cursor||page.hasMore&&page.changes.length!==25)throw Error("Incomplete change page");
   if(!page.changes.length)return {applied,hasMore:false};
   const rows=[];
   for(const change of latest.values()){
    // Seal payload separately from metadata to avoid increasing the record size
    // beyond the existing payload encryption limit.
    const payload=await encryptRecord(key,owner,change.collection,change.id,change.payload);
    const meta=await encryptRecord(key,owner,change.collection,change.id,{sequence:change.sequence,revision:change.revision,updatedAt:change.updatedAt,deletedAt:change.deletedAt,iv:payload.iv});
    rows.push({owner,collection:change.collection,id:change.id,sequence:change.sequence,revision:change.revision,payload,meta});
   }
   check();
   const committed=await storage.commitPage(owner,after,cursor,rows);check();
   if(committed!==true)return {applied,hasMore:true,contended:true};
   applied+=page.changes.length;
   if(!page.hasMore)return {applied,hasMore:false};
  }
  return {applied,hasMore:true};
 }
 async function read(collection,id){
  check();if(!collectionId(collection)||!recordId(id))throw Error("Invalid mirror identity");
  const row=await storage.read(owner,collection,id);check();
  if(!row)return null;
  if(row.owner!==owner||row.collection!==collection||row.id!==id)throw Error("Invalid mirror row");
  const meta=await decryptRecord(key,owner,collection,id,row.meta);
  if(meta.sequence!==row.sequence||meta.revision!==row.revision||meta.iv!==row.payload.iv)throw Error("Mirror metadata mismatch");
  const payload=await decryptRecord(key,owner,collection,id,row.payload);check();
  const record={collection,id,sequence:meta.sequence,revision:meta.revision,updatedAt:meta.updatedAt,deletedAt:meta.deletedAt,payload};
  if(!validRecord(record))throw Error("Invalid mirror record");
  return record;
 }
 return {
  pull(maxPages=4){
   check();if(!Number.isSafeInteger(maxPages)||maxPages<1||maxPages>20)throw Error("Invalid page budget");
   if(inFlight)return inFlight;
   inFlight=pull(maxPages).finally(()=>{inFlight=null;});return inFlight;
  },
  read,
  async compare(collection,id){
   const remote=await read(collection,id),pending=(await outbox.pending()).filter(x=>x.operation.collection===collection&&x.operation.recordId===id);check();
   return {remote,pending,conflict:pending.some(x=>x.operation.expectedRevision!==(remote?.revision??0)||remote?.deletedAt!=null)};
  },
  lock(){locked=true;key=null;}
 };
}
