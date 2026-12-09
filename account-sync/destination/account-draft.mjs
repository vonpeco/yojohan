// Pilot: private challenge-name edits live in a single encrypted, revisioned draft.
// The verified imported records and their digest never change.
import {readAccountWithOrder} from "./account-order.mjs";
const format="yojohan-account-draft";
const exact=(v,keys)=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const validName=n=>typeof n==="string"&&n===n.trim()&&n.length>0&&n.length<=200;
export function projectDraft(state){
 if(!state?.projection||!state.metadata)throw Error("Verified account required");
 const draft=state.draft;
 const payload=draft?.payload??{format,version:1,baseSha256:state.metadata.sha256,challengeNames:[]};
 if(!exact(payload,["format","version","baseSha256","challengeNames"])||payload.format!==format||payload.version!==1||payload.baseSha256!==state.metadata.sha256||!Array.isArray(payload.challengeNames))throw Error("Invalid draft baseline");
 const projection=structuredClone(state.projection),byId=new Map(projection.sections.challenges.map(r=>[r.id,r])),seen=new Set();
 for(const change of payload.challengeNames){
  if(!exact(change,["id","name"])||!byId.has(change.id)||seen.has(change.id)||!validName(change.name))throw Error("Invalid draft edit");
  seen.add(change.id);
  const target=byId.get(change.id).payload;
  if(typeof target.name!=="string")throw Error("Unsupported challenge");
  target.name=change.name;
 }
 projection.workspace.challenges=projection.sections.challenges.map(r=>r.payload);
 return {projection,revision:draft?.revision??0,payload:structuredClone(payload)};
}
export async function saveChallengeNameDraft({client,id,name,expectedRevision}){
 if(!validName(name)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error("Invalid draft request");
 const state=await readAccountWithOrder(client),current=projectDraft(state);
 if(current.revision!==expectedRevision)return {ok:false,conflict:true};
 const target=current.projection.sections.challenges.find(r=>r.id===id);
 if(!target||typeof target.payload.name!=="string")throw Error("Unknown challenge");
 const base=state.projection.sections.challenges.find(r=>r.id===id).payload.name;
 const next={...current.payload,challengeNames:current.payload.challengeNames.filter(r=>r.id!==id)};
 if(name!==base)next.challengeNames.push({id,name});
 if(name===target.payload.name)return {ok:true,unchanged:true,...current};
 const saved=await client.saveDraft(expectedRevision,next);
 if(saved?.conflict===true)return {ok:false,conflict:true};
 if(saved?.ok!==true||saved.revision!==expectedRevision+1)throw Error("Unconfirmed draft save");
 const after=projectDraft(await readAccountWithOrder(client));
 if(after.revision!==saved.revision||JSON.stringify(after.payload)!==JSON.stringify(next))return {ok:false,conflict:true};
 return {ok:true,...after};
}
