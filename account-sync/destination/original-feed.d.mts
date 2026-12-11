import type {FeedPost} from "../../src/AnimeFeed";
type Snapshot={revision:number;posts:FeedPost[]};
export function projectOriginalFeed(draft:unknown):Snapshot;
export function openOriginalFeed(options:{owner:string;getAccessToken:()=>Promise<string>;draftEditsEnabled:boolean;request?:typeof fetch}):{unlock:(code:string)=>Promise<Snapshot>;save:(input:{id?:string;text:string;expectedRevision:number})=>Promise<({ok:true}&Snapshot)|{ok:false;conflict:true}>;lock:()=>void};

export function projectComposerDrafts(snapshot:unknown):{posts:import("../../src/AnimeFeed").FeedPost[];protectedCount:number};
