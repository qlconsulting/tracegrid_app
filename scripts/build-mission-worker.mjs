import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {build}=require(require.resolve('esbuild',{paths:[require.resolve('tsx')]}));
const manifest=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
// Reuse the app's server modules. The server-only marker is resolved at build time, never replaced in app code.
// Emit ESM (.mjs) with default export so Netlify uses the modern Functions runtime
// (no AWS Lambda 4KB environment-variable cap). Do not emit .cjs Lambda-compat handlers.
const workers=[
  ['workers/mission-step.ts','netlify/functions/mission-step-background.mjs'],
  ['workers/intake-step.ts','netlify/functions/intake-step-background.mjs'],
  ['workers/netlify-scheduler.ts','netlify/functions/mission-scheduler.mjs'],
];
for(const [entry,outfile] of workers)await build({entryPoints:[entry],outfile,bundle:true,minify:true,platform:'node',target:'node22',format:'esm',conditions:['react-server'],external:Object.keys(manifest.dependencies).filter(name=>!['server-only','next','ajv','ajv-formats'].includes(name)),plugins:[{name:'worker-data-location',setup(b){b.onLoad({filter:/lib\/tracegrid\/vader\/score\.ts$/},async args=>({contents:(await readFile(args.path,'utf8')).replace('dirname(fileURLToPath(import.meta.url))',"join(process.cwd(), 'lib/tracegrid/vader')"),loader:'ts'}));}},{name:'server-marker',setup(b){b.onResolve({filter:/^server-only$/},()=>({path:'server-only',namespace:'server-marker'}));b.onLoad({filter:/.*/,namespace:'server-marker'},()=>({contents:'',loader:'js'}));}}]});
