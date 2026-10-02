import {useMemo,useState} from 'react';
import Link from 'next/link';
import {Calendar,ArrowUpRight} from 'lucide-react';
import Panel from './Panel';
export default function LiveFeed({events=[],connection='idle'}){
 const [date,setDate]=useState('');
 const view=useMemo(()=>{const matching=date?events.filter(item=>item.date===date):events;return {displayed:matching.slice(0,50),matchingCount:matching.length};},[date,events]);
 const {displayed,matchingCount}=view;
 return <Panel title="Live Task & Evidence Feed" eyebrow="CURRENT MISSION ACTIVITY" className="feed-panel" action={<span className="pulse-label"><i/>{connection==='connected'?'LIVE UPDATES':connection==='connecting'?'LOADING':'IDLE'}</span>}>
 <label className="date-filter"><Calendar size={12}/><span>Activity date (UTC)</span><input aria-label="Activity date" type="date" value={date} onChange={event=>setDate(event.target.value)}/></label>
 {date&&<button type="button" onClick={()=>setDate('')} className="mx-3 mb-2 text-left text-xs text-violet-300 underline">Clear activity date</button>}
 <div className="feed-list">{!displayed.length?<div className="empty-state">{connection==='connecting'?'Reading saved activity...':date?'No activity on this date':'No recorded mission activity'}</div>:<table className="feed-table"><colgroup><col className="feed-col-task"/><col className="feed-col-time"/><col className="feed-col-result"/><col className="feed-col-action"/></colgroup><thead className="feed-head"><tr><th>Task / Signal</th><th>Timestamp</th><th>Result</th><th>Action</th></tr></thead><tbody>{displayed.map(item=><tr className="feed-item" key={item.id}><td className="feed-id"><i/><b>{item.label}</b></td><td className="feed-time"><b>{item.time}</b><span>{item.date}</span></td><td><span className="status">{item.status}</span></td><td><Link href={item.href} className="report-link">{item.action}<ArrowUpRight size={12}/></Link></td></tr>)}</tbody></table>}</div>
 <div className="feed-footer"><span>{displayed.length?`Showing ${displayed.length} of ${matchingCount} matching events`:'Waiting for mission activity'}</span><Link href="/feed">View activity</Link></div></Panel>;
}
