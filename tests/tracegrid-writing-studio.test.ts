import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { resolve } from 'node:path';
import { createStudioJournal, studioOwnerKey, StudioStorageConflict } from '@/lib/tracegrid/writing-studio/journal';
import { NCB_JOURNAL_UNAVAILABLE } from '@/lib/tracegrid/runtime/nocodebackend-journal';
import type { NocodebackendClient, NocodebackendRow } from '@/lib/tracegrid/runtime/nocodebackend';
import { documentExportHtml } from '@/vendor/writing-studio/lib/document-export';
import { documentAppearance } from '@/vendor/writing-studio/lib/document-appearance';
import { documentConversationReference, parseDocumentDraftResponse, storedEditableDocument } from '@/vendor/writing-studio/lib/assistant-document-draft';
import { documentPictures, picturesAreLocked, preservePictureReferences } from '@/vendor/writing-studio/lib/document-pictures';
import { comparableReportMetrics, parseGovernedReport } from '@/vendor/writing-studio/lib/writing-report';
import * as teableModel from '@/lib/tracegrid/runtime/teable-model';
import { transplant } from '../scripts/import-writing-studio.mjs';
import { readArchivedInput } from '../scripts/restore-research-data.mjs';

const reference = mkdtempSync(resolve(tmpdir(), 'tracegrid-studio-source-'));
execFileSync('tar', ['-xzf', '-', '-C', reference], { input: readArchivedInput('vendor/writing-studio-original.tar.gz') });
after(() => rmSync(reference, { recursive: true, force: true }));
const paths = new Set(['components','lib'].flatMap(dir => readdirSync(resolve(reference,dir)).map(name => `${dir}/${name}`)));
const source = (path: string) => readFileSync(resolve(reference,path),'utf8');
function store() {
  const data: NocodebackendRow[] = [], writes: Record<string,unknown>[] = [], reads: Record<string,string>[] = [];
  let missing = false, failIndex: number | undefined, loseResponse = false, wrongOwner = false;
  const client = {
    instance: '777726_tracegrid_1',
    async readRows(table: string, filters: Record<string,string>, options: { limit?: number; page?: number; sort?: string; order?: string }) {
      assert.equal(table,'runtime_journal'); reads.push(filters);
      if (missing) return { ok:false, status:404, error:"Table doesn't exist" };
      let rows = data.filter(row => Object.entries(filters).every(([key,value]) => String(row[key]) === value));
      if (wrongOwner && rows.length) rows = [{...rows[0],entity_key:'another-owner'}];
      if (options.sort) rows.sort((a,b) => (Number(a[options.sort!])-Number(b[options.sort!])) * (options.order === 'desc' ? -1 : 1));
      const start = ((options.page || 1)-1)*(options.limit || 100);
      return {ok:true, rows:rows.slice(start,start+(options.limit || 100))};
    },
    async insert(table: string, row: Record<string,unknown>) {
      assert.equal(table,'runtime_journal'); writes.push(row);
      assert(String(row.state_part).length <= 240);
      if (Number(row.part_index) === failIndex) return {ok:false,reason:'rejected'};
      if (data.some(item => item.record_key === row.record_key)) return {ok:false,reason:'conflict',constraint:'record_key'};
      data.push({...row,id:data.length+1});
      return loseResponse ? {ok:false,reason:'unavailable'} : {ok:true};
    },
  } as unknown as NocodebackendClient;
  return { client, data, writes, reads, missing:()=>{missing=true;}, fail:(index:number)=>{failIndex=index;}, lost:()=>{loseResponse=true;}, wrong:()=>{wrongOwner=true;} };
}

test('all copied editor components preserve source markup and behavior after branding/import mapping', () => {
  for (const name of readdirSync(`${reference}/components`)) {
    const path = `components/${name}`;
    assert.equal(readFileSync(`vendor/writing-studio/${path}`,'utf8'),transplant(source(path),path,paths),path);
  }
});

test('document parsing, appearance, picture and revision contracts preserve the supplied implementation', () => {
  for (const name of ['writing-report.ts','document-export.ts','document-appearance.ts','document-pictures.ts','document-picture-clipboard.ts','assistant-document-draft.ts','writing-studio-prompt.ts','conversation-context.ts','chat-deletion.ts']) {
    const path = `lib/${name}`;
    assert.equal(readFileSync(`vendor/writing-studio/${path}`,'utf8'),transplant(source(path),path,paths),path);
  }
});

test('report journal writes chunks before a verified visible head and keeps each owner isolated', async () => {
  const db=store(), owner=studioOwnerKey('one'), journal=createStudioJournal(db.client,owner), value={body:randomBytes(5000).toString('hex')};
  const saved=await journal.write('reports','document-one',value,0);
  assert.equal(saved.revision,1);
  assert.deepEqual((await journal.read('reports','document-one'))?.value,value);
  assert(db.writes.length>2);
  assert.equal(db.writes.at(-1)?.part_index,0);
  assert(db.writes.every(row=>row.entity_key===owner && row.record_kind!=='runtime'));
  assert.equal(await createStudioJournal(db.client,studioOwnerKey('two')).read('reports','document-one'),null);
  db.wrong();
  await assert.rejects(journal.read('reports','document-one'),/incomplete/);
});

