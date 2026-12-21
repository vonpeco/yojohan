import React,{useState} from "react";
import {createRoot} from "react-dom/client";
import SeasonalPlanner,{type PlannerAccountStorage} from "../src/SeasonalPlanner";

function AccountFixture(){
 const [selections,setSelections]=useState<Record<string,unknown>>({});
 const saveBatch:PlannerAccountStorage["saveBatch"]=async changes=>{
  const response=await fetch("/__test_seasonal_save",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(changes)});
  if(!response.ok)throw Error("Test save rejected");
  setSelections(previous=>{const next={...previous};for(const [id,value] of Object.entries(changes)){if(value===null)delete next[id];else next[id]=value}return next;});
 };
 const refresh=async()=>{
  const response=await fetch("/__test_seasonal_refresh");
  if(!response.ok)throw Error("Test refresh rejected");
  setSelections(await response.json());
 };
 return <SeasonalPlanner accountStorage={{selections,saveBatch,refresh}}/>;
}
createRoot(document.getElementById("root")!).render(<AccountFixture/>);
