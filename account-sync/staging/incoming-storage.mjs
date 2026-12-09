// Dedicated staging IndexedDB mirror. A page and its cursor share one transaction.
const NAME="yojohan-incoming-mirror-staging-v1";
const ownerId=x=>{if(typeof x!=="string"||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x))throw Error("Invalid owner");return x.toLowerCase();};
const seq=x=>Number.isSafeInteger(x)&&x>=0;
const envelope=e=>e&&Object.keys(e).sort().join(",")==="ciphertext,iv,version"&&e.version===1&&typeof e.iv==="string"&&/^[A-Za-z0-9+/]{16}$/.test(e.iv)&&typeof e.ciphertext==="string"&&e.ciphertext.length>=24&&e.ciphertext.length<=500000&&/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(e.ciphertext);
function open(){
 if(!globalThis.isSecureContext||!globalThis.indexedDB)throw Error("Secure mirror unavailable");
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(NAME,1);let blocked=false;
  req.onupgradeneeded=()=>{req.result.createObjectStore("cursors",{keyPath:"owner"});req.result.createObjectStore("records",{keyPath:["owner","collection","id"]});};
  req.onblocked=()=>{blocked=true;reject(Error("Mirror blocked"));};
  req.onerror=()=>reject(Error("Mirror unavailable"));
  req.onsuccess=()=>{const db=req.result;if(blocked){db.close();return;}db.onversionchange=()=>db.close();resolve(db);};
 });
}
async function transaction(stores,mode,work){
 const db=await open();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(stores,mode);let result;
  tx.oncomplete=()=>resolve(result);
  tx.onabort=tx.onerror=()=>reject(Error("Mirror transaction failed"));
  try{work(tx,value=>{result=value;});}catch(error){try{tx.abort();}catch{}reject(error);}
 });}finally{db.close();}
}
export function createIndexedIncomingStorage(){
 return {
  cursor(owner){owner=ownerId(owner);return transaction(["cursors"],"readonly",(tx,done)=>{const req=tx.objectStore("cursors").get(owner);req.onsuccess=()=>done(req.result?.sequence??0);});},
  read(owner,collection,id){owner=ownerId(owner);return transaction(["records"],"readonly",(tx,done)=>{const req=tx.objectStore("records").get([owner,collection,id]);req.onsuccess=()=>done(req.result??null);});},
  commitPage(owner,expected,next,rows){
   owner=ownerId(owner);
   if(!seq(expected)||!seq(next)||next<=expected||!Array.isArray(rows)||rows.length<1||rows.length>25)throw Error("Invalid mirror page");
   const seen=new Set();
   for(const row of rows){
    if(!row||Object.keys(row).sort().join(",")!=="collection,id,meta,owner,payload,revision,sequence"||row.owner!==owner||typeof row.collection!=="string"||! /^[A-Za-z]{1,40}$/.test(row.collection)||typeof row.id!=="string"||!row.id.trim()||row.id.length>200||!seq(row.revision)||row.revision<1||!seq(row.sequence)||row.sequence<=expected||row.sequence>next||!envelope(row.meta)||!envelope(row.payload))throw Error("Invalid mirror row");
    const k=JSON.stringify([row.collection,row.id]);if(seen.has(k))throw Error("Duplicate mirror row");seen.add(k);
   }
   if(Math.max(...rows.map(r=>r.sequence))!==next)throw Error("Missing final change");
   return transaction(["cursors","records"],"readwrite",(tx,done)=>{
    const cursors=tx.objectStore("cursors"),records=tx.objectStore("records"),req=cursors.get(owner);
    req.onsuccess=()=>{
     if((req.result?.sequence??0)!==expected){done(false);return;}
     let index=0;
     function step(){
      if(index===rows.length){cursors.put({owner,sequence:next});done(true);return;}
      const row=rows[index++],get=records.get([owner,row.collection,row.id]);
      get.onsuccess=()=>{
       if(get.result&&(get.result.revision>=row.revision||get.result.sequence>=row.sequence)){tx.abort();return;}
       records.put(row);step();
      };
     }
     step();
    };
   });
  }
 };
}
