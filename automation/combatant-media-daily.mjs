// TraceGrid Combatant Media: deterministic daily review, no monitor writes.
// Deploy as a Teable scheduled script. Grant RIVAL_ADDS_API_KEY to the workflow.
const rivalKey = process.env.RIVAL_ADDS_API_KEY;
if (!rivalKey) throw new Error('Grant the existing RIVAL_ADDS_API_KEY credential to this automation before activation. No rows or providers were changed.');
const table = 'tblcrgK1sk5tjJEqxLN';
const fields = { key:'fldjBVBWrBafhd2J8VN', domain:'fld3EtcY40oPS0TSIgc', homepage:'fldZBLfFestNw3lnRxb', monitor:'fldFgBn8UjkYEwfs2VM', checked:'fldBaCBg67O3yrrNXmJ', ads:'fldida98DyHfXkc8uBf' };
// The automation runtime exposes fetch, not Node sockets. Restrict homepage checks to the approved static outlet list.
const approvedHomepages = new Set(["https://apnews.com/","https://reuters.com/","https://nytimes.com/","https://washingtonpost.com/","https://wsj.com/","https://cnn.com/","https://eluniversal.com.mx/","https://reforma.com/","https://milenio.com/","https://jornada.com.mx/","https://cbc.ca/","https://theglobeandmail.com/","https://ctvnews.ca/","https://thenassauguardian.com/","https://tribune242.com/","https://sermitsiaq.ag/","https://elnacional.com/","https://efectococuyo.com/","https://talcualdigital.com/","https://armando.info/","https://elpitazo.net/","https://lenouvelliste.com/","https://haitilibre.com/","https://alterpresse.org/","https://eltiempo.com/","https://elespectador.com/","https://semana.com/","https://prensa.com/","https://laestrella.com.pa/","https://kyivpost.com/","https://ukrinform.net/","https://pravda.com.ua/","https://kyivindependent.com/","https://suspilne.media/","https://tvn24.pl/","https://onet.pl/","https://wyborcza.pl/","https://pap.pl/","https://rp.pl/","https://dw.com/","https://spiegel.de/","https://bbc.com/","https://hiiraan.com/","https://garoweonline.com/","https://radioergo.org/","https://premiumtimesng.com/","https://punchng.com/","https://libyaobserver.ly/","https://sudantribune.com/","https://nation.africa/","https://jpost.com/","https://i24news.tv/","https://israelhayom.com/","https://israelnationalnews.com/","https://haaretz.com/","https://timesofisrael.com/","https://ynetnews.com/","https://saba.ye/","https://almasdaronline.com/","https://rudaw.net/","https://sana.sy/","https://english.news.cn/","https://globaltimes.cn/","https://cgtn.com/","https://chinadaily.com.cn/","https://people.cn/","https://scmp.com/","https://focustaiwan.tw/","https://taipeitimes.com/","https://taiwannews.com.tw/","https://ltn.com.tw/","https://rappler.com/","https://abs-cbn.com/","https://gmanetwork.com/","https://inquirer.net/","https://philstar.com/","https://www3.nhk.or.jp/"]);
const day = value => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
const today = day(Date.now());
async function json(url, init = {}) {
  const response = await fetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok){await response.body?.cancel();throw new Error(`Upstream HTTP ${response.status}; no automatic retry.`);}
  const reader=response.body.getReader();let bytes=0;const chunks=[];
  try { for(;;){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>2*1024*1024){await reader.cancel();throw new Error('Response exceeds the read limit.');}chunks.push(part.value);} } finally {reader.releaseLock();}
  const bytesArray=new Uint8Array(bytes);let offset=0;for(const chunk of chunks){bytesArray.set(chunk,offset);offset+=chunk.length;}return JSON.parse(new TextDecoder().decode(bytesArray));
}
const workspaceResponse=await json('https://www.rivalads.io/api/v1/workspace',{headers:{Authorization:`Bearer ${rivalKey}`,Accept:'application/json'}});
if(workspaceResponse.data?.id!=='3921e7b8-dd56-4886-a01e-79ab7ffc770f')throw new Error('The automation credential does not belong to the approved Rival Ads workspace. No outlet checks or row changes were dispatched.');
const teableHeaders={Authorization:`Bearer ${process.env.AUTOMATION_TOKEN}`,'Content-Type':'application/json'};
const origin=process.env.PUBLIC_ORIGIN;
const result=await json(`${origin}/api/table/${table}/record?fieldKeyType=id&take=1000`,{headers:teableHeaders});
const rows=result.records;
if(!Array.isArray(rows)||rows.length!==77||new Set(rows.map(row=>row.fields[fields.monitor]).filter(Boolean)).size!==77)throw new Error('Daily review requires exactly 77 unique saved monitor assignments. No checks were dispatched.');
const already=rows.filter(row=>{const value=String(row.fields[fields.checked]||'').split(' ')[0];return Number.isFinite(Date.parse(value))&&day(value)===today;}).length;
const conductorFor=list=>[...new Set(list.map(row=>{const parts=String(row.fields[fields.key]||'').split(':');return parts.length<3?'':parts.slice(1,-1).join(':');}).filter(Boolean))].map(country=>({country,table:'combatant-media',agents:['a2','a3','a4','a5','a7','a8','a9','a10','a6','a11','a12'],mission:`Automation table: combatant-media\nUpdate ${country} from public sources. The Mission Conductor tailors each assigned agent as a ${country} country expert and a strategic intelligence agent through Axiom Forge, inside that agent's standing contract. Do not create, edit, or delete monitors and do not call the advertising account.`}));
if(already>=8){output.set('review',{status:'already-reviewed',date:today,rows:already,conductor:conductorFor(rows.filter(row=>{const value=String(row.fields[fields.checked]||'').split(' ')[0];return Number.isFinite(Date.parse(value))&&day(value)===today;}))});}else{
  const batch=[...rows].sort((a,b)=>String(a.fields[fields.checked]||'').localeCompare(String(b.fields[fields.checked]||''))).slice(0,8-already);
  async function homepage(value,domain){
    const url=new URL(value);
    if(url.hostname!==domain||!approvedHomepages.has(url.href))throw new Error('Homepage is not on the approved priority list.');
    // Never follow a redirect from the approved origin into an arbitrary destination.
    const response=await fetch(url.href,{method:'GET',redirect:'manual',signal:AbortSignal.timeout(8000),headers:{Accept:'text/html,text/plain','User-Agent':'TraceGrid/1.0 (public media check)'}});
    await response.body?.cancel();
    return {status:response.status,reachable:response.ok&&/text\/html|text\/plain|application\/xhtml/.test(response.headers.get('content-type')||'')};
  }
  const checkedAt=new Date().toISOString(),updates=[],summary=[];
  await Promise.all(batch.map(async row=>{
    let page;try{page=await homepage(String(row.fields[fields.homepage]),String(row.fields[fields.domain]));}catch{page={status:null,reachable:false};}
    let note;
    try{
      const response=await json(`https://www.rivalads.io/api/v1/monitors/${encodeURIComponent(row.fields[fields.monitor])}/ads?period=day`,{headers:{Authorization:`Bearer ${rivalKey}`,Accept:'application/json'}}),data=response.data;
      if(data?.period!=='day'||!Array.isArray(data.started)||!Array.isArray(data.stopped)||!Array.isArray(data.continued)||typeof data.sourcePartial!=='boolean')throw new Error('Ad movement response contract mismatch');
      note=JSON.stringify({checkedAt,period:'day',periodStart:data.periodStart,periodEnd:data.periodEnd,sourcePartial:data.sourcePartial,started:data.started.length,stopped:data.stopped.length,continued:data.continued.length,totals:data.totals,limitation:'Provider-reported advertising movement; not verified claims, attribution or mission evidence.'});
      // A provider response must never echo the bound credential into table data.
      if(note.includes(rivalKey))throw new Error('Credential echo withheld');
    }catch{note=JSON.stringify({checkedAt,status:'unavailable',limitation:'Daily ad movement could not be read; no absence-of-ads conclusion.'});}
    updates.push({id:row.id,fields:{[fields.checked]:`${checkedAt} ${page.reachable?'reachable':'unreachable'} ${page.status??'no-status'}`,[fields.ads]:note}});
    summary.push({sourceKey:row.fields[fields.key],homepage:page.reachable?'reachable':'unreachable',status:page.status,ads:JSON.parse(note).status||'read'});
  }));
  if(updates.length)await json(`${origin}/api/table/${table}/record`,{method:'PATCH',headers:teableHeaders,body:JSON.stringify({fieldKeyType:'id',typecast:true,records:updates})});
  output.set('review',{date:today,checked:updates.length,summary,monitorChanges:0,conductor:conductorFor(batch)});
}
