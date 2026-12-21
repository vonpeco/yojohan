import {createDestinationKeyClient} from "./key-client.mjs";
import {createDestinationRecordClient} from "./record-client.mjs";
import {readAccountWithOrder} from "./account-order.mjs";
import {importSeasonalChoicesDraft,selectNinetiesCriterionDraft,saveFavoriteYearsDraft,saveFavoriteYearDraft,saveChallengeManagementDraft,createAccountChallengeDraft,projectDraft,saveChallengeNameDraft,saveStackMetadataDraft,saveStackOverrideDraft,saveFeedTextDraft,saveAccountFeedDraft,createFeedTextDraft,saveSeasonalChoiceDraft,saveSeasonalOverrideDraft,saveSeasonalBatchDraft,saveAskReplyDraft,saveChallengeOrderDraft,saveCriterionNotesDraft,saveCriterionAssignmentsDraft,saveCriterionManualValidationDraft,saveCriterionRuleValidationDraft} from "./account-draft.mjs";
import {loadDeviceKey,rememberDeviceKey} from "./trusted-device.mjs";
import {worker} from "./login/auth.mjs";

const operations=Object.freeze({
 favoriteYears:saveFavoriteYearsDraft,favoriteYear:saveFavoriteYearDraft,challengeManagement:saveChallengeManagementDraft,createChallenge:createAccountChallengeDraft,challengeName:saveChallengeNameDraft,stackMetadata:saveStackMetadataDraft,stackOverride:saveStackOverrideDraft,
 feedText:saveFeedTextDraft,feedDraft:saveAccountFeedDraft,createFeed: createFeedTextDraft,
 seasonalImport:importSeasonalChoicesDraft,seasonalChoice:saveSeasonalChoiceDraft,seasonalOverride:saveSeasonalOverrideDraft,seasonalBatch:saveSeasonalBatchDraft,askReply:saveAskReplyDraft,
 challengeOrder:saveChallengeOrderDraft,criterionNotes:saveCriterionNotesDraft,
 selectNinetiesCriterion:selectNinetiesCriterionDraft,criterionAssignments:saveCriterionAssignmentsDraft,criterionManual:saveCriterionManualValidationDraft,
 criterionRule:saveCriterionRuleValidationDraft
});

// One session for all sections. No persistent keys, legacy storage or publishing.
export function createWorkspaceSession({keys,openRecords,draftEditsEnabled,device}){
 let records=null,closed=false,busy=false,blocked=false,revision=null;
 function check(){if(closed)throw Error("Account locked");}
 async function run(action){check();if(busy)throw Error("Operation in progress");busy=true;try{const result=await action();check();return result;}finally{busy=false;}}
 function requireRecords(){if(!records)throw Error("Account not unlocked");return records;}
 async function read(){
  const result=projectDraft(await readAccountWithOrder(requireRecords(),{pageSize:50}));check();
  revision=result.revision;blocked=false;
  return {projection:result.projection,revision};
 }
 return {
  unlock(code,remember=false){return run(async()=>{
   if(records)throw Error("Already unlocked");
   const key=code===undefined?await device?.load():await keys.unlock(code);check();if(!key)throw Error("No trusted device");records=openRecords(key);
   try{const result=await read();if(remember&&code!==undefined&&device){try{await device.remember(key);}catch{/* Current session remains usable. */}check();}return result;}catch(error){records?.lock();records=null;revision=null;throw error;}
  });},
  refresh(){return run(read);},
  edit(operation,input){return run(async()=>{
   if(!records||draftEditsEnabled!==true||blocked)throw Error("Editing unavailable");
   if(!Object.hasOwn(operations,operation)||!input||typeof input!=="object"||Array.isArray(input)||!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<0)throw Error("Invalid edit");
   if(input.expectedRevision!==revision){blocked=true;return {ok:false,conflict:true};}
   try{
    const result=await operations[operation]({...input,client:requireRecords()});check();
    if(result?.conflict===true){blocked=true;return {ok:false,conflict:true};}
    if(result?.ok!==true||!Number.isSafeInteger(result.revision)||result.revision<revision||result.revision>revision+1)throw Error("Unconfirmed save");
    revision=result.revision;
    return {ok:true,projection:result.projection,revision};
   }catch(error){blocked=true;throw error;}
  });},
  lock(){closed=true;blocked=true;revision=null;keys.lock();records?.lock();records=null;}
 };
}
export function openAccountSession({owner,getAccessToken,draftEditsEnabled,request=fetch}){
 const keys=createDestinationKeyClient({origin:worker,owner,getAccessToken,request});
 return createWorkspaceSession({keys,draftEditsEnabled,device:{load:()=>loadDeviceKey(owner),remember:key=>rememberDeviceKey(owner,key)},openRecords:key=>createDestinationRecordClient({origin:worker,owner,key,getAccessToken,request})});
}
