import type { Mission } from '../intelligence-types';
/** A new intake expresses no scope, output or target until human input or grounded suggestions supply it. */
export function emptyIntake():Mission{return {name:'',description:'',priority:null,startDate:'',endDate:'',focus:[],confidence:null,keywords:[],searchTargets:[],features:{},sourceScope:{mode:'selected',sources:[],explicit:false}};}
