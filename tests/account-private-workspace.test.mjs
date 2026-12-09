import test from "node:test";
import assert from "node:assert/strict";
import {animeLabel,workspaceTabs,mountPrivateWorkspace} from "../account-sync/destination/login/private-workspace.mjs";
const row=(id,payload)=>({id,payload});
function projection(){return {readOnly:true,recordCount:1076,sections:{feedPosts:[row("p",{text:"<script>private</script>"})],challenges:[row("c",{name:"AWC 2026"})],stacks:[row("s",{title:"Gundam",items:[{id:2,title:"Zeta"},{id:1,title:" "}]})],askPeco:[row("q",{question:"Question"})]},workspace:{seasonalPlanner:{"2027-winter-3":{anime:{id:3,title:"Title"},choice:"planning"}},dateOverrides:{}}};}
function rootFixture(){
 const doc={createElement(tag){return {tag,ownerDocument:doc,children:[],attributes:{},value:"",onclick:null,set textContent(v){this.value=v;this.children=[];},get textContent(){return this.value+this.children.map(c=>c.textContent).join("");},append(...children){this.children.push(...children);},replaceChildren(...children){this.value="";this.children=children;},setAttribute(k,v){this.attributes[k]=v;}};}};
 return doc.createElement("div");
}
test("nonblank anime labels and account section counts",()=>{assert.equal(animeLabel({id:1,title:" "}),"Anime MAL #1");assert.equal(animeLabel({id:2,title:"Zeta"}),"Zeta");assert.equal(animeLabel({}),"Título no disponible");assert.equal(workspaceTabs(projection()).find(t=>t.id==="stacks").count,1);assert.throws(()=>workspaceTabs({...projection(),readOnly:false}));});
test("private view navigates without collapsed stack titles and clears handlers on disposal",()=>{const root=rootFixture(),dispose=mountPrivateWorkspace(root,projection()),nav=root.children[2],body=root.children[3];assert.ok(body.textContent.includes("<script>private</script>"));nav.children.find(b=>b.textContent.startsWith("Stacks")).onclick();assert.ok(body.textContent.includes("Zeta"));assert.ok(body.textContent.includes("Anime MAL #1"));assert.ok(body.textContent.indexOf("Zeta")<body.textContent.indexOf("Anime MAL #1"));dispose();assert.equal(root.children.length,0);assert.ok(nav.children.every(b=>b.onclick===null));});
