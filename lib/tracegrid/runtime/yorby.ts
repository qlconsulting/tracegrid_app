import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { ANYTHING_ENDPOINT, YORBY_FUNCTION_ID, YORBY_PROVIDER_ID } from '../yorby-contract';
import { RuntimeFailure, type Connection } from './contracts';
import { createSafeTransport, type SafeTransport } from './network';
import { deadline } from './sanitize';

export function isYorbyConnection(connection:Connection) {
  return connection.providerId === YORBY_PROVIDER_ID || connection.credential.kind === 'worker' && connection.credential.provider === YORBY_PROVIDER_ID;
}
/** Public metadata inspection only. Never sends a credential or calls run/build/publish. */
export async function inspectYorbyFunction(connection:Connection, transportFactory?:()=>SafeTransport):Promise<never> {
  if(connection.endpoint!==ANYTHING_ENDPOINT||connection.kind!=='mcp'||connection.transport!=='streamable-http')throw new RuntimeFailure('destination_blocked','Use the pinned Anything API MCP endpoint for Yorby.',400);
  const network=transportFactory?.()??createSafeTransport(ANYTHING_ENDPOINT,[new URL(ANYTHING_ENDPOINT).origin],{},15000);
  const client=new Client({name:'TraceGrid Yorby contract inspection',version:'1.0.0'},{capabilities:{}});
  client.onerror=()=>{};
  try {
    return await deadline((async()=>{
      await client.connect(new StreamableHTTPClientTransport(new URL(ANYTHING_ENDPOINT),{fetch:network.fetch,reconnectionOptions:{maxRetries:0,initialReconnectionDelay:1000,maxReconnectionDelay:1000,reconnectionDelayGrowFactor:1}}),{timeout:10000});
      const catalog=await client.listTools({},{timeout:10000});
      if(!catalog.tools.some(tool=>tool.name==='run')||!catalog.tools.some(tool=>tool.name==='spec'))throw new RuntimeFailure('tool_unavailable','Anything API did not expose its run and spec contracts. No function was executed.',409);
      const spec=await client.callTool({name:'spec',arguments:{function_id:YORBY_FUNCTION_ID}},undefined,{timeout:15000});
      if(spec.isError)throw new RuntimeFailure('tool_unavailable','Anything API could not expose the supplied Yorby function specification. The ID may be private or unavailable. Function inputs, access, duration and the TraceGrid team slug remain unverified; no tracking was started.',409);
      throw new RuntimeFailure('tool_unavailable','A Yorby function specification is now accessible. Review its inputs, access, scheduling effects and execution duration, and confirm the TraceGrid team slug before enabling this tool. No function was run.',409);
    })(),30000);
  }catch(error){if(error instanceof RuntimeFailure)throw error;throw new RuntimeFailure('tool_unavailable','Anything API function inspection failed. No tracking or scheduling operation was attempted.',409);}
  finally{await client.close().catch(()=>undefined);await network.close().catch(()=>undefined);}
}
