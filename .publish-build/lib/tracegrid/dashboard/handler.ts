import type { Identity } from '../runtime/contracts';
import type { RuntimeState, Completion } from '../runtime/persistence-types';
import { accelerateDashboard } from '../geo/clickhouse-sidecar';
import { currentDashboardRun, dashboardNeedsCompletions, dashboardSnapshot, emptyDashboard } from './projection';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'};
const requestedRevision=(value:string|null)=>{const match=/^"(\d{1,7})"$/.exec(value??'');if(!match)return null;const revision=Number(match[1]);return Number.isSafeInteger(revision)?revision:null;};
export function createDashboardHandler(dependencies:{authenticate:(request:Request)=>Promise<Identity|null>;snapshot:(actor:Identity)=>Promise<RuntimeState>;completions:()=>Promise<Completion[]>;revision?:(actor:Identity)=>Promise<number>}){
 return async(request:Request)=>{
  try{
   const actor=await dependencies.authenticate(request);
   if(!actor||!['administrator','user'].includes(actor.role))return Response.json({error:'Sign in to view your current mission.'},{status:401,headers});
   // The same saved revision is the same projection. Skip the completion scan until the journal moves.
   const requested=requestedRevision(request.headers.get('if-none-match'));
   const revision=dependencies.revision?await dependencies.revision(actor):undefined;
   if(requested!==null&&revision===requested)return new Response(null,{status:304,headers:{...headers,ETag:`"${requested}"`}});
   const state=await dependencies.snapshot(actor);
   const responseHeaders=revision===undefined?headers:{...headers,ETag:`"${revision}"`};
   // The browser paints this finished snapshot. Tool calls stay on the server.
   const paint=(snapshot:ReturnType<typeof emptyDashboard>)=>revision===undefined?snapshot:{...snapshot,revision};
   const accelerated=async(snapshot:ReturnType<typeof emptyDashboard>)=>{
    try{return await accelerateDashboard(snapshot,{administrator:actor.role==='administrator'});}
    catch{return snapshot;}
   };
   if(!currentDashboardRun(state,actor))return Response.json(paint(await accelerated(emptyDashboard())),{headers:responseHeaders});
   const completions=dashboardNeedsCompletions(state,actor)?await dependencies.completions():[];
   return Response.json(paint(await accelerated(dashboardSnapshot(state,actor,completions))),{headers:responseHeaders});
  }catch{return Response.json({error:'Current mission data is unavailable. Refresh to check the saved state.'},{status:503,headers});}
 };
}
