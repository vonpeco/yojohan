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
 <p>Cuando está habilitado, yojohan. cuenta solicitudes de páginas en el servidor para conocer el uso del sitio. Conserva estadísticas agrupadas por día, hora, sección, país y región aproximados, categorías y dominios principales de procedencia (sin subdominios personales, rutas ni parámetros), dispositivo y familia de navegador, sin registrar IPs completas, direcciones, coordenadas, URLs de origen completas, user-agents completos ni historiales individuales.</p>
 <p>La dirección de red se utiliza de forma transitoria para estimar conexiones únicas mediante grupos pequeños que cambian cada día a medianoche de Argentina. No se guarda la dirección ni un identificador individual; los grupos se eliminan después del día siguiente y los totales agrupados tras 30 días. Las cifras son aproximadas. Solo la administradora accede al panel. El servicio utiliza Vercel y Cloudflare y respeta Global Privacy Control, Do Not Track y la opción de desactivar el registro.</p>
 <button type="button" onClick={change}>{disabled?"Permitir registro de visitas":"Desactivar registro de visitas"}</button><small role="status">{message}</small>
 <p>La preferencia se guarda mediante una cookie de este sitio. No afecta registros anteriores ni el funcionamiento de la página.</p></details>;
}
