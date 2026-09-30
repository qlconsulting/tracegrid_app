export const MCP_BROWSER_OAUTH = {
 newzai:{registrationGrants:['authorization_code','refresh_token'],name:'NewzAI',endpoint:'https://api.newzai.ai/mcp/',issuer:'https://api.newzai.ai/',resource:'https://api.newzai.ai/mcp',authorization:'https://api.newzai.ai/authorize',token:'https://api.newzai.ai/token',registration:'https://api.newzai.ai/register',metadata:'https://api.newzai.ai/.well-known/oauth-authorization-server',scopes:['openid','https://www.googleapis.com/auth/userinfo.email','https://www.googleapis.com/auth/userinfo.profile']},
 'reap-mcp':{registrationGrants:['authorization_code'],name:'Reap',endpoint:'https://mcp.reap.video/mcp',issuer:'https://mcp.reap.video',resource:'https://mcp.reap.video',authorization:'https://mcp.reap.video/oauth/authorize',token:'https://mcp.reap.video/oauth/token',registration:'https://mcp.reap.video/oauth/register',metadata:'https://mcp.reap.video/.well-known/oauth-authorization-server',scopes:[]},
} as const;
export type BrowserOAuthProviderId=keyof typeof MCP_BROWSER_OAUTH;
export function mcpOAuthSignInReturn(from?:string|null):string{return from&&/^\/mcp\/authorize\?providerId=(?:newzai|reap-mcp)$/.test(from)?from:'/';}
export function mcpBrowserOAuth(id:string|undefined){return id&&Object.hasOwn(MCP_BROWSER_OAUTH,id)?MCP_BROWSER_OAUTH[id as BrowserOAuthProviderId]:undefined;}
