export type MusicPlaylist={id:string;url:string;title:string};
export function youtubePlaylist(value:unknown):{id:string;url:string}|null;
export const featuredPlaylists:readonly MusicPlaylist[];
export function playlistEmbed(id:string,videoId?:string,autoplay?:boolean):string;
export function formatMusicDuration(value:unknown):string;
