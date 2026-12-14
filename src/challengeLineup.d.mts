export function remainingCatalogue<T extends {id:number;title:string}>(catalog:readonly T[],selected:readonly {id:string;title:string}[]):T[];
export function orderedPublicIds(privateOrder:readonly string[],publicIds:readonly string[]):string[];
export function matchesCriterionFilter(status:string,filter:string):boolean;
