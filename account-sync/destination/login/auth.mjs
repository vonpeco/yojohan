export const legacySite="https://vonpeco.github.io",customSite="https://yojohan.net";
export const site=typeof location!=="undefined"&&location.origin===customSite?customSite:legacySite;
export const appBase=site===customSite?"/":"/yojohan/";
export const accountPath=appBase+"account/",redirectTo=site+accountPath,worker="https://yojohan-account.madcapsoru.workers.dev",destination="d7b493dc-29c9-4c89-a973-5c17f68f73aa";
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
// Coalesce only concurrent checks for the exact same session and transport.
const inFlightChecks=new WeakMap();
export async function checkDestination(auth,fetcher=fetch,{capabilities=false,expectedOwner}={}){
 const {data:session,error:sessionError}=await auth.getSession();
 const owner=session?.session?.user?.id,token=session?.session?.access_token;
 if(sessionError||!token||!owner)throw Error("La sesión no coincide.");
 if(expectedOwner!==undefined&&owner!==expectedOwner)throw Error("No se pudo verificar Google.");
 let pending=inFlightChecks.get(auth);
 if(!pending||pending.owner!==owner||pending.token!==token||pending.fetcher!==fetcher){
  // Both independent remote checks use the same token. Neither grants access alone.
  const promise=(async()=>{
   const [userResponse,response]=await Promise.all([
    auth.getUser(token),
    fetcher(worker+"/api/session",{headers:{Authorization:"Bearer "+token},cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(10000)})
   ]);
   const {data,error}=userResponse;
   if(error||!data?.user||data.user.is_anonymous===true||data.user.id!==owner)throw Error("No se pudo verificar Google.");
   if(!response.ok)throw Error("El Worker rechazó el acceso ("+response.status+").");
   const result=await response.json();
   if(result.userId!==owner||result.destination!==destination)throw Error("El destino no coincide.");
   return {draftEditsEnabled:result.draftEditsEnabled===true};
  })();
  pending={owner,token,fetcher,promise};inFlightChecks.set(auth,pending);
  const remove=()=>{if(inFlightChecks.get(auth)?.promise===promise)inFlightChecks.delete(auth);};
  void promise.then(remove,remove);
 }
 const result=await pending.promise;
 return capabilities?result:true;
}

// One verified connection can be used immediately to open a remembered device.
// Every records request still obtains a live token bound to this verified owner.
export async function verifiedSessionOptions(auth,owner,fetcher=fetch){
 if(typeof owner!=="string"||!owner)throw Error("Session unavailable");
 const {draftEditsEnabled}=await checkDestination(auth,fetcher,{capabilities:true,expectedOwner:owner});
 const getAccessToken=async()=>{
  const {data,error}=await auth.getSession();
  if(error||data?.session?.user?.id!==owner||!data.session.access_token)throw Error("Session changed");
  return data.session.access_token;
 };
 await getAccessToken();
 return {owner,getAccessToken,draftEditsEnabled};
}

export const appReturnKey="yojohan-account-return-to-original-v1";
export const supabaseUrl="https://lqkgpctqfhlsdkcpftci.supabase.co",supabasePublishableKey="sb_publishable_mB7Rm-Z9fcW-koizK2n-_w_ZANXFw-8";
export function consumeAppReturn(storage){
 try{const requested=storage.getItem(appReturnKey)==="1";storage.removeItem(appReturnKey);return requested;}catch{return false;}
}

// Only the official application, its sections and explicit login can restore owner editing.
// Recovery, other publications and arbitrary paths remain outside this boundary.
const appSectionPaths=new Set(["feed","challenges","schedule","seasonal-planner","stacks","ask-peco","statistics","history","favorites-by-year","music"]);
export function isAccountAppLocation(origin,pathname,search=""){
 if(![legacySite,customSite].includes(origin)||new URLSearchParams(search).has("backup-inventory"))return false;
 const base=origin===customSite?"/":"/yojohan/";
 if(pathname===base)return true;
 if(!pathname.startsWith(base))return false;
 const match=/^([a-z-]+)\/?$/.exec(pathname.slice(base.length));
 return !!match&&(match[1]==="login"||appSectionPaths.has(match[1]));
}
// Keep the existing OAuth callback registered with Google/Supabase. Return only
// to a recognized same-origin section, never to arbitrary stored redirect URLs.
export function consumeAppReturnPath(storage,origin=site){
 try{
  const requested=storage.getItem(appReturnKey);storage.removeItem(appReturnKey);
  if(![legacySite,customSite].includes(origin))return null;
  if(requested==="1")return origin===customSite?"/":"/yojohan/";
  return typeof requested==="string"&&isAccountAppLocation(origin,requested)?requested:null;
 }catch{return null;}
}
