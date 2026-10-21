import {memo,useCallback,useMemo,useState} from 'react';
import {ChevronDown,TriangleAlert} from 'lucide-react';
import Panel from './Panel';
const descriptions={
 gaps:'Gaps recorded by the Planning Agent or current result, not inferred geographic gaps.',
 failures:'Failed, blocked or indeterminate collection attempts in this mission. Cancelled tasks are not counted as failures.',
 validation:'Collected evidence without a recorded validation review.',
 locations:'Evidence without numeric latitude/longitude and a source URL stays in the feed but cannot be plotted. Requested places do not create signals.',
 confidence:'No measured numeric confidence is recorded in the evidence contract. A requested target is not a measured score.'
};
const AlertRule=memo(function AlertRule({id,name,value,description,open,onToggle}){
 return <div className="alert-rule"><div className="alert-rule-row"><TriangleAlert size={12}/><button type="button" className="alert-rule-summary" aria-expanded={open} onClick={()=>onToggle(id)}><strong>{name}</strong><span>{value}</span></button><ChevronDown size={12}/></div>{open&&<p>{description}</p>}</div>;
});
export default function TelemetryAlertRules({connection='idle',alerts}){
 const [expanded,setExpanded]=useState(null),active=connection==='connected';
 const onToggle=useCallback(id=>setExpanded(current=>current===id?null:id),[]);
 const rules=useMemo(()=>[
  {id:'gaps',name:'Reported coverage gaps',value:active?alerts.gaps:0,description:descriptions.gaps},
  {id:'failures',name:'Execution exceptions',value:active?alerts.failures:0,description:descriptions.failures},
  {id:'validation',name:'Awaiting validation',value:active?alerts.pendingValidation:0,description:descriptions.validation},
  {id:'locations',name:'Evidence without coordinates',value:active?alerts.unmappedEvidence:0,description:descriptions.locations},
  {id:'confidence',name:'Confidence threshold',value:'—',description:descriptions.confidence}
 ],[active,alerts.gaps,alerts.failures,alerts.pendingValidation,alerts.unmappedEvidence]);
 return <Panel title="Telemetry Alerts" eyebrow="RECORDED MISSION SIGNALS" className="alert-rules-panel"><div className="alert-rules-status"><span>{active?'CURRENT MISSION':'AWAITING MISSION'}</span><b>READ ONLY</b></div><div className="alert-rule-list">{rules.map(rule=><AlertRule key={rule.id} {...rule} open={expanded===rule.id} onToggle={onToggle}/>)}</div><div className="alert-rules-footer"><span>Updates from saved results</span><b>No automatic actions</b></div></Panel>;
}
