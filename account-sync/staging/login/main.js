import {mountFixturePanel} from "./fixture-panel.js";
import {createClient} from "@supabase/supabase-js";
import {clientOptions,stagingRedirect,signIn,authorizedUser,signOut} from "./auth.js";
const status=document.querySelector("#status"), login=document.querySelector("#login"), logout=document.querySelector("#logout"), heading=document.querySelector("#heading");
const showError=message=>{status.textContent=message;};
async function start(){
  const url=import.meta.env.VITE_AUTH_SUPABASE_URL;
  const key=import.meta.env.VITE_AUTH_SUPABASE_PUBLISHABLE_KEY;
  const redirect=stagingRedirect(window.location,import.meta.env.VITE_AUTH_STAGING_ORIGIN);
  if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url??"")||!key?.startsWith("sb_publishable_"))throw Error("Configuración de acceso incompleta.");
  const {auth}=createClient(url,key,clientOptions(window.sessionStorage));
  const callback=new URL(window.location.href);
  const hash=new URLSearchParams(callback.hash.slice(1));
  if(callback.searchParams.has("error")||hash.has("error")){
    window.history.replaceState(null,"",callback.pathname);
    throw Error("Google devolvió un error de autenticación. Volvé a intentar desde Chrome.");
  }
  if(callback.searchParams.has("code")){
    const {data,error}=await auth.getSession();
    if(error||!data?.session){
      window.history.replaceState(null,"",callback.pathname);
      throw Error("No se pudo completar la sesión de Google. Abrí el enlace en Chrome y volvé a iniciar sesión en la misma pestaña.");
    }
  }
  let generation=0,closeFixture=null;
  function clearFixture(){closeFixture?.();closeFixture=null;}
  async function render(){
    const current=++generation;
    clearFixture();
    let user;
    try{user=await authorizedUser(auth);}catch(error){
      if(current!==generation)return;
      heading.textContent="Acceso no verificado";
      status.textContent=error instanceof Error?error.message:"No se pudo verificar el acceso.";
      login.hidden=true;logout.hidden=false;
      return;
    }
    if(current!==generation)return;
    heading.textContent=user?"Cuenta VonPeco autorizada":"Bienvenida";
    status.textContent=user?(user.email||"Cuenta de Google verificada"):"Iniciá sesión para probar tu cuenta.";
    login.hidden=!!user;logout.hidden=!user;
    if(user){
      try{
        const {data,error}=await auth.getSession();
        if(error||!data?.session?.access_token||data.session.user.id!==user.id)throw Error("Session changed");
        const response=await fetch("https://yojohan-account-staging.madcapsoru.workers.dev/api/session",{method:"GET",headers:{Authorization:"Bearer "+data.session.access_token},cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(10000)});
        if(!response.ok)throw Error("Worker refused session");
        const remote=await response.json();
        if(remote.userId!==user.id)throw Error("Remote identity mismatch");
        if(current===generation){
          status.textContent="Cuenta Google y Worker D1 verificados. Sin migración de datos.";
          closeFixture=mountFixturePanel({owner:user.id,getAccessToken:async()=>{
            if(current!==generation)throw Error("Session changed");
            const {data,error}=await auth.getSession();
            if(current!==generation||error||data?.session?.user.id!==user.id)throw Error("Session changed");
            return data.session.access_token;
          }});
        }
      }catch{
        if(current===generation)status.textContent="Google verificado. No se pudo verificar el Worker D1.";
      }
    }
  }
  login.addEventListener("click",async()=>{login.disabled=true;try{await signIn(auth,redirect);}catch(e){showError(e.message);login.disabled=false;}});
  logout.addEventListener("click",async()=>{logout.disabled=true;clearFixture();++generation;try{await signOut(auth);await render();}catch(e){showError(e.message);}finally{logout.disabled=false;}});
  auth.onAuthStateChange(()=>{setTimeout(()=>void render().catch(()=>showError("No se pudo verificar la sesión.")),0);});
  await render();
}
void start().catch(e=>{showError(e instanceof Error ? e.message : "No se pudo configurar el acceso de prueba.");});
