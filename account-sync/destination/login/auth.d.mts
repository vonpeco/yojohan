import type {SupabaseClient, SupabaseClientOptions} from "@supabase/supabase-js";
export const legacySite:string,customSite:string,appBase:string,accountPath:string,site:string,redirectTo:string,worker:string,destination:string,appReturnKey:string,supabaseUrl:string,supabasePublishableKey:string;
type AuthStorage=Pick<Storage,"getItem"|"setItem"|"removeItem">;
export const authStorageKey:string;
export function createAuthStorage(temporary:AuthStorage,persistent:AuthStorage):AuthStorage & {remembered():boolean;setRemembered(value:boolean):void};
export function clientOptions(storage:AuthStorage):SupabaseClientOptions<"public">;
export function checkDestination(auth:SupabaseClient["auth"],fetcher?:typeof fetch,options?:{capabilities?:false;expectedOwner?:string}):Promise<boolean>;
export function consumeAppReturn(storage:Storage):boolean;

export function checkDestination(auth:SupabaseClient["auth"],fetcher:typeof fetch,options:{capabilities:true;expectedOwner?:string}):Promise<{draftEditsEnabled:boolean}>;

export function verifiedSessionOptions(auth:SupabaseClient["auth"],owner:string,fetcher?:typeof fetch):Promise<{owner:string;draftEditsEnabled:boolean;getAccessToken:()=>Promise<string>}>;

export function isAccountAppLocation(origin:string,pathname:string,search?:string):boolean;
export function consumeAppReturnPath(storage:Pick<Storage,"getItem"|"removeItem">,origin?:string):string|null;
