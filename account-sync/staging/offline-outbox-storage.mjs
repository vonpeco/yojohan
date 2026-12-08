// Isolated IndexedDB outbox. Only opaque encrypted envelopes are stored.
const NAME="yojohan-offline-outbox-staging-v1",STORE="operations";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
function identity(owner,id){if(typeof owner!=="string"||!uuid.test(owner)||id!==undefined&&(typeof id!=="string"||!uuid.test(id)))throw Error("Invalid outbox identity");return owner.toLowerCase();}
function open(){
 if(!globalThis.isSecureContext||!globalThis.indexedDB)throw Error("Secure outbox storage unavailable");
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(NAME,2);let failed=false;
  req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains(STORE)){const store=db.createObjectStore(STORE,{keyPath:["owner","id"]});store.createIndex("owner","owner");}if(!db.objectStoreNames.contains("resolved")){const archive=db.createObjectStore("resolved",{keyPath:["owner","archiveId"]});archive.createIndex("owner","owner");}};
  req.onblocked=()=>{failed=true;reject(Error("Outbox blocked"));};
  req.onerror=()=>reject(Error("Outbox unavailable"));
  req.onsuccess=()=>{const db=req.result;if(failed){db.close();return;}db.onversionchange=()=>db.close();resolve(db);};
 });
}
async function transaction(mode,operation){
 const db=await open();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,mode);let req;
  tx.oncomplete=()=>resolve(req.result);
  tx.onabort=tx.onerror=()=>reject(Error("Outbox transaction failed"));
  try{req=operation(tx.objectStore(STORE));}catch(e){try{tx.abort();}catch{}reject(e);}
 });}finally{db.close();}
}
export function createIndexedOutboxStorage(){
 return {
  async add(row){
   if(!row||Object.keys(row).sort().join(",")!=="envelope,id,owner")throw Error("Invalid outbox row");
   const owner=identity(row.owner,row.id),e=row.envelope;
   if(!e||Object.keys(e).sort().join(",")!=="ciphertext,iv,version"||e.version!==1||typeof e.iv!=="string"||! /^[A-Za-z0-9+/]{16}$/.test(e.iv)||typeof e.ciphertext!=="string"||e.ciphertext.length<24||e.ciphertext.length>500000||! /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(e.ciphertext))throw Error("Invalid encrypted row");
   await transaction("readwrite",s=>s.add({owner,id:row.id,envelope:e}));
  },
  // Preserve the original opaque envelope before removing or replacing a pending
  // operation. Compare the encrypted snapshot inside the same transaction.
  async resolve(owner,id,original,archiveId,replacement=null){
   owner=identity(owner,id);identity(owner,archiveId);
   const valid=e=>e&&Object.keys(e).sort().join(",")==="ciphertext,iv,version"&&e.version===1&&typeof e.iv==="string"&&/^[A-Za-z0-9+/]{16}$/.test(e.iv)&&typeof e.ciphertext==="string"&&e.ciphertext.length>=24&&e.ciphertext.length<=500000&&/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(e.ciphertext);
   if(!valid(original)||replacement!==null&&!valid(replacement))throw Error("Invalid resolution envelope");
   const db=await open();
   try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction([STORE,"resolved"],"readwrite"),ops=tx.objectStore(STORE),archive=tx.objectStore("resolved");
    let committed=false;
    tx.oncomplete=()=>resolve(committed);
    tx.onabort=tx.onerror=()=>reject(Error("Resolution transaction failed"));
    const req=ops.get([owner,id]);
    req.onsuccess=()=>{
     const row=req.result;
     if(!row||row.envelope.iv!==original.iv||row.envelope.ciphertext!==original.ciphertext||row.envelope.version!==original.version)return;
     archive.add({owner,archiveId,id,envelope:row.envelope});
     if(replacement===null)ops.delete([owner,id]);else ops.put({owner,id,envelope:replacement});
     committed=true;
    };
   });}finally{db.close();}
  },
  async resolved(owner){
   owner=identity(owner);const db=await open();
   try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction("resolved","readonly"),req=tx.objectStore("resolved").index("owner").getAll(owner,1001);
    tx.oncomplete=()=>resolve(req.result);
    tx.onabort=tx.onerror=()=>reject(Error("Resolution archive unavailable"));
   });}finally{db.close();}
  },
  list(owner){return transaction("readonly",s=>s.index("owner").getAll(identity(owner),1001));},
  async remove(owner,id){const normalized=identity(owner,id);await transaction("readwrite",s=>s.delete([normalized,id]));}
 };
}
