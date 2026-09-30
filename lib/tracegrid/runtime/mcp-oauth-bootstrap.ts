import 'server-only';
import { durableStore, runtimeService } from './bootstrap';
import { TeableCredentialVault } from './credentials';
import { createProviderSetup } from './provider-setup';
import { createMcpBrowserOAuth } from './mcp-browser-oauth';
import { requireAdministrator } from './engine';
const setup=createProviderSetup(durableStore),vault=new TeableCredentialVault();
export const mcpBrowserOAuthHandlers=createMcpBrowserOAuth({
 identity:request=>runtimeService.identity(request),install:(id,actor)=>setup.install(id,actor),connection:id=>durableStore.getConnection(id),readKey:()=>process.env.MCP_TOKEN_VAULT_KEY,
 async saveToken(connection,token,request){const actor=await runtimeService.identity(request);requireAdministrator(actor);const credential=vault.sealMcpToken(token,connection.id,connection.endpoint);await durableStore.approveOrigin(connection.endpoint,actor);await durableStore.configureConnection({...connection,credential,enabled:true,revision:connection.revision+1,health:'Not configured',lastCheckedAt:null,error:null},actor);},
 check:(connectionId,request)=>runtimeService.command({action:'check',connectionId},request),
});
