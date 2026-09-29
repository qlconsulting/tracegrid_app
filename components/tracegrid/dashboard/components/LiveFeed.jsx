import {useState} from 'react';
import Link from 'next/link';
import {Calendar,ArrowUpRight} from 'lucide-react';
import Panel from './Panel';
export default function LiveFeed({events=[],connection='idle'}){
 const [date,setDate]=useState(''),matching=date?events.filter(item=>item.date===date):events,displayed=matching.slice(0,50);
 return <Panel title="Live Task & Evidence Feed" eyebrow="CURRENT MISSION ACTIVITY" className="feed-panel" action={<span className="pulse-label"><i/>{connection==='connected'?'LIVE UPDATES':connection==='connecting'?'LOADING':'IDLE'}</span>}>
 <label className="date-filter"><Calendar size={12}/><span>Activity date (UTC)</span><input aria-label="Activity date" type="date" value={date} onChange={event=>setDate(event.target.value)}/></label>
 {date&&<button type="button" onClick={()=>setDate('')} className="mx-3 mb-2 text-left text-xs text-violet-300 underline">Clear activity date</button>}
 <div className="feed-head"><span>Task / Signal</span><span>Timestamp</span><span>Result</span><span>Action</span></div>
 <div className="feed-list">{!displayed.length?<div className="empty-state">{connection==='connecting'?'Reading saved activity...':date?'No activity on this date':'No recorded mission activity'}</div>:displayed.map(item=><article className="feed-item" key={item.id}><div className="feed-id"><i/><b>{item.label}</b></div><div className="feed-time"><b>{item.time}</b><span>{item.date}</span></div><span className="status">{item.status}</span><Link href={item.href} className="report-link">{item.action}<ArrowUpRight size={12}/></Link></article>)}</div>
 <div className="feed-footer"><span>{displayed.length?`Showing ${displayed.length} of ${matching.length} matching events`:'Waiting for mission activity'}</span><Link href="/feed">View activity</Link></div></Panel>;
}
