import { RuntimeFailure } from './contracts';
export const deploymentModes=['TEABLE_LOCAL_SELF_HOSTED','TEABLE_PRIVATE_NETWORK','TEABLE_CLOUD','TEABLE_DISABLED_OR_UNAVAILABLE'] as const;
const onCloudflare=()=>typeof navigator!=='undefined'&&navigator.userAgent==='Cloudflare-Workers';
export function deploymentConfiguration(env:Readonly<Record<string,string|undefined>>=process.env,cloudflare=onCloudflare()){
  const mode=env.TRACEGRID_TEABLE_MODE??'TEABLE_CLOUD';
  if(!(deploymentModes as readonly string[]).includes(mode))throw new RuntimeFailure('not_configured','TraceGrid persistence deployment mode is invalid.',503);
  const degraded=env.TRACEGRID_DEGRADED_PERSISTENCE??'retain-memory';
  if(!['retain-memory','local-queue'].includes(degraded))throw new RuntimeFailure('not_configured','TraceGrid degraded persistence mode is invalid.',503);
  if(degraded==='local-queue'&&cloudflare)throw new RuntimeFailure('not_configured','Local-queue persistence needs a lasting disk, which Cloudflare Workers do not have. Use retain-memory.',503);
  const directory=env.TRACEGRID_RECONCILIATION_DIRECTORY;
  if(degraded==='local-queue'&&(!directory?.startsWith('/')||directory==='/'))throw new RuntimeFailure('not_configured','Approved local reconciliation requires an absolute private storage directory.',503);
  return {mode:mode as typeof deploymentModes[number],degraded:degraded as 'retain-memory'|'local-queue',directory,available:mode!=='TEABLE_DISABLED_OR_UNAVAILABLE',cloudfilt:{status:'removed' as const,message:'CloudFilt is not installed. Cloudflare bot defense covers site traffic.'}};
}
export function assertPersistenceEnabled(){if(!deploymentConfiguration().available)throw new RuntimeFailure('storage_unavailable','Persistence is disabled or unavailable. Active state is retained; external execution and workspace reset are blocked.',503);}
