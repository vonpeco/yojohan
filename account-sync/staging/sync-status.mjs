// Isolated display adapter; never claim synchronization of the entire remote account.
// "synced" describes outgoing changes on this device only.
const labels={
 synced:"Cambios enviados",syncing:"Sincronizando…",pending:"Cambios pendientes",
 offline:"Sin conexión",conflict:"Conflicto de versiones",blocked:"Sincronización bloqueada"
};
export function renderSyncStatus(element,update){
 if(!element||!update||!Object.hasOwn(labels,update.state))throw Error("Invalid sync status");
 const count=Number.isSafeInteger(update.pending)&&update.pending>=0?update.pending:null;
 const conflicts=Number.isSafeInteger(update.conflicts)&&update.conflicts>0?update.conflicts:null;
 const details=[];
 if(count!==null&&count>0)details.push(count+" pendientes");
 if(conflicts!==null)details.push(conflicts+" conflictos");
 if(update.reason==="other-tab")details.push("otra pestaña está sincronizando");
 if(update.reason==="cross-tab-lock-unavailable")details.push("navegador no compatible");
 element.dataset.state=update.state;
 element.textContent=labels[update.state]+(details.length?" · "+details.join(" · "):"");
}
