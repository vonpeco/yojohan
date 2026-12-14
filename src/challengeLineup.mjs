// Keep optional catalogue entries separate from persisted criterion assignments.
export function remainingCatalogue(catalog,selected){
 const normalize=s=>String(s??"").trim().toLowerCase().replace(/[’‘]/g,"'");
 const ids=new Set(selected.map(k=>k.id));
 const titles=new Set(selected.map(k=>normalize(k.title)));
 return catalog.filter(k=>!ids.has("90s-"+k.id)&&!titles.has(normalize(k.title)));
}
export function orderedPublicIds(privateOrder,publicIds){
 const present=new Set(publicIds),seen=new Set(),result=[];
 for(const id of [...privateOrder,...publicIds]){
  if(present.has(id)&&!seen.has(id)){seen.add(id);result.push(id);}
 }
 return result;
}
export function matchesCriterionFilter(status,filter){
 return filter==="all"||(filter==="pending_validation"?status!=="completed":status===filter);
}
