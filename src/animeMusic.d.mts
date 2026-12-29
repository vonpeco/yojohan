export const recentAnimeListenCount:number;
export function cleanMusicTitle(value:unknown):string;
export function normalizeMusic(value:unknown):string;
export type MusicOverride={title:string;artist:string};
export const animeMusicOverrides:{allow:MusicOverride[];deny:MusicOverride[]};
export function createAnimeMusicFilter(options:{
 readJson:(url:string,signal:AbortSignal)=>Promise<unknown>;
 storage?:Pick<Storage,"getItem"|"setItem">;
 now?:()=>number;
 overrides?:{allow:MusicOverride[];deny:MusicOverride[]};
}):{find<T>(rows:T[],signal:AbortSignal):Promise<T|null>};
