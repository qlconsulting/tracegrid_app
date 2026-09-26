"use server";
import { createRuntimeRecord, queryRuntimeRows } from './native-data';
import { RuntimeFailure } from './contracts';
import { machineCaller } from '../conductor/scope';
import { createJournalRecords } from './journal-records';
const records=createJournalRecords({query:queryRuntimeRows,create:createRuntimeRecord});
async function authorize(){if(machineCaller())return;const {verifiedIdentity}=await import('./identity');if(!await verifiedIdentity())throw new RuntimeFailure('authentication_required','Sign in with the authorized administrator account.',401);}
export async function readHeadRow(){await authorize();return records.head();}
export async function appendCommitRow(version:number,operation:string,state:string,entityKey:string){await authorize();return records.append(version,operation,state,entityKey);}
export async function readCompletionRows(invocationId?:string){await authorize();return records.completions(invocationId);}
