export type YouTubeVideo={id:string;start:number;watch:string};
export function youtubeVideo(value:string):YouTubeVideo|null;
export function youtubeTextParts(text:string):{text:string;video?:YouTubeVideo}[];
export function youtubeEmbed(video:YouTubeVideo,origin:string):string;
