// Experimental browser-only trusted-device store. Do not enable in production.
// Call only after server-side authorization; this module is not an authentication gate.
// IndexedDB is origin-local. Nonextractable CryptoKeys cannot be exported by WebCrypto,
// but malicious same-origin JavaScript can still use them. No recovery code is stored.
const NAME="yojohan-account-keys-staging-v1", STORE="trustedKeys";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function ownerId(owner){
 if(typeof owner!=="string"||!uuid.test(owner))throw Error("Invalid account");
 return owner.toLowerCase();
}
function validKey(key){
 return typeof CryptoKey!=="undefined"&&key instanceof CryptoKey&&key.type==="secret"&&key.extractable===false&&key.algorithm.name==="AES-GCM"&&key.algorithm.length===256&&key.usages.includes("encrypt")&&key.usages.includes("decrypt");
}
async function keyFingerprint(wrapped){
 if(!wrapped||Object.keys(wrapped).sort().join(",")!=="ciphertext,iv,version"||wrapped.version!==1||
 typeof wrapped.iv!=="string"||!/^[A-Za-z0-9+/]{16}$/.test(wrapped.iv)||
 typeof wrapped.ciphertext!=="string"||!/^[A-Za-z0-9+/]{64}$/.test(wrapped.ciphertext))throw Error("Invalid wrapped account key");
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([wrapped.version,wrapped.iv,wrapped.ciphertext])));
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}
function open(){
 if(!globalThis.isSecureContext||!globalThis.indexedDB)throw Error("Secure device storage unavailable");
 return new Promise((resolve,reject)=>{
   const request=indexedDB.open(NAME,1);
   let failed=false;
   request.onupgradeneeded=()=>{request.result.createObjectStore(STORE,{keyPath:"owner"});};
   request.onblocked=()=>{failed=true;reject(Error("Device storage blocked"));};
   request.onerror=()=>reject(Error("Device storage unavailable"));
   request.onsuccess=()=>{const db=request.result;if(failed){db.close();return;}db.onversionchange=()=>db.close();resolve(db);};
 });
}
async function transaction(mode,operation){
 const db=await open();
 try{return await new Promise((resolve,reject)=>{
   const tx=db.transaction(STORE,mode);
   let request;
   tx.oncomplete=()=>resolve(request.result);
   tx.onabort=()=>reject(Error("Device storage transaction failed"));
   tx.onerror=()=>reject(Error("Device storage transaction failed"));
   try{request=operation(tx.objectStore(STORE));}
   catch(error){try{tx.abort();}catch{}reject(error);}
 });}finally{db.close();}
}
export async function rememberDevice({owner,key,wrappedKey,consent}){
 const id=ownerId(owner);
 if(consent!==true)throw Error("Explicit device consent required");
 if(!validKey(key))throw Error("Invalid nonextractable account key");
 const fingerprint=await keyFingerprint(wrappedKey);
 // add, not put: an existing local key must never be silently replaced.
 await transaction("readwrite",store=>store.add({owner:id,key,fingerprint}));
}
export async function loadDeviceKey({owner,wrappedKey}){
 const id=ownerId(owner),fingerprint=await keyFingerprint(wrappedKey);
 const row=await transaction("readonly",store=>store.get(id));
 if(!row)return null;
 if(row.fingerprint!==fingerprint||!validKey(row.key))throw Error("Device key does not match the account; recovery required");
 return row.key;
}
export async function forgetDevice(owner){
 const id=ownerId(owner);
 await transaction("readwrite",store=>store.delete(id));
}
