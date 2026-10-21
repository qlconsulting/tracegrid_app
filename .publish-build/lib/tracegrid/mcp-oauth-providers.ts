export const MCP_BROWSER_OAUTH = {
 newzai:{registrationGrants:['authorization_code','refresh_token'],name:'NewzAI',endpoint:'https://api.newzai.ai/mcp/',issuer:'https://api.newzai.ai/',resource:'https://api.newzai.ai/mcp',authorization:'https://api.newzai.ai/authorize',token:'https://api.newzai.ai/token',registration:'https://api.newzai.ai/register',metadata:'https://api.newzai.ai/.well-known/oauth-authorization-server',scopes:['openid','https://www.googleapis.com/auth/userinfo.email','https://www.googleapis.com/auth/userinfo.profile']},
} as const;
export type BrowserOAuthProviderId=keyof typeof MCP_BROWSER_OAUTH;
export function mcpOAuthSignInReturn(from?:string|null):string{return from&&/^\/mcp\/authorize\?providerId=newzai$/.test(from)?from:'/';}
export function mcpBrowserOAuth(id:string|undefined){return id&&Object.hasOwn(MCP_BROWSER_OAUTH,id)?MCP_BROWSER_OAUTH[id as BrowserOAuthProviderId]:undefined;}
