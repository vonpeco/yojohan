import {useState} from "react";
import "./visitors.css";
const name="yojohan-analytics-opt-out";
const optedOut=()=>document.cookie.split(";").some(c=>c.trim()===name+"=1");
export default function VisitorsPrivacy(){
 const [disabled,setDisabled]=useState(optedOut),[message,setMessage]=useState("");
 function change(){
  document.cookie=name+"="+(disabled?"":"1")+"; Path=/; Max-Age="+(disabled?"0":"31536000")+"; SameSite=Lax; Secure";
  const next=optedOut();setDisabled(next);setMessage(next?"Registro desactivado en este navegador.":disabled?"Preferencia eliminada.":"No se pudo guardar la preferencia.");
 }
 return <details className="visitors-privacy"><summary>Privacy · Privacidad</summary>
 <p>Cuando está habilitado, yojohan. registra solicitudes de páginas en el servidor para conocer el uso del sitio. El registro puede incluir fecha, sección, dirección IP, país aproximado, dominio de procedencia y tipo general de dispositivo. No identifica personas ni utiliza huellas digitales o cookies publicitarias.</p>
 <p>El historial es privado para la administradora. Las IP se conservan hasta 30 días y después quedan únicamente estadísticas agregadas sin direcciones IP. El servicio utiliza Vercel y Cloudflare. Se respetan las señales Global Privacy Control y Do Not Track.</p>
 <button type="button" onClick={change}>{disabled?"Permitir registro de visitas":"Desactivar registro de visitas"}</button><small role="status">{message}</small>
 <p>La preferencia se guarda mediante una cookie de este sitio. No afecta registros anteriores ni el funcionamiento de la página.</p></details>;
}