test('an interrupted journal write never publishes a head or retries a rejected part', async () => {
  const db=store();db.fail(1);
  const journal=createStudioJournal(db.client,studioOwnerKey('one'));
  await assert.rejects(journal.write('assets','file',{bytes:randomBytes(5000).toString('base64')},0),new RegExp(NCB_JOURNAL_UNAVAILABLE.replace(/[.]/g,'\\.')));
  assert.equal(db.writes.filter(row=>row.part_index===1).length,1);
  assert(!db.data.some(row=>row.part_index===0));
  assert.equal(await journal.read('assets','file'),null);
});

test('lost successful storage responses are recovered with reads, without resubmitting writes', async () => {
  const db=store();db.lost();const journal=createStudioJournal(db.client,studioOwnerKey('one'));
  await journal.write('reports','copy',{content:randomBytes(1000).toString('hex')},0);
  assert.equal(new Set(db.writes.map(row=>row.record_key)).size,db.writes.length);
});

test('concurrent revisions publish exactly one complete document and preserve future edits', async () => {
  const db=store(), journal=createStudioJournal(db.client,studioOwnerKey('one'));
  const values=[{body:randomBytes(5000).toString('hex')},{body:randomBytes(5000).toString('hex')}];
  const results=await Promise.allSettled(values.map(value=>journal.write('reports','same',value,0)));
  assert.equal(results.filter(result=>result.status==='fulfilled').length,1);
  assert(results.some(result=>result.status==='rejected'&&result.reason instanceof StudioStorageConflict));
  const kept=await journal.read<{body:string}>('reports','same');
  assert(values.some(value=>value.body===kept?.value.body));
  assert.equal((await journal.write('reports','same',{body:'Later deliberate edit'},1)).revision,2);
});

test('large multipart snapshots read every page and reject missing or duplicate pieces', async () => {
  const db=store(),journal=createStudioJournal(db.client,studioOwnerKey('one'));
  const value={body:randomBytes(100000).toString('base64')};
  await journal.write('assets','large-file',value,0);
  assert(db.data.length>500);
  assert.deepEqual((await journal.read('assets','large-file'))?.value,value);
  db.data.splice(db.data.findIndex(row=>row.part_index===2),1);
  await assert.rejects(journal.read('assets','large-file'),/incomplete/);
});

test('missing journal fails closed with the required no-data-loss message', async () => {
  const db=store();db.missing();
  const journal=createStudioJournal(db.client,studioOwnerKey('one'));
  await assert.rejects(journal.list('reports'),{message:NCB_JOURNAL_UNAVAILABLE});
  await assert.rejects(journal.write('reports','key',{body:'safe'},0),{message:NCB_JOURNAL_UNAVAILABLE});
  assert.equal(db.writes.length,0);
});

test('exports retain Letter layout, exact typography, embedded branding and restrictive content policy', () => {
  const html=documentExportHtml({title:'Information Environment',eyebrow:'TraceGrid | Intelligence Information Report',content:'# Key judgments\n\nEvidence remains dated.\n\n## Evidence\n\n| Source | Count |\n| --- | --- |\n| Reports | 12 |\n\n<script>alert(1)</script>',sources:['https://archive.dni.gov/files/ODNI/documents/assessments/ATA-2026-Unclassified-Report.pdf','http://127.0.0.1/private']});
  for (const token of ['size:Letter','27pt','18pt','13.5pt','9.2pt','7.5pt','Arial,Helvetica','data:image/png;base64,','Content-Security-Policy','TraceGrid','Evidence remains dated.']) assert(html.includes(token),token);
  assert(!html.includes('<script>alert(1)</script>'));
  assert(!html.includes('href="http://127.0.0.1'));
  assert(!html.includes('The Leverage Lab'));
});

test('disabled visual formats retain information and only comparable measurements become charts', () => {
  const html=documentExportHtml({title:'Assessment',content:'## Evidence\n\n| Source | Count |\n| --- | --- |\n| Reports | 12 |\n\n- An explicit qualification.',appearance:{...documentAppearance(),includeBullets:false,includeTables:false,includeGraphs:false}});
  assert(html.includes('Reports'));assert(html.includes('12'));assert(html.includes('explicit qualification'));
  assert(!html.includes('<table>'));
  assert.equal(comparableReportMetrics([{label:'Reports',value:'12',numericValue:12,unit:'count',detail:''},{label:'Percentage',value:'8%',numericValue:8,unit:'%',detail:''}]).length,0);
  assert(parseGovernedReport({title:'Test',content:'# Key judgments\n\nEvidence is bounded.'}).length>0);
});

