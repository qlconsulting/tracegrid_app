import 'server-only';
import tables from './learning-tables.json';
import {appendLearningEntry,readLearningPage} from './learning-io';
import {readAllLearningPages,type LearningRepository} from './learning';
export const teableLearning:LearningRepository={agentIds:Object.keys(tables),deferredPublication:true,read:(agentId,outcome,signal)=>readAllLearningPages(cursor=>readLearningPage(agentId,outcome,cursor),signal),append:appendLearningEntry};
