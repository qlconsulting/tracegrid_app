'use client';

import React, { useState } from 'react';
import { requestIntelligence, useWorkspace } from '@/components/tracegrid/WorkspaceProvider';
import { GeneratedBriefing } from '@/components/tracegrid/GeneratedBriefing';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';

const citations = [
  {
    id: 'E-014',
    title: 'Port Facility B Activity Log',
    source: 'Satellite Imagery Port B',
    date: '2023-10-14',
    confidence: '88%',
    detail: 'Vessel loading sequence contradicts the official manifest.'
  },
  {
    id: 'E-021',
    title: 'Corporate Registration Update',
    source: 'Corporate Registry',
    date: '2023-10-18',
    confidence: '92%',
    detail: 'Three new shell entities linked to Corp A were registered.'
  },
  {
    id: 'E-033',
    title: 'Financial Relationship Analysis',
    source: 'Financial Transaction Ledger Q3',
    date: '2023-10-15',
    confidence: '92%',
    detail: 'Transaction patterns indicate relationships between known front companies.'
  }
];

const Citation = ({ id, onSelect }) => (
  <button
    onClick={() => onSelect(id)}
    className="inline-flex items-center justify-center w-5 h-5 ml-1 align-middle rounded-sm bg-cyan-500/15 text-cyan-300 text-[10px] font-sans font-bold hover:bg-cyan-500/25 transition-colors"
    aria-label={`View evidence citation ${id}`}
  >
    {id.replace('E-', '')}
  </button>
);

