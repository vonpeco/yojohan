import type {SupabaseClient, SupabaseClientOptions} from "@supabase/supabase-js";
export const site:string,redirectTo:string,worker:string,destination:string,appReturnKey:string,supabaseUrl:string,supabasePublishableKey:string;
export function clientOptions(storage:Storage):SupabaseClientOptions<"public">;
export function checkDestination(auth:SupabaseClient["auth"],fetcher?:typeof fetch,options?:{capabilities?:false}):Promise<boolean>;
export function consumeAppReturn(storage:Storage):boolean;

export function checkDestination(auth:SupabaseClient["auth"],fetcher:typeof fetch,options:{capabilities:true}):Promise<{draftEditsEnabled:boolean}>;
