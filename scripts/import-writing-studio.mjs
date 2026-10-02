import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { resolve, relative, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { applyStudioPresentation } from './writing-studio-presentation.mjs';

// The supplied source is preserved separately. Re-run only against a verified extraction.
// Destination ports are deliberately maintained outside the vendored feature.
export const palette = {
  '#4DA3FF':'#a78bfa', '#70B8FF':'#c4b5fd', '#2E5691':'#6d28d9', '#65E6E1':'#c4b5fd',
  '#070B16':'#09090f', '#0C1222':'#12101c', '#101827':'#15121f', '#0A0C14':'#0d0b14',
  '#263449':'#332b45', '#9AA8BA':'#a5a0b3', '#123A63':'#5b21b6', '#123F68':'#6d28d9',
  '#1e4d78':'#5b21b6', '#098fa9':'#8b5cf6',
};
export const ports = ['auth','workspace-data','journal','transport','document-assets','client-profile-store','managed-mcp-connections','general-chat-context','teable-document-images'];
export function brand(text) {
  for (const [from,to] of Object.entries(palette)) text=text.replaceAll(from,to);
  return text.replaceAll('77 163 255','167 139 250').replaceAll('46 86 145','109 40 217')
    .replaceAll('The Leverage Lab','TraceGrid').replaceAll('the Leverage Lab','the TraceGrid').replaceAll('THE LEVERAGE LAB','TRACEGRID')
    .replaceAll('Executive Assistant','TraceGrid Assistant').replaceAll('executive assistant','TraceGrid assistant')
    .replaceAll('Writing Studio','Intelligence Information Report')
    .replaceAll('Executive Document','Intelligence Information Report').replaceAll('Executive Report','Intelligence Information Report')
    .replaceAll('Executive Brief format','Intelligence report format')
    .replaceAll('/ql-document-logo.png','/tracegrid-document-logo.png')
    .replaceAll('/globe.svg','/writing-studio-globe.svg')
    .replaceAll('levlab-executive-chat-threads','tracegrid-iir-chat-threads')
    .replaceAll('appF0YAc8fxNa2uoXSx','appbZgHbvZ5bQ0pmIeb')
    .replaceAll('appf0yac8fxna2uoxsx.teable.app','appbzghbvz5bq0pmieb.teable.app')
    .replaceAll('https://app.leveragelab.ai','https://tracegrid.ai');
}
export function transplant(text, path, sourcePaths) {
  text=brand(text);
  text=text.replace(/@\/(lib|components)\/([a-zA-Z0-9_./-]+)/g,(full,folder,name)=>{
    if (folder==='lib'&&ports.includes(name)) return `@/lib/tracegrid/writing-studio/${name}`;
    if (sourcePaths.has(`${folder}/${name}.ts`)||sourcePaths.has(`${folder}/${name}.tsx`)) return `@/vendor/writing-studio/${folder}/${name}`;
    return full;
  });
  const aliases={CUSTOMJS_API_KEY:'CUSTOM_JS_API_KEY',FUSE_API_KEY:'FUSE_AI_API_KEY',PAPERGUIDE_API_KEY:'PAPER_GUIDE_API_KEY',MIRO_MIRO_SECRET:'MIRO_MIRO_API_KEY',PIXELDRIVE_PRESENTATIONS_API_KEY:'PIXEL_DRIVE_API_KEY',PAPERGUIDE_SESSION_SECRET:'MCP_TOKEN_VAULT_KEY',PLUTUSDOC_SESSION_SECRET:'MCP_TOKEN_VAULT_KEY'};
  for (const [from,to] of Object.entries(aliases)) text=text.replaceAll(`process.env.${from}`,`process.env.${to}`);
  text=text.replaceAll('process.env.MCP_TOKEN_VAULT_KEY?.trim() || process.env.MCP_TOKEN_VAULT_KEY?.trim()', 'process.env.MCP_TOKEN_VAULT_KEY?.trim()');
  if (path.startsWith('lib/')&&/\bfetch\(/.test(text)) text='import { studioFetch as fetch } from "@/lib/tracegrid/writing-studio/transport";\n'+text;
  return applyStudioPresentation(text, path);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv[2]) {
  const source=resolve(process.argv[2]);
  const walk=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(item=>item.isDirectory()?walk(resolve(dir,item.name)):[resolve(dir,item.name)]);
  const files=walk(source), paths=new Set(files.map(file=>relative(source,file)));
  const manifest=[];
  for (const file of files) {
    const path=relative(source,file);
    if (!/^(components|lib|prompts|skills|types)\//.test(path)) continue;
    const raw=readFileSync(file);
    const target=`vendor/writing-studio/${path}`;
    const integrationPort=ports.includes(path.replace(/^lib\//,'').replace(/\.ts$/,''));
    if (integrationPort) continue;
    const text=/\.(tsx?|md|json|mjs)$/.test(path)?transplant(raw.toString(),path,paths):raw;
    if (existsSync(target)) throw Error(`Refusing to replace existing transplant: ${target}`);
    mkdirSync(dirname(target),{recursive:true});writeFileSync(target,text);
    manifest.push({path,sourceSha256:createHash('sha256').update(raw).digest('hex'),target,transplantedSha256:createHash('sha256').update(text).digest('hex')});
  }
  writeFileSync('vendor/writing-studio-source.json',JSON.stringify({revision:'f1f720cfb436d85be955711cffda2ed890322a16',source:'Writing-Studio-Exact-Replication.md',ports,files:manifest},null,2)+'\n');
  console.log(`Copied ${manifest.length} files with recorded branding and destination import substitutions.`);
}
