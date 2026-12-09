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
export async function createAccountKey(owner){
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
export async function recoverAccountKey(owner,recoveryCode,wrappedKey){
 const wrapping=await recoveryKey(recoveryCode,owner);
 const raw=await decrypt(wrapping,wrappedKey,recoveryAad(owner));
 try{if(raw.length!==32)throw Error("Invalid account key");return await importKey(raw);}finally{raw.fill(0);}
}
export async function encryptRecord(key,owner,collection,id,payload){
 if(!payload||typeof payload!=="object"||Array.isArray(payload))throw Error("Invalid record");
 const plain=enc.encode(JSON.stringify(payload));
 if(plain.length>374000)throw Error("Record exceeds encrypted storage limit");
 return encrypt(key,plain,aad(owner,collection,id));
}
export async function decryptRecord(key,owner,collection,id,envelope){
 const plain=await decrypt(key,envelope,aad(owner,collection,id));
 try{
   const value=JSON.parse(dec.decode(plain));
   if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Invalid record");
   return value;
 }finally{plain.fill(0);}
}
