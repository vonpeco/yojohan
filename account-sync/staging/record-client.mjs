// Staging-only browser adapter. Keep the active CryptoKey and OAuth token in memory.
// The server derives ownership from the verified bearer, never from a request body.
import {decryptRecord,encryptRecord} from "./record-crypto.mjs";
const recordId=x=>typeof x==="string"&&x.trim().length>0&&x.length<=200;
const revision=x=>Number.isSafeInteger(x)&&x>=1&&x<Number.MAX_SAFE_INTEGER;
const collectionId=x=>typeof x==="string"&&/^[A-Za-z]{1,40}$/.test(x);
export function createFixtureRecordClient({origin,owner,key,getAccessToken,request=fetch}){
 if(typeof origin!=="string"||!(origin==="https://yojohan-auth-staging.vercel.app"||/^https:\/\/[a-z0-9-]+\.pages\.dev$/.test(origin))||typeof owner!=="string"||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(owner)||!key||typeof getAccessToken!=="function")throw Error("Invalid fixture account context");
 let closed=false;
 const open=()=>{if(closed)throw Error("Account locked");};
 async function send(body){
  open();if(body.action!=="changes"&&!collectionId(body.collection))throw Error("Invalid collection");
  const token=await getAccessToken();open();
  if(typeof token!=="string"||token.length>8192||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(token))throw Error("Session unavailable");
  const response=await request(origin+"/api/records/fixture",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify(body),cache:"no-store",credentials:"omit",redirect:"error"});
  open();
  if(response.status===409&&["restore","save","delete"].includes(body.action))return {ok:false,conflict:true};
  if(!response.ok)throw Error("Record operation unavailable");
  const data=await response.json();open();return data;
 }
 async function decode(collection,id,row){
  open();
  if(!row||!revision(row.revision)||typeof row.payload!=="string"||typeof row.updated_at!=="string"||!(row.deleted_at===null||typeof row.deleted_at==="string"))throw Error("Invalid record response");
  const payload=await decryptRecord(key,owner,collection,id,JSON.parse(row.payload));open();
  return {id,revision:row.revision,payload,updatedAt:row.updated_at,deletedAt:row.deleted_at};
 }
 function mutationResult(result,expected){
  if(result.ok===false&&result.conflict===true)return {ok:false,conflict:true};
  if(result.ok!==true||result.revision!==expected+1)throw Error("Invalid mutation confirmation");
  return {ok:true,revision:result.revision};
 }
 return {
  async save(collection,id,expectedRevision,payload){
   open();
   if(!collectionId(collection)||!recordId(id)||!(expectedRevision===0||revision(expectedRevision)))throw Error("Invalid save");
   const encrypted=await encryptRecord(key,owner,collection,id,payload);open();
   return mutationResult(await send({action:"save",accountId:owner.toLowerCase(),collection,recordId:id,expectedRevision,payload:encrypted}),expectedRevision);
  },
  async remove(collection,id,expectedRevision){
   open();
   if(!recordId(id)||!revision(expectedRevision))throw Error("Invalid deletion");
   return mutationResult(await send({action:"delete",accountId:owner.toLowerCase(),collection,recordId:id,expectedRevision}),expectedRevision);
  },
  lock(){closed=true;key=null;getAccessToken=null;},
  async changes({after=0,limit=25}={}){
   if(!Number.isSafeInteger(after)||after<0||!Number.isSafeInteger(limit)||limit<1||limit>50)throw Error("Invalid change cursor");
   const result=await send({action:"changes",accountId:owner.toLowerCase(),after,limit});
   if(!Array.isArray(result.changes)||result.changes.length>limit||typeof result.hasMore!=="boolean"||!Number.isSafeInteger(result.cursor))throw Error("Invalid change response");
   let cursor=after;const changes=[];
   for(const row of result.changes){
    if(!Number.isSafeInteger(row.sequence)||row.sequence<=cursor||!collectionId(row.collection)||!recordId(row.record_id))throw Error("Invalid change sequence");
    changes.push({sequence:row.sequence,collection:row.collection,...await decode(row.collection,row.record_id,row)});
    cursor=row.sequence;
   }
   if(result.cursor!==cursor||result.hasMore&&changes.length!==limit)throw Error("Incomplete change response");
   return {changes,cursor,hasMore:result.hasMore};
  },
  async list(collection,{view="active",after=null,limit=25}={}){
   if(!["active","trash"].includes(view)||!(after===null||recordId(after))||!Number.isSafeInteger(limit)||limit<1||limit>50)throw Error("Invalid listing");
   const result=await send({action:"list",accountId:owner.toLowerCase(),collection,view,after,limit});
   if(!Array.isArray(result.records)||result.records.length>limit||!(result.nextCursor===null||recordId(result.nextCursor)))throw Error("Invalid listing response");
   const seen=new Set(),records=[];
   for(const row of result.records){
    if(!recordId(row?.record_id)||seen.has(row.record_id)||(row.deleted_at!==null)!==(view==="trash"))throw Error("Invalid listing row");
    seen.add(row.record_id);records.push(await decode(collection,row.record_id,row));
   }
   if(result.nextCursor!==null&&(records.length!==limit||records.at(-1)?.id!==result.nextCursor||result.nextCursor===after))throw Error("Invalid next cursor");
   return {records,nextCursor:result.nextCursor};
  },
  async history(collection,id,beforeRevision=null){
   if(!recordId(id)||!(beforeRevision===null||revision(beforeRevision)))throw Error("Invalid history");
   const result=await send({action:"history",accountId:owner.toLowerCase(),collection,recordId:id,beforeRevision});
   if(result.record?.record_id!==id||!Array.isArray(result.history)||result.history.length>50)throw Error("Invalid history response");
   const record=await decode(collection,id,result.record),history=[];
   let upper=Math.min(record.revision,beforeRevision??Number.MAX_SAFE_INTEGER);
   for(const row of result.history){
    if(!revision(row?.revision)||row.revision>=upper)throw Error("History changed; refresh");
    history.push(await decode(collection,id,row));upper=row.revision;
   }
   return {record,history,nextBeforeRevision:history.length===50?upper:null};
  },
  async restore(collection,id,expectedRevision,sourceRevision){
   if(!recordId(id)||!revision(expectedRevision)||!revision(sourceRevision)||sourceRevision>=expectedRevision)throw Error("Invalid restoration");
   // Authenticate the exact historical ciphertext before authorizing a restore.
   const snapshot=await this.history(collection,id,sourceRevision+1);
   if(snapshot.record.revision!==expectedRevision)return {ok:false,conflict:true};
   if(snapshot.history[0]?.revision!==sourceRevision||snapshot.history[0].deletedAt!==null)throw Error("Historical version unavailable");
   const result=await send({action:"restore",accountId:owner.toLowerCase(),collection,recordId:id,expectedRevision,sourceRevision});
   if(result.ok===false&&result.conflict===true)return {ok:false,conflict:true};
   if(result.ok!==true||result.revision!==expectedRevision+1)throw Error("Invalid restore confirmation");
   return {ok:true,revision:result.revision};
  }
 };
}
