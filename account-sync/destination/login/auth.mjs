export const site="https://vonpeco.github.io",redirectTo=site+"/yojohan/account/",worker="https://yojohan-account.madcapsoru.workers.dev",destination="d7b493dc-29c9-4c89-a973-5c17f68f73aa";
export function clientOptions(storage){return {auth:{flowType:"pkce",detectSessionInUrl:true,persistSession:true,autoRefreshToken:true,storage,storageKey:"yojohan-account-destination-v1"}};}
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
