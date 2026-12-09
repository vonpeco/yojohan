// Dedicated owner account browser adapter. Never persist the active data key.
import {createAccountKey,recoverAccountKey} from "../staging/record-crypto.mjs";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function createDestinationKeyClient({origin,owner,getAccessToken,request=fetch}){
 if(typeof origin!=="string"||origin!=="https://yojohan-account.madcapsoru.workers.dev"||typeof owner!=="string"||!uuid.test(owner)||typeof getAccessToken!=="function")throw Error("Invalid key context");
 owner=owner.toLowerCase();let closed=false;
 const check=()=>{if(closed)throw Error("Key client locked");};
 async function send(action,extra={}){
  check();const token=await getAccessToken();check();
  if(typeof token!=="string"||token.length>8192||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(token))throw Error("Session unavailable");
  const response=await request(origin+"/api/keys",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({accountId:owner,action,...extra}),cache:"no-store",credentials:"omit",redirect:"error"});check();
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
