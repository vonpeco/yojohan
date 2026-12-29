import {mkdir,copyFile} from "node:fs/promises";
import {sectionPaths} from "../src/sectionRoutes.mjs";
// GitHub Pages serves directory indexes directly; no redirect or service worker required.
for(const path of [...Object.values(sectionPaths),"login"]){
 await mkdir("dist/"+path,{recursive:true});
 await copyFile("dist/index.html","dist/"+path+"/index.html");
}
