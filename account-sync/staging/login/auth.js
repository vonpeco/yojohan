// UI is an auth-only staging prototype, not an authorization gate.
export function clientOptions(storage){return {auth:{flowType:"pkce",detectSessionInUrl:true,persistSession:true,autoRefreshToken:true,storage,storageKey:"yojohan-auth-staging-v1"}};}
export function stagingRedirect(location,allowedOrigin){
  if(!allowedOrigin||location.origin!==allowedOrigin||!allowedOrigin.startsWith("https://")||allowedOrigin==="https://vonpeco.github.io"||allowedOrigin==="https://yojohan.net"||allowedOrigin==="https://www.yojohan.net")throw Error("Entorno de pruebas no configurado.");
  return location.origin+location.pathname;
}
export async function signIn(auth,redirectTo){
  const {error}=await auth.signInWithOAuth({provider:"google",options:{redirectTo}});
  if(error)throw Error("No se pudo iniciar el acceso con Google.");
}
export async function verifiedUser(auth){
  const {data,error}=await auth.getUser();
  if(error||!data?.user||data.user.is_anonymous===true)return null;
  return {id:data.user.id,email:data.user.email??""};
}
export async function signOut(auth){
  const {error}=await auth.signOut({scope:"local"});
  if(error)throw Error("No se pudo cerrar la sesión. Intentá nuevamente.");
}

export async function authorizedUser(auth,fetcher=fetch){
  const user=await verifiedUser(auth);
  if(!user)return null;
  const {data,error}=await auth.getSession();
  const token=data?.session?.access_token;
  if(error||!token)throw Error("No se pudo recuperar la sesión.");
  const response=await fetcher("/api/session",{method:"GET",headers:{Authorization:"Bearer "+token},cache:"no-store",redirect:"error"});
  if(response.status===403)throw Error("Esta cuenta no está autorizada.");
  if(!response.ok)throw Error("No se pudo verificar el acceso con el servidor.");
  const result=await response.json();
  if(result.userId!==user.id)throw Error("La identidad no coincide.");
  return user;
}
