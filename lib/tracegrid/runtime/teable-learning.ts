import 'server-only';
import tables from './learning-tables.json';
import {appendLearningEntry,readLearningPage} from './learning-io';
import {readAllLearningPages,type LearningRepository} from './learning';
export const teableLearning:LearningRepository={agentIds:Object.keys(tables),read:(agentId,outcome)=>readAllLearningPages(cursor=>readLearningPage(agentId,outcome,cursor)),append:appendLearningEntry};
