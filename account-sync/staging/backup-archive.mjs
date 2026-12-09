// Synthetic backup round-trip prototype. No production adapters, network or database writes.
// Each source reader must independently validate completeness and supply approved export bytes.
// The caller must exclude sync codes, auth tokens and other credentials from source exports.
import {requiredSources,describeArtifact,buildManifest,verifyArtifacts,unavailableSource} from "./backup-manifest.mjs";
import {createAccountKey,recoverAccountKey,encryptRecord,decryptRecord} from "./record-crypto.mjs";
const CHUNK=240000,MAX_TOTAL=32*1024*1024;
const enc=new TextEncoder();
function b64(bytes){let out="";for(const b of bytes)out+=String.fromCharCode(b);return btoa(out);}
function unb64(s){if(typeof s!=="string"||s.length>CHUNK*4/3||s.length%4!==0)throw Error("Invalid chunk");const bytes=Uint8Array.from(atob(s),c=>c.charCodeAt(0));if(b64(bytes)!==s)throw Error("Invalid chunk");return bytes;}
function checkId(id){if(typeof id!=="string"||!/^[0-9a-f-]{36}$/.test(id))throw Error("Invalid backup ID");}
function recordId(id,source,i){return id+":"+source+":"+i;}
export async function captureSources(readers){
 if(!(readers instanceof Map)||[...readers.keys()].some(s=>!requiredSources.includes(s)))throw Error("Unknown source reader");
 const artifacts=new Map(),entries=[];
 let total=0;
 for(const source of requiredSources){
   const read=readers.get(source);
   if(typeof read!=="function"){entries.push(unavailableSource(source));continue;}
   try{
     const result=await read();
     if(result?.complete!==true)throw Error("Source not confirmed complete");
     if(!(result.bytes instanceof Uint8Array)||result.bytes.byteLength>MAX_TOTAL-total)throw Error("Source exceeds prototype size limit");
     const bytes=result.bytes.slice();
     const entry=await describeArtifact(source,bytes,result.recordCount);
     artifacts.set(source,bytes);entries.push(entry);total+=bytes.length;
   }catch{entries.push(unavailableSource(source));}
 }
 return {manifest:await buildManifest(entries),artifacts};
}
export async function createEncryptedBackup(owner,readers){
 const {manifest,artifacts}=await captureSources(readers);
 if(!(await verifyArtifacts(manifest,artifacts)).artifactsVerified)return {ok:false,missing:manifest.missing};
 const id=crypto.randomUUID();
 const {key,recoveryCode,wrappedKey}=await createAccountKey(owner);
 const chunks=[];
 for(const source of requiredSources){
   const bytes=artifacts.get(source);
   for(let offset=0,i=0;offset<bytes.length;offset+=CHUNK,i++){
     const envelope=await encryptRecord(key,owner,"backup",recordId(id,source,i),{bytes:b64(bytes.subarray(offset,offset+CHUNK))});
     chunks.push({source,index:i,envelope});
   }
 }
 const sealedManifest=await encryptRecord(key,owner,"backup",id+":manifest",manifest);
 // Backup-specific recovery code is returned separately, never included in the archive.
 return {ok:true,recoveryCode,archive:{format:"yojohan-encrypted-backup",version:1,id,wrappedKey,sealedManifest,chunks}};
}
export async function openEncryptedBackup(owner,recoveryCode,archive){
 if(!archive||archive.format!=="yojohan-encrypted-backup"||archive.version!==1||!Array.isArray(archive.chunks)||archive.chunks.length>Math.ceil(MAX_TOTAL/CHUNK)+requiredSources.length)throw Error("Invalid archive");
 checkId(archive.id);
 const key=await recoverAccountKey(owner,recoveryCode,archive.wrappedKey);
 const manifest=await decryptRecord(key,owner,"backup",archive.id+":manifest",archive.sealedManifest);
 if(!Array.isArray(manifest.sources)||manifest.missing?.length!==0)throw Error("Incomplete archive");
 const canonical=await buildManifest(manifest.sources);
 if(canonical.missing.length||canonical.sha256!==manifest.sha256)throw Error("Invalid manifest");
 const total=canonical.sources.reduce((sum,x)=>sum+x.byteLength,0);
 if(total>MAX_TOTAL)throw Error("Archive exceeds prototype size limit");
 const parts=new Map();
 for(const chunk of archive.chunks){
   const entry=canonical.sources.find(x=>x.source===chunk?.source);
   if(!entry||!Number.isSafeInteger(chunk.index)||chunk.index<0||chunk.index>=Math.ceil(entry.byteLength/CHUNK))throw Error("Invalid chunk index");
   const id=recordId(archive.id,chunk.source,chunk.index);
   if(parts.has(id))throw Error("Duplicate chunk");
   const plain=await decryptRecord(key,owner,"backup",id,chunk.envelope);
   const bytes=unb64(plain.bytes);
   if(bytes.length!==Math.min(CHUNK,entry.byteLength-chunk.index*CHUNK))throw Error("Invalid chunk length");
   parts.set(id,bytes);
 }
 const artifacts=new Map();
 for(const entry of canonical.sources){
   const bytes=new Uint8Array(entry.byteLength);
   for(let i=0,offset=0;offset<bytes.length;i++,offset+=CHUNK){
     const part=parts.get(recordId(archive.id,entry.source,i));
     if(!part)throw Error("Missing chunk");
     bytes.set(part,offset);
   }
   artifacts.set(entry.source,bytes);
 }
 const verification=await verifyArtifacts(manifest,artifacts);
 if(!verification.artifactsVerified)throw Error("Archive integrity check failed");
 // Preview only: return verified bytes, never write them to any destination.
 return {manifest,artifacts,verification};
}
