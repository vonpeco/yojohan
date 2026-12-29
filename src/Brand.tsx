export const BRAND_TAGLINE = "Your own little anime galaxy.";

export function Brand({tagline=false}:{tagline?:boolean}={}) {
  return <>
    <img className="brand-mark" src={import.meta.env.BASE_URL + "icon.svg"} alt="" width="36" height="36" />
    <span className="brand-copy">
      <b>yojohan<i>.</i></b>
      {tagline&&<small className="brand-tagline" lang="en">{BRAND_TAGLINE}</small>}
    </span>
  </>;
}
