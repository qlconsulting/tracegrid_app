import {Check,SlidersHorizontal} from 'lucide-react';
import Panel from './Panel';
const filters=[['task','Collection tasks'],['evidence','Collected evidence'],['agent','Agent preparation']];
export default function TaskFilters({value,onChange}){
 return <Panel title="Task & Engine Filters" eyebrow="ACTIVITY VIEW" className="filter-panel" action={<SlidersHorizontal size={14}/>}><div className="filter-list">{filters.map(([id,name])=><button type="button" aria-pressed={value.includes(id)} className={value.includes(id)?'selected':''} key={id} onClick={()=>onChange(value.includes(id)?value.filter(item=>item!==id):[...value,id])}><span className="filter-check">{value.includes(id)&&<Check size={12}/>}</span><span>{name}</span></button>)}</div><p className="p-3 text-[10px] text-slate-500">Filters the activity feed. Mission execution is unchanged.</p></Panel>;
}
