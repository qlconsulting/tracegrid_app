import { validBraveArguments } from '../brave-contracts';
import { publicSourceUrl } from '../source-retrieval/url';
import { providerApiTools } from '../provider-catalog';
import { compileInputContract } from './validation';

/** Validate the wire request against the same reviewed contract used to reserve a task. */
export function validDirectApiRequest(providerId: string, url: URL, method: string, body?: string): boolean {
  if (providerId === 'customjs-api' && url.pathname === '/scraper') return false;
  if ([...url.searchParams.keys()].some(key=>url.searchParams.getAll(key).length>1&&!(providerId==='brave-search-api'&&key==='goggles'))) return false;
  for (const tool of providerApiTools(providerId)) {
    if (tool.available === false || tool.api.method !== method || Boolean(body) !== tool.api.sendJsonBody) continue;
    const pathKeys = tool.api.pathKeys ?? [];
    const parts = url.pathname.split('/'), expected = tool.api.path.split('/');
    if (parts.length !== expected.length) continue;
    const args: Record<string, unknown> = {};
    if (!expected.every((part, index) => {
      const key = pathKeys.find(name => part === `{${name}}`);
      if (!key) return part === parts[index];
      if (!/^[A-Za-z0-9_-]{1,200}$/.test(parts[index])) return false;
      args[key] = parts[index]; return true;
    })) continue;
    const argumentFor = new Map(tool.api.queryKeys.map(key => [tool.api.queryNames?.[key] ?? key, key]));
    if ([...url.searchParams.keys()].some(name => !argumentFor.has(name))) continue;
    const properties = (tool.inputSchema.properties ?? {}) as Record<string, {type?: string}>;
    for (const [name, value] of url.searchParams) {
      const key = argumentFor.get(name)!;
      const type = properties[key]?.type;
      args[key] = providerId==='brave-search-api'&&type==='array' ? key==='goggles'?url.searchParams.getAll(key):value.split(',') : type === 'number' || type === 'integer' ? Number(value) : type === 'boolean' && /^(true|false)$/.test(value) ? value === 'true' : value;
    }
    if (body) {
      let parsed: unknown; try { parsed = JSON.parse(body); } catch { continue; }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.keys(parsed).some(key => key in args)) continue;
      Object.assign(args, parsed);
    }
    if (providerId === 'customjs-api' && tool.remoteName === 'call-stored-function') {
      if (!/^[A-Za-z0-9]{1,80}$/.test(String(args.scriptId)) || Object.keys(args).some(key => key !== 'scriptId' && (!/^[A-Za-z][A-Za-z0-9]{0,79}$/.test(key) || /^(code|authorization|api[-_]?key|access[-_]?token|refresh[-_]?token|password|secret|cookie)$/i.test(key)))) continue;
    }
    if(providerId==='brave-search-api'){
      if(!validBraveArguments(args))continue;
      try{for(const goggle of Array.isArray(args.goggles)?args.goggles:[])if(/^https?:/i.test(String(goggle)))publicSourceUrl(String(goggle));}catch{continue;}
    }
    if(providerId==='keenable-api'&&tool.remoteName==='fetch'){try{publicSourceUrl(String(args.url));}catch{continue;}}
    if(providerId==='arxiv-api'&&args.id_list!==undefined&&!/^[A-Za-z0-9.,/\-]+$/.test(String(args.id_list)))continue;
    if (compileInputContract(tool.inputSchema)(args)) return true;
  }
  return false;
}

export function boundedBrowserTask(body: string): string {
  const task = JSON.parse(body);
  return JSON.stringify({ ...task, continuePlanning: false, tools: { mode: 'none' }, reuseArtifacts: { mode: 'off' }, settings: { cookieSync: { enabled: false } }, response: { verbosity: 'final', inlineOutputMaxBytes: 200000 }, options: { ui: { enableVnc: false, emitEvents: false }, limits: { creditCeiling: { credits: 5, onExceed: 'stop' } } } });
}
