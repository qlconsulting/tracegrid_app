import { z } from 'zod';
import { verifiedRunnerRequest } from '../lib/tracegrid/conductor/runner-auth';
const command = z.object({ action:z.literal('step'), runId:z.string().regex(/^conductor_[a-f0-9-]{36}$/), commandId:z.string().uuid() }).strict();
type WorkerEvent={httpMethod:string;headers:Record<string,string|undefined>;body:string|null;isBase64Encoded?:boolean};
// The legacy Node handler keeps Netlify's background mode while accepting only signed machine requests.
export async function handler(event:WorkerEvent) {
  if(event.httpMethod!=='POST')return {statusCode:405};
  if(!event.body||event.body.length>4096)return {statusCode:400};
  const body=event.isBase64Encoded?Buffer.from(event.body,'base64').toString('utf8'):event.body;
  const headers=new Headers(Object.entries(event.headers).filter((entry):entry is [string,string]=>typeof entry[1]==='string'));
  if(Buffer.byteLength(body)>2048||!verifiedRunnerRequest(body,headers,process.env.TEABLE_APP_TOKEN))return {statusCode:401};
  let job;try{job=command.parse(JSON.parse(body));}catch{return {statusCode:400};}
  const {continueMission}=await import('../lib/tracegrid/conductor/runner-runtime');
  await continueMission(job.runId,job.commandId);
  return {statusCode:204};
}
