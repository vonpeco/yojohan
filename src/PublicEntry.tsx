import {useEffect,useState} from "react";
import PublicPage from "./PublicPage";
import {Brand} from "./Brand";
import {GoogleAccountButton,useGoogleAccount} from "./GoogleAccount";
import {isLoginPath} from "./sectionRoutes.mjs";

// Keep the same provider mounted between sign-in and the public interface.
// An unremembered workspace key must not be lost to a full page navigation.
export default function PublicEntry(){
 const account=useGoogleAccount();
 const base=import.meta.env.BASE_URL;
 const [loginPage,setLoginPage]=useState(()=>isLoginPath(window.location.pathname,base));
 useEffect(()=>{
  const update=()=>setLoginPage(isLoginPath(window.location.pathname,base));
  window.addEventListener("popstate",update);
  return()=>window.removeEventListener("popstate",update);
 },[base]);
 if(!loginPage)return <PublicPage/>;
 function returnToFeed(){
  window.history.replaceState(null,"",base+"feed/");
  setLoginPage(false);
 }
 return <main className="public-shell owner-login-shell">
  <section className="owner-login-card" aria-labelledby="owner-login-title">
   <div className="brand"><Brand tagline /></div>
   <h1 id="owner-login-title">Acceso privado</h1>
   {account.enabled?<>{account.busy&&!account.verified&&<p role="status">Comprobando sesión…</p>}<GoogleAccountButton /></>:<p>El acceso está disponible en el sitio oficial de yojohan.</p>}
   <button className="owner-login-return" type="button" onClick={returnToFeed}>{account.snapshot?"Entrar a yojohan":"Volver a yojohan"}</button>
  </section>
 </main>;
}