test('initial picture choice and existing pasted references survive revisions without sending pixels to the assistant', () => {
  const raster='data:image/png;base64,'+readFileSync('public/tracegrid-document-logo.png').toString('base64');
  const pictures=documentPictures([{id:'analyst-image',caption:'An analyst supplied image',origin:'manual',dataUrl:raster}]);
  assert.equal(pictures.length,1);
  assert.equal(picturesAreLocked({content:'Typed seed text',picturesLocked:false}),false);
  assert.equal(picturesAreLocked({content:'',picturesLocked:true}),true);
  assert.equal(documentPictures([{...pictures[0],dataUrl:'data:image/svg+xml;base64,PHN2Zz4='}]).length,0);
  const content='## Evidence\n\n![An analyst supplied image](document-picture:analyst-image)';
  assert(preservePictureReferences({content,pictures},'## Evidence\n\nRevised text.').includes('document-picture:analyst-image'));
  const reference=documentConversationReference({id:'test',origin:'assistant',updatedAt:new Date().toISOString(),report:{title:'Test',content,pictures,appearance:{...documentAppearance(),logoDataUrl:raster}}});
  assert(!reference.includes('data:image'));
  assert(reference.includes('analyst-image'));
});

test('invalid or partial drafts never pass as complete revisions', () => {
  assert.throws(()=>parseDocumentDraftResponse('{"mode":"document","title":"Draft","content":'));
  assert.throws(()=>parseDocumentDraftResponse(JSON.stringify({mode:'document',title:'Draft',content:''})));
  const reply=parseDocumentDraftResponse(JSON.stringify({mode:'reply',message:'A normal answer.'}));
  assert.equal(reply.message,'A normal answer.');assert(!reply.content);
  assert.equal(storedEditableDocument({id:'bad',report:{content:'unsafe'}}),undefined);
});

test('managed model selection always uses app credits, including callers without an explicit selection', () => {
  const moduleExports: Record<string,unknown> = {};
  const code = ts.transpileModule(readFileSync('vendor/writing-studio/lib/managed-ai.ts','utf8')+'\nexports.selectForTest = selectModels;', { compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022} }).outputText;
  runInNewContext(code, { exports:moduleExports, require:(name:string)=>name==='@/lib/tracegrid/runtime/teable-model'?teableModel:({}), console });
  const select=moduleExports.selectForTest as (catalog:unknown,selection?:unknown)=>string[];
  const catalog={defaults:{lg:'private-key-model',md:'credit-model'},models:[{model:'private-key-model',isInstance:false},{model:'credit-model',isInstance:true}]};
  assert.equal(select(catalog).join(','),'credit-model');
  assert.equal(select(catalog,{creditsOnly:true,tier:'lg',task:'reasoning'}).join(','),'credit-model');
  assert.throws(()=>select({...catalog,models:[catalog.models[0]]}),/unavailable/);
  const gpt=(name:string,isInstance=true)=>({model:`aiGateway@openai/${name}@teable`,isInstance});
  const gptCatalog={defaults:{sm:gpt('gpt-6-luna').model,md:gpt('gpt-5.6-terra').model,lg:gpt('gpt-6.1-sol').model},models:[gpt('gpt-5.6-terra'),gpt('gpt-6-astra'),gpt('gpt-7-sol',false),gpt('gpt-6-luna'),gpt('gpt-6.1-sol')]};
  assert.equal(select(gptCatalog,{creditsOnly:true,tier:'sm',task:'conversation'}).join(','),`${gpt('gpt-6.1-sol').model},${gpt('gpt-6-luna').model}`);
});

test('studio transport cannot send when call recording fails and redirects cannot bypass recording', async () => {
  const moduleExports: Record<string,unknown> = {}, events:string[]=[];
  let recordingAvailable=false;
  const code=ts.transpileModule(readFileSync('lib/tracegrid/writing-studio/transport.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  runInNewContext(code, {exports:moduleExports,URL,Request,require:(name:string)=>name==='server-only'?{}:{withApiCoordination:async(_provider:string,_operation:string,send:()=>Promise<Response>)=>{events.push('record');if(!recordingAvailable)throw Error('No recorded call');return send();}},fetch:async(_input:unknown,init:RequestInit)=>{events.push('dispatch');assert.equal(init.redirect,'manual');return new Response('ok');}});
  const send=moduleExports.studioFetch as typeof fetch;
  await assert.rejects(send('https://provider.example/v1'),/No recorded call/);
  assert.equal(events.join(','),'record');
  recordingAvailable=true;
  assert.equal(await (await send('https://provider.example/v1',{redirect:'follow'})).text(),'ok');
  assert.equal(events.join(','),'record,record,dispatch');
});

test('all imported outbound transports are recorded and no source-app storage or identity tables remain callable', () => {
  for (const name of readdirSync('vendor/writing-studio/lib').filter(name=>name.endsWith('.ts'))) {
    const text=readFileSync(`vendor/writing-studio/lib/${name}`,'utf8');
    if (/\bfetch\(/.test(text)) assert(text.includes('studioFetch as fetch'),name);
    assert(!text.includes('from "@/lib/teable"'),name);
    if (!name.endsWith('.generated.ts')) assert(!/bsepxFqD62xkJPeEU8O|appF0YAc8fxNa2uoXSx|__fk_fld/.test(text),name);
  }
  assert.match(readFileSync('lib/tracegrid/writing-studio/transport.ts','utf8'),/withApiCoordination/);
  assert(!readFileSync('lib/tracegrid/writing-studio/teable-document-images.ts','utf8').includes('fetch('));
});
