// Owner-authorized scope: exclude original multimedia only. Not a complete migration archive.
import {requiredSources,buildManifest,verifyArtifacts} from "./backup-manifest.mjs";
import {createAccountKey,recoverAccountKey,encryptRecord,decryptRecord} from "./record-crypto.mjs";
const CHUNK=240000,MAX_TOTAL=32*1024*1024;
const enc=new TextEncoder();
function b64(bytes){let out="";for(const b of bytes)out+=String.fromCharCode(b);return btoa(out);}
function unb64(s){if(typeof s!=="string"||s.length>CHUNK*4/3||s.length%4!==0)throw Error("Invalid chunk");const bytes=Uint8Array.from(atob(s),c=>c.charCodeAt(0));if(b64(bytes)!==s)throw Error("Invalid chunk");return bytes;}
function checkId(id){if(typeof id!=="string"||!/^[0-9a-f-]{36}$/.test(id))throw Error("Invalid backup ID");}
function recordId(id,source,i){return id+":"+source+":"+i;}

async function validateScope(manifest,artifacts){
 const v=await verifyArtifacts(manifest,artifacts);
 if(v.invalid.length||v.unexpected.length||JSON.stringify(v.missing)!=='["mediaArchive"]')throw Error("All fifteen in-scope sources required");
 const planner=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(artifacts.get("plannerCloud")));
 if(planner.version===0&&(JSON.stringify(Object.keys(planner).sort())!=='["record","state","version"]'||planner.state!=="confirmed-absent"||planner.record!==null||manifest.sources.find(s=>s.source==="plannerCloud").recordCount!==0))throw Error("Invalid Planner absence");
}
export async function sealScopedBackup({manifest,artifacts}){
 await validateScope(manifest,artifacts);
 const id=crypto.randomUUID(),owner=id;
 const {key,recoveryCode,wrappedKey}=await createAccountKey(owner);
 const chunks=[];
 for(const source of requiredSources.filter(s=>s!=="mediaArchive")){
  const bytes=artifacts.get(source);
  for(let offset=0,i=0;offset<bytes.length;offset+=CHUNK,i++){
   const envelope=await encryptRecord(key,owner,"backup",recordId(id,source,i),{bytes:b64(bytes.subarray(offset,offset+CHUNK))});
   chunks.push({source,index:i,envelope});
  }
 }
 const sealedManifest=await encryptRecord(key,owner,"backup",id+":manifest",manifest);
 return {recoveryCode,archive:{format:"yojohan-scoped-backup",version:1,id,wrappedKey,sealedManifest,chunks}};
}
export async function openScopedBackup(recoveryCode,archive){
 const owner=archive?.id;
 if(!archive||archive.format!=="yojohan-scoped-backup"||archive.version!==1||!Array.isArray(archive.chunks)||archive.chunks.length>Math.ceil(MAX_TOTAL/CHUNK)+requiredSources.length)throw Error("Invalid archive");
 checkId(archive.id);
 const key=await recoverAccountKey(owner,recoveryCode,archive.wrappedKey);
 const manifest=await decryptRecord(key,owner,"backup",archive.id+":manifest",archive.sealedManifest);
 if(!Array.isArray(manifest.sources)||JSON.stringify(manifest.missing)!=='["mediaArchive"]')throw Error("Invalid scope");
 const canonical=await buildManifest(manifest.sources);
 if(JSON.stringify(canonical.missing)!=='["mediaArchive"]'||canonical.sha256!==manifest.sha256)throw Error("Invalid manifest");
 const total=canonical.sources.reduce((sum,x)=>sum+(x.byteLength??0),0);
 if(total>MAX_TOTAL)throw Error("Archive exceeds prototype size limit");
 const parts=new Map();
 for(const chunk of archive.chunks){
   const entry=canonical.sources.find(x=>x.source===chunk?.source);
   if(!entry||entry.state!=="captured"||!Number.isSafeInteger(chunk.index)||chunk.index<0||chunk.index>=Math.ceil(entry.byteLength/CHUNK))throw Error("Invalid chunk index");
   const id=recordId(archive.id,chunk.source,chunk.index);
   if(parts.has(id))throw Error("Duplicate chunk");
   const plain=await decryptRecord(key,owner,"backup",id,chunk.envelope);
   const bytes=unb64(plain.bytes);
   if(bytes.length!==Math.min(CHUNK,entry.byteLength-chunk.index*CHUNK))throw Error("Invalid chunk length");
   parts.set(id,bytes);
 }
 const artifacts=new Map();
 for(const entry of canonical.sources.filter(x=>x.state==="captured")){
   const bytes=new Uint8Array(entry.byteLength);
   for(let i=0,offset=0;offset<bytes.length;i++,offset+=CHUNK){
     const part=parts.get(recordId(archive.id,entry.source,i));
     if(!part)throw Error("Missing chunk");
     bytes.set(part,offset);
   }
   artifacts.set(entry.source,bytes);
 }
 const verification=await verifyArtifacts(manifest,artifacts);
 if(verification.invalid.length||verification.unexpected.length||JSON.stringify(verification.missing)!=='["mediaArchive"]')throw Error("Archive integrity check failed");
 await validateScope(manifest,artifacts);
 // Preview only: return verified bytes, never write them to any destination.
 return {manifest,artifacts,verification,scopeVerified:true,readyForCutover:false};
}

