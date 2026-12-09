// Generated from staging modules for the standalone login deployment. No production data access.

const cryptoModule=(()=>{
// Browser-only experimental encryption primitives. No network or persistent storage.
// Never derive an encryption key from a Google account ID, email or OAuth token.
const enc=new TextEncoder(), dec=new TextDecoder("utf-8",{fatal:true});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const base64=/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
function b64(bytes){let s="";for(const b of bytes)s+=String.fromCharCode(b);return btoa(s);}
function bytes(value,max=500000){if(typeof value!=="string"||value.length>max||!base64.test(value))throw Error("Invalid base64");const s=atob(value);const a=Uint8Array.from(s,c=>c.charCodeAt(0));if(b64(a)!==value)throw Error("Noncanonical base64");return a;}
function ownerId(owner){if(typeof owner!=="string"||!uuid.test(owner))throw Error("Invalid account");return owner.toLowerCase();}
function aad(owner,collection,id){
 if(typeof collection!=="string"||!/^[A-Za-z]{1,40}$/.test(collection)||typeof id!=="string"||!id.trim()||id.length>200)throw Error("Invalid record identity");
 return enc.encode(JSON.stringify(["yojohan-record",1,ownerId(owner),collection,id]));
}
function random(n){return crypto.getRandomValues(new Uint8Array(n));}
function importKey(raw,extractable=false){return crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},extractable,["encrypt","decrypt"]);}
async function encrypt(key,value,additionalData){
 const iv=random(12);
 const ct=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData,tagLength:128},key,value);
 return {version:1,iv:b64(iv),ciphertext:b64(new Uint8Array(ct))};
}
async function decrypt(key,envelope,additionalData){
 if(!envelope||Object.keys(envelope).sort().join(",")!=="ciphertext,iv,version"||envelope.version!==1)throw Error("Invalid envelope");
 const iv=bytes(envelope.iv,16),ct=bytes(envelope.ciphertext);
 if(iv.length!==12||ct.length<16)throw Error("Invalid envelope");
 return new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv,additionalData,tagLength:128},key,ct));
}
const recoveryAad=owner=>enc.encode(JSON.stringify(["yojohan-recovery",1,ownerId(owner)]));
async function recoveryKey(secret,owner){
 if(typeof secret!=="string"||!/^[0-9a-f]{64}$/i.test(secret))throw Error("Invalid recovery code");
 const raw=Uint8Array.from(secret.match(/../g),x=>parseInt(x,16));
 try{
   const material=await crypto.subtle.importKey("raw",raw,"HKDF",false,["deriveKey"]);
   return await crypto.subtle.deriveKey({name:"HKDF",hash:"SHA-256",salt:recoveryAad(owner),info:enc.encode("yojohan-account-key-wrap-v1")},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
 }finally{raw.fill(0);}
}
// Random 256-bit recovery secret; export once to the owner, never send to the server.
// Only the wrapped data key is suitable for cloud storage. The active key is nonextractable.
async function createAccountKey(owner){
 ownerId(owner);
 const raw=random(32), recovery=random(32);
 try{
   const recoveryCode=Array.from(recovery,b=>b.toString(16).padStart(2,"0")).join("");
   const wrapping=await recoveryKey(recoveryCode,owner);
   const wrappedKey=await encrypt(wrapping,raw,recoveryAad(owner));
   const key=await importKey(raw);
   return {key,recoveryCode,wrappedKey};
 }finally{raw.fill(0);recovery.fill(0);}
}
async function recoverAccountKey(owner,recoveryCode,wrappedKey){
 const wrapping=await recoveryKey(recoveryCode,owner);
 const raw=await decrypt(wrapping,wrappedKey,recoveryAad(owner));
 try{if(raw.length!==32)throw Error("Invalid account key");return await importKey(raw);}finally{raw.fill(0);}
}
async function encryptRecord(key,owner,collection,id,payload){
 if(!payload||typeof payload!=="object"||Array.isArray(payload))throw Error("Invalid record");
 const plain=enc.encode(JSON.stringify(payload));
 if(plain.length>374000)throw Error("Record exceeds encrypted storage limit");
 return encrypt(key,plain,aad(owner,collection,id));
}
async function decryptRecord(key,owner,collection,id,envelope){
 const plain=await decrypt(key,envelope,aad(owner,collection,id));
 try{
   const value=JSON.parse(dec.decode(plain));
   if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Invalid record");
   return value;
 }finally{plain.fill(0);}
}

return {createAccountKey,recoverAccountKey,encryptRecord,decryptRecord};
})();

