import type { Identity } from '../runtime/contracts';
import type { RuntimeState, Completion } from '../runtime/persistence-types';
import { currentDashboardRun, dashboardSnapshot, emptyDashboard } from './projection';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'};
export function createDashboardHandler(dependencies:{authenticate:(request:Request)=>Promise<Identity|null>;snapshot:(actor:Identity)=>Promise<RuntimeState>;completions:()=>Promise<Completion[]>}){
 return async(request:Request)=>{
  try{
   const actor=await dependencies.authenticate(request);
   if(!actor||!['administrator','user'].includes(actor.role))return Response.json({error:'Sign in to view your current mission.'},{status:401,headers});
   const state=await dependencies.snapshot(actor);
   if(!currentDashboardRun(state,actor))return Response.json(emptyDashboard(),{headers});
   return Response.json(dashboardSnapshot(state,actor,await dependencies.completions()),{headers});
  }catch{return Response.json({error:'Current mission data is unavailable. Refresh to check the saved state.'},{status:503,headers});}
 };
}
