export const site="https://vonpeco.github.io",redirectTo=site+"/yojohan/account/",worker="https://yojohan-account.madcapsoru.workers.dev",destination="d7b493dc-29c9-4c89-a973-5c17f68f73aa";
export const authStorageKey="yojohan-account-destination-v1";
export function clientOptions(storage){return {auth:{flowType:"pkce",detectSessionInUrl:true,persistSession:true,autoRefreshToken:true,storage,storageKey:authStorageKey}};}

// Explicit opt-in for personal devices; never store the recovery code here.
const rememberKey=authStorageKey+"-remember-device";
const authKeys=[authStorageKey,authStorageKey+"-code-verifier",authStorageKey+"-user"];
export function createAuthStorage(temporary,persistent){
 const remembered=()=>{try{return persistent.getItem(rememberKey)==="1";}catch{return false;}};
 const current=()=>remembered()?persistent:temporary;
 return {
  getItem:key=>current().getItem(key),setItem:(key,value)=>current().setItem(key,value),removeItem:key=>current().removeItem(key),
  remembered,
  setRemembered(value){
   if(value===remembered())return;
   const from=current(),to=value?persistent:temporary;
   // Move only Supabase-owned values; never copy unrelated app data.
   for(const key of authKeys){const item=from.getItem(key);if(item===null)to.removeItem(key);else to.setItem(key,item);}
   if(value)persistent.setItem(rememberKey,"1");else persistent.removeItem(rememberKey);
   for(const key of authKeys)from.removeItem(key);
  }
 };
}
export async function checkDestination(auth,fetcher=fetch,{capabilities=false}={}){
 const {data,error}=await auth.getUser();
 if(error||!data?.user||data.user.is_anonymous===true)throw Error("No se pudo verificar Google.");
 const {data:session,error:sessionError}=await auth.getSession();
 if(sessionError||!session?.session?.access_token||session.session.user.id!==data.user.id)throw Error("La sesión no coincide.");
 const response=await fetcher(worker+"/api/session",{headers:{Authorization:"Bearer "+session.session.access_token},cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error("El Worker rechazó el acceso ("+response.status+").");
 const result=await response.json();
 if(result.userId!==data.user.id||result.destination!==destination)throw Error("El destino no coincide.");
 return capabilities?{draftEditsEnabled:result.draftEditsEnabled===true}:true;
}

export const appReturnKey="yojohan-account-return-to-original-v1";
export const supabaseUrl="https://lqkgpctqfhlsdkcpftci.supabase.co",supabasePublishableKey="sb_publishable_mB7Rm-Z9fcW-koizK2n-_w_ZANXFw-8";
export function consumeAppReturn(storage){
 try{const requested=storage.getItem(appReturnKey)==="1";storage.removeItem(appReturnKey);return requested;}catch{return false;}
}

// Only the official application and its section entrypoints can restore owner editing.
// Recovery, other publications and arbitrary paths remain outside this boundary.
const appSectionPaths=new Set(["feed","challenges","schedule","seasonal-planner","stacks","ask-peco","statistics","history","favorites-by-year"]);
export function isAccountAppLocation(origin,pathname,search=""){
 if(origin!==site||new URLSearchParams(search).has("backup-inventory"))return false;
 if(pathname==="/yojohan/")return true;
 const match=/^\/yojohan\/([a-z-]+)\/?$/.exec(pathname);
 return !!match&&appSectionPaths.has(match[1]);
}
// Keep the existing OAuth callback registered with Google/Supabase. Return only
// to a recognized same-origin section, never to arbitrary stored redirect URLs.
export function consumeAppReturnPath(storage){
 try{
  const requested=storage.getItem(appReturnKey);storage.removeItem(appReturnKey);
  if(requested==="1")return "/yojohan/";
  return typeof requested==="string"&&isAccountAppLocation(site,requested)?requested:null;
 }catch{return null;}
}