const keyModule=(()=>{
const {createAccountKey,recoverAccountKey}=cryptoModule;
// Staging-only client for the write-once wrapped account key.

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
function createFixtureKeyClient({origin,owner,getAccessToken,request=fetch}){
 if(typeof origin!=="string"||!(origin==="https://yojohan-auth-staging.vercel.app"||/^https:\/\/[a-z0-9-]+\.pages\.dev$/.test(origin))||typeof owner!=="string"||!uuid.test(owner)||typeof getAccessToken!=="function")throw Error("Invalid key context");
 owner=owner.toLowerCase();let closed=false;
 const check=()=>{if(closed)throw Error("Key client locked");};
 async function send(action,extra={}){
  check();const token=await getAccessToken();check();
  if(typeof token!=="string"||token.length>8192||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(token))throw Error("Session unavailable");
  const response=await request(origin+"/api/keys/fixture",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({accountId:owner,action,...extra}),cache:"no-store",credentials:"omit",redirect:"error"});check();
  if(!response.ok)throw Error(response.status===409?"Key enrollment conflict":"Key operation unavailable");
  const result=await response.json();check();return result;
 }
 async function read(){
  const result=await send("read");
  const key=result.wrappedKey;
  if(Object.keys(result).join(",")!=="wrappedKey"||key!==null&&(!key||Object.keys(key).sort().join(",")!=="ciphertext,iv,version"||key.version!==1||typeof key.iv!=="string"||! /^[A-Za-z0-9+/]{16}$/.test(key.iv)||typeof key.ciphertext!=="string"||! /^[A-Za-z0-9+/]{64}$/.test(key.ciphertext)))throw Error("Invalid key response");
  return key;
 }
 return {
  read,
  async prepare(){
   if(await read()!==null)throw Error("Account key already exists");
   const draft=await createAccountKey(owner);check();return draft;
  },
  async enroll({draft,recoveryCodeConfirmed}){
   check();if(recoveryCodeConfirmed!==true||!draft?.wrappedKey||typeof draft.recoveryCode!=="string")throw Error("Save recovery code separately first");
   // Confirm the retained recovery code actually decrypts this envelope.
   const key=await recoverAccountKey(owner,draft.recoveryCode,draft.wrappedKey);check();
   const result=await send("initialize",{wrappedKey:draft.wrappedKey});
   if(result.initialized!==true)throw Error("Unconfirmed enrollment");
   return key;
  },
  async unlock(recoveryCode){
   const wrapped=await read();if(wrapped===null)throw Error("Account key not enrolled");
   const key=await recoverAccountKey(owner,recoveryCode,wrapped);check();return key;
  },
  lock(){closed=true;getAccessToken=null;}
 };
}

return {createFixtureKeyClient};
})();

const recordModule=(()=>{
const {encryptRecord,decryptRecord}=cryptoModule;
// Staging-only browser adapter. Keep the active CryptoKey and OAuth token in memory.
// The server derives ownership from the verified bearer, never from a request body.

const recordId=x=>typeof x==="string"&&x.trim().length>0&&x.length<=200;
const revision=x=>Number.isSafeInteger(x)&&x>=1&&x<Number.MAX_SAFE_INTEGER;
const collectionId=x=>typeof x==="string"&&/^[A-Za-z]{1,40}$/.test(x);
function createFixtureRecordClient({origin,owner,key,getAccessToken,request=fetch}){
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

return {createFixtureRecordClient};
})();

export const {createFixtureKeyClient}=keyModule;
export const {createFixtureRecordClient}=recordModule;
