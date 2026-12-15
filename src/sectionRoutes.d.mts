export type PublicSection="feed"|"challenges"|"schedule"|"seasonal"|"stacks"|"ask"|"statistics"|"history"|"favorites";
export const sectionPaths:Readonly<Record<PublicSection,string>>;
export function routeInfo(pathname:string,base:string):{slug:string;section:PublicSection|undefined;publicRoute:boolean};
export function sectionFromLocation(pathname:string,base:string,search:string):PublicSection;
export function sectionAddress(base:string,slug:string,section:PublicSection):string;