const ExecutiveBriefing = () => {
  const [selectedCitation, setSelectedCitation] = useState(citations[0].id);
  const selectedEvidence = citations.find((citation) => citation.id === selectedCitation);
  const { workspace, saveBriefing, ready } = useWorkspace();
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');
  const [showDemo, setShowDemo] = useState(false);

  const generateReport = async () => {
    if (isGenerating || !ready) return;
    setIsGenerating(true);
    setError('');
    try {
      const result = await requestIntelligence('briefing', workspace.plan?.mission);
      await saveBriefing(result);
      setShowDemo(false);
    } catch (failure) {
      setError(failure.name === 'TimeoutError' ? 'Generation took too long. Please try again.' : failure.message);
    } finally { setIsGenerating(false); }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <header className="flex flex-wrap justify-between items-center gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-white mb-2">Executive Briefing</h1>
          <p className="text-slate-400 text-sm">Generated intelligence summary for decision makers.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button onClick={generateReport} disabled={isGenerating || !ready} className="px-4 py-2 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-300 rounded-lg text-sm flex items-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-wait">
            <SafeIcon name={isGenerating ? 'Loader' : 'Zap'} size={14} className={isGenerating ? 'animate-spin' : ''} />
            {isGenerating ? 'Generating…' : workspace.briefing ? 'Regenerate Briefing' : 'Generate Briefing'}
          </button>
          <button className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-sm flex items-center gap-2 transition-colors">
            <SafeIcon name="Download" size={14} /> PDF
          </button>
          <button className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg text-sm flex items-center gap-2 transition-colors">
            <SafeIcon name="Share" size={14} /> Distribute
          </button>
        </div>
      </header>

      <p className="text-xs text-slate-500">AI generation uses Teable credits and the supplied demo evidence. It does not collect new sources.</p>
      {error && <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</div>}
      {workspace.briefing && showDemo && <button onClick={() => setShowDemo(false)} className="text-sm text-cyan-400 hover:text-cyan-300">Return to generated briefing</button>}
      {workspace.briefing && !showDemo ? <GeneratedBriefing briefing={workspace.briefing} onViewDemo={() => setShowDemo(true)} /> : (
      <div className="bg-slate-900 p-8 md:p-12 rounded-xl shadow-2xl text-slate-100 min-h-[800px] relative">
        <div className="absolute top-0 right-0 p-8 text-right opacity-50 pointer-events-none">
          <div className="text-sm font-bold tracking-widest text-red-400 uppercase">Classified</div>
          <div className="text-xs font-mono">TG-RPT-2023-104</div>
        </div>

        <div className="border-b-2 border-slate-700 pb-6 mb-8 mt-4">
          <h2 className="text-3xl font-serif font-bold mb-2">Operation Silent Dawn: Initial Assessment</h2>
          <p className="text-sm text-slate-400 font-mono">Generated: 2023-10-24 14:00Z | Confidence: High (87%)</p>
        </div>

        <div className="space-y-8 font-serif leading-relaxed">
          <section>
            <h3 className="text-xl font-bold mb-3 text-slate-200">1. Executive Summary</h3>
            <p>
              Intelligence collected over the past 72 hours indicates a high probability of coordinated supply chain circumvention by corporate entities operating out of Port Facility B.
              <Citation id="E-014" onSelect={setSelectedCitation} />
              {' '}Multi-source corroboration confirms financial irregularities matching temporal patterns of unauthorized vessel loading.
              <Citation id="E-033" onSelect={setSelectedCitation} />
            </p>
          </section>

          <section>
            <h3 className="text-xl font-bold mb-3 text-slate-200">2. Key Findings</h3>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong>Financial Masking:</strong> Corp A has established three new shell entities in the past month.
                <Citation id="E-021" onSelect={setSelectedCitation} />
              </li>
              <li>
                <strong>Logistics Anomaly:</strong> Vessel Y deviated from official manifest schedule on Oct 14.
                <Citation id="E-014" onSelect={setSelectedCitation} />
              </li>
              <li>
                <strong>Personnel Overlap:</strong> Person X is listed as key signatory for both Corp A and Bank Account Z.
                <Citation id="E-033" onSelect={setSelectedCitation} />
              </li>
            </ul>
          </section>

          <section>
            <h3 className="text-xl font-bold mb-3 text-slate-200">3. Risk Assessment</h3>
            <div className="bg-red-500/10 border-l-4 border-red-500 p-4">
              <p className="text-red-300 font-medium">Critical Vulnerability Identified</p>
              <p className="text-sm text-red-300 mt-1">If the current trajectory continues, unauthorized asset transfer will be completed within 48-72 hours.</p>
            </div>
          </section>

          <section>
            <h3 className="text-xl font-bold mb-3 text-slate-200">4. Recommended Actions</h3>
            <p>Immediate increased surveillance of Port Facility B. Initiate formal inquiry into Bank Account Z transactions.</p>
          </section>

          <section className="border-t border-slate-700 pt-6">
            <h3 className="text-xl font-bold mb-3 text-slate-200">Evidence Citations</h3>
            <div className="grid gap-3">
              {citations.map((citation) => (
                <button
                  key={citation.id}
                  onClick={() => setSelectedCitation(citation.id)}
                  className={`w-full text-left p-4 border rounded-lg transition-colors ${
                    selectedCitation === citation.id
                      ? 'bg-cyan-500/10 border-cyan-400'
                      : 'bg-slate-800/60 border-slate-700 hover:bg-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <span className="font-mono text-xs text-cyan-300 font-bold">{citation.id}</span>
                      <span className="ml-3 font-bold text-slate-200">{citation.title}</span>
                    </div>
                    <span className="text-xs font-sans text-slate-500">{citation.confidence} confidence</span>
                  </div>
                </button>
              ))}
            </div>

            {selectedEvidence && (
              <GlassPanel className="mt-4 p-4 !bg-slate-900 !border-slate-700">
                <div className="flex items-center justify-between gap-4 mb-2">
                  <span className="text-xs font-mono text-cyan-400">{selectedEvidence.id} · {selectedEvidence.source}</span>
                  <span className="text-xs text-slate-400">{selectedEvidence.date}</span>
                </div>
                <p className="text-sm text-slate-200 font-sans">{selectedEvidence.detail}</p>
              </GlassPanel>
            )}
          </section>
        </div>
      </div>
      )}
    </div>
  );
};

export default ExecutiveBriefing;
