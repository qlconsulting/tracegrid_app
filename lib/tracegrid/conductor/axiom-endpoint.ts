// Verified platform-assigned origin of this project's published AxiomForge app.
export const AXIOMFORGE_PUBLISHED_ORIGIN='https://appshwqa1kb8gtxhpe1.teable.app';
export function configuredAxiomEndpoint(value:string|undefined):URL {
 const url=new URL(value??'');
 if(url.protocol!=='https:'||url.username||url.password||url.port||url.search||url.hash)throw Error('Invalid AxiomForge address');
 // Legacy bindings contain a transient Preview URL. Use the verified published app in every environment.
 return new URL('/api/agents/specifications',url.hostname.endsWith('.sandbox.teable.ai')?AXIOMFORGE_PUBLISHED_ORIGIN:url);
}
