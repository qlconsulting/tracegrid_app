import { redirect } from 'next/navigation';
import { runtimeService } from '@/lib/tracegrid/runtime/bootstrap';
import { administrativeView } from '@/lib/tracegrid/runtime/customer-view';
import McpOAuthAuthorization from '@/components/tracegrid/components/admin/McpOAuthAuthorization';
export const dynamic='force-dynamic';
export default async function McpAuthorizePage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const params=await searchParams,providerId=typeof params.providerId==='string'?params.providerId:'';
 const actor=await runtimeService.identity().catch(()=>null);if(!actor)redirect(`/login?from=${encodeURIComponent(`/mcp/authorize?providerId=${encodeURIComponent(providerId)}`)}`);
 if(!administrativeView(actor))return <main className="p-8">Only the authorized TraceGrid administrator can connect a provider.</main>;
 return <McpOAuthAuthorization providerId={providerId} result={typeof params.result==='string'?params.result:undefined}/>;
}
