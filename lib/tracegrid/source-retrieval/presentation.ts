import { digest } from '../runtime/validation';
import { PROTOCOL } from '../conductor/protocol';
import { publicRetrievalNotice } from '../intake/public-status';
import { retrievedSourceSchema, type BrowserSourceResponse } from './contracts';

export function retrievalParticipants(response: BrowserSourceResponse) {
  return response.attempts.filter(item => item.agentId && item.invocationId && item.startedAt).map(({status,agentId,invocationId,startedAt,finishedAt}) => ({status,agentId,invocationId,startedAt,...(finishedAt ? {finishedAt} : {})}));
}
/** An opaque reference to an existing saved retrieval, never a new authorization. */
export function publicBrowserProvenance(response: BrowserSourceResponse) {
  return { requestId: response.requestId, attempts: [], receipt: digest({requestId:response.requestId,source:response.source,attempts:response.attempts}), participants: retrievalParticipants(response) };
}
export function customerSources<T>(value:T):T {
  function visit(item:any):any {
    if(Array.isArray(item))return item.map(visit);
    if(!item||typeof item!=='object')return item;
    const result=Object.fromEntries(Object.entries(item).map(([key,child])=>[key,visit(child)]));
    if(item.browserRetrieval?.attempts?.length){
      const source=retrievedSourceSchema.strip().safeParse(item);
      result.browserRetrieval=publicBrowserProvenance({protocol:PROTOCOL,requestId:item.browserRetrieval.requestId,status:'retrieved',attempts:item.browserRetrieval.attempts,blockers:[],...(source.success?{source:source.data}:{})});
    }
    return result;
  }
  return visit(value);
}

export function publicSourceRecovery(response: BrowserSourceResponse) {
  return { requestId:response.requestId,status:response.status,native:response.native,direct:response.direct ? {status:response.direct.status} : undefined, attempts:retrievalParticipants(response), notice:publicRetrievalNotice(response),blockers:response.blockers.length ? [publicRetrievalNotice(response)] : [] };
}
