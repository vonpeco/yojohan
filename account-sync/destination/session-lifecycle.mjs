// Holds only an in-memory session. Never store keys, recovery codes or decrypted snapshots.
export function createSessionLifecycle(openSession){
 let owner=null,session=null,generation=0;
 function lock(){generation++;session?.lock();session=null;}
 function setOwner(next){if(next!==owner){lock();owner=next;}}
 function revoke(){setOwner(null);lock();}
 async function unlock(getVerifiedSession,code,remember=false){
  if(!owner||session)throw Error("Account unavailable or already unlocked");
  const current=++generation,expectedOwner=owner;
  const options=await getVerifiedSession();
  if(current!==generation||owner!==expectedOwner||options.owner!==expectedOwner)throw Error("Session changed");
  const next=openSession(options);session=next;
  try{
   const result=await next.unlock(code,remember);
   if(current!==generation||session!==next)throw Error("Session changed");
   return result;
  }catch(error){next.lock();if(session===next){session=null;generation++;}throw error;}
 }
 async function run(method,...args){
  const current=generation,active=session;
  if(!owner||!active)throw Error("Account locked");
  const result=await active[method](...args);
  if(generation!==current||session!==active)throw Error("Session changed");
  return result;
 }
 return {setOwner,revoke,lock,unlock,refresh:()=>run("refresh"),edit:(operation,input)=>run("edit",operation,input)};
}
