// An opt-in device credential, not a recovery code or a decrypted workspace.
// IndexedDB can structured-clone a non-extractable Web Crypto CryptoKey.
// Same-origin scripts can still use this key: trust only a personal browser.
const dbName="yojohan-trusted-device-v1",storeName="keys";
const validOwner=owner=>typeof owner==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(owner);
export function isDeviceKey(key){
 return !!key&&key.type==="secret"&&key.extractable===false&&key.algorithm?.name==="AES-GCM"&&key.algorithm.length===256&&key.usages?.includes("encrypt")&&key.usages?.includes("decrypt");
}
async function access(owner,mode,operation){
 if(!validOwner(owner))throw Error("Invalid owner");
 const db=await new Promise((resolve,reject)=>{
  const req=globalThis.indexedDB.open(dbName,1);
  req.onupgradeneeded=()=>req.result.createObjectStore(storeName);
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(Error("Trusted device storage unavailable"));
  req.onblocked=()=>reject(Error("Trusted device storage blocked"));
 });
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(storeName,mode),req=operation(tx.objectStore(storeName),owner.toLowerCase());
  tx.oncomplete=()=>resolve(req.result);
  tx.onabort=tx.onerror=()=>reject(Error("Trusted device storage failed"));
 });}finally{db.close();}
}
export async function loadDeviceKey(owner){
 try{const key=await access(owner,"readonly",(s,id)=>s.get(id));return isDeviceKey(key)?key:null;}catch{return null;}
}
export async function rememberDeviceKey(owner,key){
 if(!isDeviceKey(key))throw Error("Invalid device key");
 await access(owner,"readwrite",(s,id)=>s.put(key,id));
}
export async function forgetDeviceKey(owner){
 await access(owner,"readwrite",(s,id)=>s.delete(id));
}
