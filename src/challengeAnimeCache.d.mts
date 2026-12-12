type AnimeMetadata=Record<number,{title:string;posterUrl?:string}>;
export function loadChallengeAnimeCache(storage?:Storage):AnimeMetadata;
export function storeChallengeAnimeCache(value:AnimeMetadata,storage?:Storage):void;
