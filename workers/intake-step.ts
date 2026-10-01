import { INTAKE_JOB_LIMIT, intakeJobSchema, verifiedIntakeRequest } from '../lib/tracegrid/intake/runner';
type WorkerEvent={httpMethod:string;headers:Record<string,string|undefined>;body:string|null;isBase64Encoded?:boolean};
// Netlify runs this legacy handler in background mode for up to 15 minutes. Only signed machine requests are accepted.
export async function handler(event:WorkerEvent) {
  if(event.httpMethod!=='POST')return {statusCode:405};
  if(!event.body)return {statusCode:400};
  const body=event.isBase64Encoded?Buffer.from(event.body,'base64').toString('utf8'):event.body;
  if(Buffer.byteLength(body)>INTAKE_JOB_LIMIT)return {statusCode:413};
  const headers=new Headers(Object.entries(event.headers).filter((entry):entry is [string,string]=>typeof entry[1]==='string'));
  if(!verifiedIntakeRequest(body,headers,process.env.TEABLE_APP_TOKEN))return {statusCode:401};
  let job;try{job=intakeJobSchema.parse(JSON.parse(body));}catch{return {statusCode:400};}
  const {continueIntake}=await import('../lib/tracegrid/intake/runner-runtime');
  await continueIntake(job);
  return {statusCode:204};
}
