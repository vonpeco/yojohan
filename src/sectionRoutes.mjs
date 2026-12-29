export const sectionPaths=Object.freeze({feed:"feed",challenges:"challenges",schedule:"schedule",seasonal:"seasonal-planner",stacks:"stacks",ask:"ask-peco",statistics:"statistics",history:"history",favorites:"favorites-by-year",music:"music"});
const byPath=new Map(Object.entries(sectionPaths).map(([key,path])=>[path,key]));
export function routeInfo(pathname,base){
 const relative=pathname.startsWith(base)?pathname.slice(base.length):pathname.replace(/^\//,"");
 const parts=relative.split("/").filter(Boolean);
 const shared=parts[0]==="share";
 const slug=shared?(parts[1]||"vonpeco-challenges"):"vonpeco-challenges";
 const section=byPath.get(shared?parts[2]:parts[0]);
 return {slug,section,publicRoute:shared||!!section};
}
export function sectionFromLocation(pathname,base,search){
 const route=routeInfo(pathname,base);
 if(route.section)return route.section;
 const q=new URLSearchParams(search);return (route.slug!=="vonpeco-challenges"?byPath.get(q.get("section")):undefined)??(q.has("stack")||q.has("stacks")?"stacks":"feed");
}
export function sectionAddress(base,slug,section){
 if(!Object.hasOwn(sectionPaths,section))throw Error("Unknown section");
 return slug==="vonpeco-challenges"?base+sectionPaths[section]+"/":base+"share/"+encodeURIComponent(slug)+"/";
}

// Separate owner entry, never a public navigation section.
export function isLoginPath(pathname,base){return pathname===base+"login"||pathname===base+"login/";}
