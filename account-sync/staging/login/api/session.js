import {handleRequest} from "../../auth-worker.mjs";
// Web-standard Vercel handler. Only the isolated auth test has these bindings.
export async function GET(request){
  return handleRequest(request,process.env);
}
