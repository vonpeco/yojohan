import type {CloudWorkspaceRecord} from "./cloudSync.js";
export function stacksCredentials(code:string):Promise<{id:string;secret:string}>;
export function mergeStacks<T>(base:Record<string,T>,local:Record<string,T>,remote:Record<string,T>,prefer?:"local"|"remote"):{selections:Record<string,T>;conflicts:string[]};
export function syncStacks<T>(args:{api:string;code:string;local:{selections:Record<string,T>;baseline:Record<string,T>;version:number};decode:(value:unknown)=>Record<string,T>;prefer?:"local"|"remote";request?:typeof fetch}):Promise<{selections:Record<string,T>;conflicts:string[];version:number}>;
