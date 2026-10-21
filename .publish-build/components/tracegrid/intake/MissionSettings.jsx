'use client';
import { Settings2 } from 'lucide-react';
import { SourceFieldHint } from '../GroundedRequest';
import { SearchHints } from './SearchHints';
import { isAutoField } from '@/lib/tracegrid/intake/prefill';
import { isChatField } from '@/lib/tracegrid/intake/chat-prefill';
import { SUGGESTED_MISSION_LABEL } from '@/lib/tracegrid/intake/suggestion-labels';
function SuggestionMark({mission,field}){
 if(!isAutoField(mission,field)&&!isChatField(mission,field))return null;
 return <span data-suggested-mission="true" className="shrink-0 text-xs font-normal text-violet-300">{SUGGESTED_MISSION_LABEL}</span>;
}
export function MissionSettings({mission,updateField,updateDraft,afterDescription}){
 const confidence=mission.confidence;
 return <section aria-label="Mission settings" className="space-y-6 rounded-3xl border border-slate-700/50 bg-slate-950/40 p-5 sm:p-8"><div className="flex items-center gap-3"><Settings2 className="h-5 w-5 text-violet-300"/><div><h2 className="text-xs font-black uppercase tracking-[0.2em] text-white">Mission settings</h2><p className="mt-1 text-xs text-slate-400">Define objective boundaries and specific intelligence requirements.</p></div></div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4 md:col-span-2">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-300" htmlFor="mission-name">Mission Name</label>
              <div className="flex items-center gap-3">
                <input id="mission-name" type="text" aria-label="Mission Name" maxLength={160} value={mission.name} onChange={(event) => updateField('name', event.target.value)} className="min-w-0 flex-1 bg-slate-900/50 border border-slate-700 rounded-lg px-4 py-2.5 text-white focus:outline-hidden focus:border-violet-500 transition-colors" placeholder="Enter a mission name" />
                <SuggestionMark mission={mission} field="name" />
              </div>
              <SourceFieldHint mission={mission} field="name" />
            </div>

            <div className="space-y-4 md:col-span-2">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-300" htmlFor="mission-description">Mission Description</label>
              <div className="flex items-start gap-3">
                <textarea id="mission-description" aria-label="Mission Description" maxLength={6000} value={mission.description} onChange={(event) => updateField('description', event.target.value)} className="min-w-0 flex-1 h-32 bg-slate-900/50 border border-slate-700 rounded-lg px-4 py-3 text-white focus:outline-hidden focus:border-violet-500 transition-colors" placeholder="Define objective boundaries and specific intelligence requirements..." />
                <SuggestionMark mission={mission} field="description" />
              </div>
              <SourceFieldHint mission={mission} field="description" updateDraft={updateDraft} />
            </div>

            {afterDescription&&<div className="space-y-5 md:col-span-2">{afterDescription}</div>}

            <div className="space-y-4">
              <label className="block text-sm font-medium text-slate-300">Priority Level</label>
              <select aria-label="Priority Level" value={mission.priority??''} onChange={(event) => updateField('priority', event.target.value||null)} className="w-full bg-slate-900/50 border border-slate-700 rounded-lg px-4 py-2.5 text-white focus:outline-hidden focus:border-violet-500 appearance-none">
                <option value="">Not selected</option>
                <option>Low</option>
                <option>Medium</option>
                <option>High</option>
                <option>Critical</option>
              </select>
              <SourceFieldHint mission={mission} field="priority"/>
            </div>

            <div className="space-y-4 md:col-span-2">
              <label className="block text-sm font-medium text-slate-300">Collection Focus</label>
              <SourceFieldHint mission={mission} field="focus" />
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {['News', 'Social Media', 'Government', 'Corporate', 'Academic', 'Dark Web', 'Documents', 'Images'].map(type => (
                  <label key={type} className="flex items-center gap-2 p-3 rounded-lg border border-slate-700/50 bg-slate-800/30 cursor-pointer hover:bg-slate-800/80 transition-colors">
                    <input type="checkbox" checked={mission.focus.includes(type)} onChange={(event) => updateField('focus', event.target.checked ? [...mission.focus, type] : mission.focus.filter((item) => item !== type))} className="rounded-sm border-slate-600 text-violet-500 focus:ring-violet-500/50 bg-slate-900" />
                    <span className="text-sm text-slate-300">{type}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-4 md:col-span-2">
              <label className="flex items-center justify-between text-sm font-medium text-slate-300">
                Required Confidence Threshold
                <span className="text-violet-400 font-bold">{confidence===null?'Not set':`${confidence}%`}</span>
              </label>
              {confidence===null?<button type="button" onClick={()=>updateField('confidence',80)} className="text-xs text-violet-300">Set a confidence target</button>:<><input
                type="range" min="50" max="100"
                aria-label="Required Confidence Threshold"
                value={confidence} onChange={(event) => updateField('confidence', Number(event.target.value))}
                className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-violet-500"
              />
              <div className="flex justify-between text-xs text-slate-500">
                <span>Broader Net (50%)</span>
                <span>High Certainty (100%)</span>
              </div><button type="button" onClick={()=>updateField('confidence',null)} className="text-xs text-slate-400">Clear confidence target</button></>}
              <SourceFieldHint mission={mission} field="confidence"/>
            </div>
            <SearchHints mission={mission} onKeywordsChange={values=>updateField('keywords',values)} onTargetsChange={values=>updateField('searchTargets',values)}/>
          </div>

 </section>;
}
