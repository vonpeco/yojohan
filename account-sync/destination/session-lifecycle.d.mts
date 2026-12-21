export type WorkspaceSnapshot={revision:number;projection:{readOnly:true;recordCount:number;workspace:Record<string,unknown>;sections:Record<string,{id:string;payload:Record<string,unknown>}[]>}};
export type WorkspaceEditResult=({ok:true}&WorkspaceSnapshot)|{ok:false;conflict:true};
export type WorkspaceOperation="favoriteYears"|"favoriteYear"|"challengeManagement"|"createChallenge"|"challengeName"|"stackMetadata"|"stackOverride"|"feedText"|"feedDraft"|"createFeed"|"seasonalChoice"|"seasonalOverride"|"seasonalBatch"|"seasonalImport"|"askReply"|"challengeOrder"|"criterionNotes"|"selectNinetiesCriterion"|"criterionAssignments"|"criterionManual"|"criterionRule";
export type WorkspaceInput={expectedRevision:number}&Record<string,unknown>;
export type SessionOptions={owner:string;getAccessToken:()=>Promise<string>;draftEditsEnabled:boolean;request?:typeof fetch};
export type WorkspaceSession={unlock:(code?:string,remember?:boolean)=>Promise<WorkspaceSnapshot>;refresh:()=>Promise<WorkspaceSnapshot>;edit:(operation:WorkspaceOperation,input:WorkspaceInput)=>Promise<WorkspaceEditResult>;lock:()=>void};
export function createSessionLifecycle(openSession:(options:SessionOptions)=>WorkspaceSession):{
 setOwner:(owner:string|null)=>void;revoke:()=>void;lock:()=>void;
 unlock:(getVerifiedSession:()=>Promise<SessionOptions>,code?:string,remember?:boolean)=>Promise<WorkspaceSnapshot>;
 refresh:WorkspaceSession["refresh"];edit:WorkspaceSession["edit"];
};
