/* eslint-disable react/no-unescaped-entities */
import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  FiTarget, FiUser, FiBox, FiUsers, FiGlobe, FiBookOpen, 
  FiSearch, FiFeather, FiFileText, FiCheckCircle, 
  FiChevronDown, FiChevronRight, FiCopy, FiExternalLink 
} from 'react-icons/fi';

const frameworkLayers = [
  {
    id: 1,
    icon: FiTarget,
    title: 'Foundational Intent',
    purpose: 'Establishes the core objective, deliverable, and success criteria for the prompt. This layer defines what must be accomplished and how success will be measured.',
    whyItMatters: 'Without clear intent, outputs drift into ambiguity. Foundational Intent anchors the entire system, ensuring every downstream layer aligns with a specific, measurable goal.',
    strongInputs: [
      'Objective: "Analyze regional budget allocations to identify compliance gaps and recommend corrective actions for senior leadership review"',
      'Deliverable: "Executive briefing memo with data-backed findings and implementation timeline"',
      'Success Criteria: "Output enables leadership to make informed decisions on at least 3 priority areas within 48 hours"'
    ],
    commonMistakes: [
      'Vague objectives like "help with budget analysis" without specifying what kind of help or what the analysis should produce',
      'No specified deliverable format, leaving the output structure undefined',
      'Success criteria that cannot be measured or verified',
      'Multiple conflicting objectives embedded in a single directive'
    ],
    systemBehavior: 'AxiomForge uses this layer to shape all downstream reasoning, determine output structure, and eliminate scope drift. Ambiguous intent triggers validation warnings.',
    proTip: 'Frame objectives as outcomes, not activities. "Identify compliance gaps" is stronger than "look at budget data." Outcomes drive precision.',
    usedIn: ['Prompt Generator', 'Agent Generator']
  },
  {
    id: 2,
    icon: FiUser,
    title: 'Execution Persona',
    purpose: 'Defines the perspective, expertise level, and domain knowledge adopted during execution. This shapes reasoning style, vocabulary, and analytical depth.',
    whyItMatters: 'The same task executed from different perspectives yields dramatically different outputs. A junior analyst and a senior strategist approach problems differently—this layer ensures the appropriate lens is applied.',
    strongInputs: [
      'Perspective: "Senior Policy Analyst with 15 years in regulatory compliance and institutional oversight"',
      'Expertise: "Expert-level understanding of budgetary frameworks and audit protocols"',
      'Domain: "Public sector finance, compliance monitoring, institutional accountability"'
    ],
    commonMistakes: [
      'Generic roles like "expert" without domain specificity',
      'Mismatched seniority (asking for strategic decisions from a junior perspective)',
      'Conflicting capability stacks that create identity confusion',
      'Treating persona as cosmetic rather than functional'
    ],
    systemBehavior: 'In Prompt Generator, this calibrates reasoning and vocabulary. In Agent Generator, it becomes the core identity layer that persists across interactions.',
    proTip: 'Seniority level controls confidence, abstraction, and decision-making authority in outputs. Junior = cautious and detailed; Expert = decisive and strategic.',
    usedIn: ['Prompt Generator', 'Agent Generator']
  },
  {
    id: 3,
    icon: FiBox,
    title: 'Context & Scope',
    purpose: 'Establishes the operational environment, defines what is in-scope vs out-of-scope, and sets hard constraints. This layer prevents drift and ensures outputs operate within defined boundaries.',
    whyItMatters: 'AI systems naturally expand scope unless constrained. This layer creates guardrails that keep outputs focused, relevant, and resource-efficient.',
    strongInputs: [
      'Context: "Analysis supports mid-year review for a regional administrative office transitioning to new compliance standards"',
      'In-Scope: "Current fiscal year allocations, regulatory compliance status, staff capacity constraints"',
      'Out-of-Scope: "Multi-year projections, external audits, personnel evaluations, political considerations"',
      'Constraints: "Maximum 3 pages, must cite official documentation, avoid speculative recommendations beyond current regulatory framework"'
    ],
    commonMistakes: [
      'No explicit out-of-scope boundaries, allowing the system to pursue tangential paths',
      'Context too abstract to be actionable',
      'Constraints that conflict with stated objectives',
      'Assuming the system will infer boundaries correctly without explicit guidance'
    ],
    systemBehavior: 'AxiomForge enforces scope boundaries during generation and flags violations during analysis. Constraints are treated as hard rules, not suggestions.',
    proTip: 'Out-of-scope definitions are often more valuable than in-scope ones. They prevent the system from pursuing plausible but irrelevant directions.',
    usedIn: ['Prompt Generator', 'Agent Generator', 'Prompt Analysis']
  },
  {
    id: 4,
    icon: FiUsers,
    title: 'Recipient Logic',
    purpose: 'Optimizes output structure and communication style based on whether the recipient is human, machine, or hybrid. This layer determines clarity vs. parseability trade-offs.',
    whyItMatters: 'Human recipients need trust signals, narrative flow, and strategic insight. Machine recipients need deterministic structure and schema compliance. Optimizing for the wrong recipient type produces unusable outputs.',
    strongInputs: [
      'Type: Human → Optimize for clarity, usability, strategic value',
      'Type: Machine → Optimize for JSON compliance, deterministic structure, API compatibility',
      'Type: Hybrid → Dual optimization for system integration and human oversight',
      'Audience: "Senior leadership with limited technical background but high institutional literacy"'
    ],
    commonMistakes: [
      'Treating all outputs as human-facing by default',
      'Ignoring literacy level of the specific audience',
      'Machine-optimized outputs that are unreadable to humans',
      'No consideration of communication environment (briefing vs. technical documentation vs. public report)'
    ],
    systemBehavior: 'Recipient type controls output density, structure, and verification protocols. Human recipients get narrative coherence; machine recipients get schema adherence.',
    proTip: 'Hybrid optimization is the most complex mode. Use it when outputs feed both human decision-makers and automated systems simultaneously.',
    usedIn: ['Prompt Generator', 'Agent Generator']
  },
  {
    id: 5,
    icon: FiGlobe,
    title: 'Digital Framing',
    purpose: 'Compensates for contextual gaps in cultural, institutional, linguistic, and professional environments. This layer ensures outputs are contextually credible in unfamiliar settings.',
    whyItMatters: 'Technically correct outputs can fail if they violate local norms, use inappropriate terminology, or miss trust signals. Digital Framing prevents contextual misalignment that undermines credibility.',
    strongInputs: [
      'Audience Context: "Mid-level administrative staff in hierarchical institutional environments"',
      'Institutional Context: "Structured, process-oriented culture with formal approval chains"',
      'Language Context: "Formal institutional language, avoid colloquialisms and external jargon"',
      'Sensitivity: "High compliance sensitivity, outputs subject to internal review"'
    ],
    commonMistakes: [
      'Assuming universal communication norms across different institutional contexts',
      'Ignoring hierarchical power dynamics that shape how outputs are received',
      'Using terminology that signals outsider status or unfamiliarity with institutional practices',
      'Missing trust signals expected in the target environment'
    ],
    systemBehavior: 'AxiomForge adjusts vocabulary, formality, citation style, and rhetorical structure based on framing inputs. This is especially critical in Agent Generator for persistent agents.',
    proTip: 'When building outputs for environments you don\'t personally know, Digital Framing is non-negotiable. It transforms technically competent outputs into contextually credible ones.',
    usedIn: ['Prompt Generator', 'Agent Generator']
  },
  {
    id: 6,
    icon: FiBookOpen,
    title: 'Knowledge & Source Intelligence',
    purpose: 'Integrates source materials, reference documents, and domain-specific knowledge into the system. This layer allows outputs to be grounded in specific evidence.',
    whyItMatters: 'Generic knowledge may be outdated, incomplete, or irrelevant. Source Intelligence ensures outputs are grounded in actual materials, terminology, and evidence bases.',
    strongInputs: [
      'Source Materials: Paste internal documentation, policy memos, regulatory guidelines',
      'Reference URLs: Link to authoritative external sources',
      'Concepts to Retain: "Use our institutional framework terminology, not generic consulting language"',
      'Concepts to Avoid: "Do not reference outdated regulatory assumptions from previous fiscal year"'
    ],
    commonMistakes: [
      'Pasting massive documents without context or guidance on what to prioritize',
      'No guidance on what to retain vs. ignore from source materials',
      'Assuming the system will prioritize user materials over training data without explicit instruction',
      'Providing contradictory sources without prioritization or conflict resolution guidance'
    ],
    systemBehavior: 'AxiomForge treats user-provided materials as authoritative. Retention/avoidance instructions create explicit knowledge filters that shape output content.',
    proTip: 'Even small amounts of domain-specific material can dramatically improve output relevance. A single well-chosen example often outperforms pages of generic description.',
    usedIn: ['Prompt Generator', 'Agent Generator']
  },
  {
    id: 7,
    icon: FiSearch,
    title: 'Research & Evidence Layer',
    purpose: 'Enables optional validation protocols, evidence standards, and verification rigor for high-stakes or research-intensive work.',
    whyItMatters: 'Standard outputs may speculate or miss nuance. The Research Layer enforces evidence standards and reduces accuracy risk in critical applications.',
    strongInputs: [
      'Rigor Level: Academic (peer-reviewed or official sources only)',
      'Evidence Priorities: Primary sources, official standards, validated internal documentation',
      'Known Pitfalls: "Systems often conflate correlation and causation in budget variance analysis"'
    ],
    commonMistakes: [
      'Enabling research protocols for low-stakes tasks (overkill that slows execution)',
      'No specification of acceptable evidence types',
      'Ignoring known domain-specific risks or common errors',
      'Expecting forensic rigor without providing source access or evidence base'
    ],
    systemBehavior: 'When enabled, AxiomForge enforces citation requirements, flags speculative claims, and applies domain-specific validation logic.',
    proTip: 'Use this layer selectively. For exploratory or creative tasks, research protocols can over-constrain. For compliance or high-stakes work, they\'re essential.',
    usedIn: ['Prompt Generator', 'Agent Generator']
  },
  {
    id: 8,
    icon: FiFeather,
    title: 'Style, Voice & Constraints',
    purpose: 'Defines tone, formality, prohibited phrasing, and compression preferences. This layer controls how the system communicates, not just what it says.',
    whyItMatters: 'The same content delivered in different styles produces different outcomes. Professional contexts demand precision in tone, formality, and rhetorical choices.',
    strongInputs: [
      'Tone: "Authoritative but not prescriptive, data-driven but accessible to non-technical leadership"',
      'Voice: "Senior advisor speaking to peer decision-makers"',
      'Formality: "Professional (avoid academic jargon, but maintain institutional rigor)"',
      'Prohibited Phrasing: "No buzzwords, no speculative language, no hedging without evidence"',
      'Compression: "Balanced (optimize clarity without unnecessary verbosity)"'
    ],
    commonMistakes: [
      'No explicit tone guidance (defaults to generic patterns)',
      'Mismatched formality for the audience or institutional context',
      'Failing to prohibit known problematic patterns or clichés',
      'Requesting compression without understanding clarity trade-offs'
    ],
    systemBehavior: 'AxiomForge applies style filters during generation and can compress outputs while preserving meaning based on selected compression level.',
    proTip: 'Prohibited phrasing is one of the most underused but powerful controls. Explicitly banning problematic patterns forces more authentic language.',
    usedIn: ['Prompt Generator', 'Agent Generator']
  },
  {
    id: 9,
    icon: FiFileText,
    title: 'Output Contract',
    purpose: 'Specifies the prompt type (Master, Task, Evaluation, Chain), output density, logical structure, and length. This layer defines the final artifact format.',
    whyItMatters: 'Different use cases require different output formats. A task prompt is concise and action-oriented; a master prompt is comprehensive and system-defining.',
    strongInputs: [
      'Prompt Type: Master Prompt (complete system prompt for persistent use)',
      'Density: Balanced (recommended for most use cases)',
      'Structure: Pyramidal (key insights first, supporting detail follows)',
      'Length: Standard (appropriate depth without unnecessary expansion)'
    ],
    commonMistakes: [
      'Choosing verbose density for token-constrained environments',
      'Using task prompts when master prompts are needed for system-level guidance',
      'No consideration of downstream parsing or integration requirements',
      'Mismatched structure for the recipient type or communication environment'
    ],
    systemBehavior: 'AxiomForge generates different artifacts based on prompt type. Master prompts include all framework layers; task prompts compress to essentials.',
    proTip: 'Balanced density is optimal for 90% of use cases. Use minimal only when token limits are strict; use verbose only when completeness trumps efficiency.',
    usedIn: ['Prompt Generator']
  },
  {
    id: 10,
    icon: FiCheckCircle,
    title: 'Review & Optimization',
    purpose: 'Final validation layer that checks for completeness, clarity, ambiguity, and framework alignment before generation.',
    whyItMatters: 'Errors compound through layers. Review & Optimization catches misalignments, missing requirements, and structural issues before they become embedded in outputs.',
    strongInputs: [
      'Completeness check: All required fields populated',
      'Clarity check: No vague or contradictory instructions',
      'Ambiguity detection: Flagged areas requiring refinement',
      'Framework alignment: All layers coherent and mutually reinforcing'
    ],
    commonMistakes: [
      'Skipping review in favor of speed',
      'Ignoring ambiguity warnings or validation flags',
      'Generating before resolving layer conflicts or contradictions',
      'Treating review as optional rather than essential quality control'
    ],
    systemBehavior: 'AxiomForge runs automated validation checks, provides a completeness score, and highlights potential issues before final generation.',
    proTip: 'The Review step often reveals hidden assumptions or conflicts that weren\'t obvious during construction. Always review before generating.',
    usedIn: ['Prompt Generator', 'Agent Generator', 'Prompt Analysis']
  }
];

const LayerSection = ({ layer, index }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [showExamples, setShowExamples] = useState(false);
  const Icon = layer.icon;

  const copyExample = (text) => {
    navigator.clipboard.writeText(text);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05 }}
      className="mb-6"
    >
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full p-8 rounded-2xl bg-axiom-charcoal/40 border border-axiom-gold/10 hover:border-axiom-gold/30 transition-all duration-500 text-left group"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-6">
            <div className="p-4 rounded-lg bg-axiom-gold/10 text-axiom-gold group-hover:bg-axiom-gold/20 transition-all duration-500">
              <Icon className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-4 mb-2">
                <span className="text-[9px] font-black text-axiom-gold/50 uppercase tracking-[0.4em]">
                  Layer {String(layer.id).padStart(2, '0')}
                </span>
                {layer.usedIn && (
                  <div className="flex gap-2">
                    {layer.usedIn.map(tool => (
                      <span key={tool} className="text-[8px] px-2 py-1 rounded bg-axiom-gold/5 text-axiom-gold/60 font-mono">
                        {tool}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <h3 className="text-2xl font-serif text-slate-100 group-hover:text-axiom-gold transition-colors duration-500">
                {layer.title}
              </h3>
            </div>
          </div>
          <motion.div
            animate={{ rotate: isExpanded ? 180 : 0 }}
            transition={{ duration: 0.3 }}
          >
            <FiChevronDown className="w-5 h-5 text-axiom-gold/50" />
          </motion.div>
        </div>
      </button>

      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.4 }}
            className="overflow-hidden"
          >
            <div className="p-10 mt-2 rounded-2xl bg-axiom-obsidian/40 border border-axiom-gold/5 space-y-10">
              <div>
                <h4 className="text-[10px] font-black uppercase tracking-[0.3em] text-axiom-gold mb-4">Purpose</h4>
                <p className="text-sm text-slate-400 leading-relaxed font-serif">{layer.purpose}</p>
              </div>

              <div className="p-6 rounded-xl bg-axiom-gold/5 border border-axiom-gold/10">
                <h4 className="text-[10px] font-black uppercase tracking-[0.3em] text-axiom-gold mb-4 flex items-center gap-2">
                  <FiTarget className="w-3 h-3" />
                  Why It Matters
                </h4>
                <p className="text-sm text-slate-400 leading-relaxed font-serif italic">{layer.whyItMatters}</p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-4">
                  <h4 className="text-[10px] font-black uppercase tracking-[0.3em] text-axiom-gold">Strong Inputs</h4>
                  <button
                    onClick={() => setShowExamples(!showExamples)}
                    className="text-[9px] text-axiom-gold/60 hover:text-axiom-gold font-mono flex items-center gap-2 transition-colors"
                  >
                    {showExamples ? 'Hide' : 'Show'} Examples
                    <FiChevronRight className={`w-3 h-3 transition-transform ${showExamples ? 'rotate-90' : ''}`} />
                  </button>
                </div>
                
                <AnimatePresence>
                  {showExamples && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="space-y-3 overflow-hidden"
                    >
                      {layer.strongInputs.map((input, idx) => (
                        <div
                          key={idx}
                          className="p-4 rounded-lg bg-axiom-charcoal/50 border border-white/5 group hover:border-axiom-gold/20 transition-all"
                        >
                          <div className="flex items-start justify-between gap-4">
                            <p className="text-xs text-slate-500 font-mono leading-relaxed flex-1">{input}</p>
                            <button
                              onClick={() => copyExample(input)}
                              className="opacity-0 group-hover:opacity-100 transition-opacity p-2 hover:bg-axiom-gold/10 rounded"
                              title="Copy example"
                            >
                              <FiCopy className="w-3 h-3 text-axiom-gold/60" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div>
                <h4 className="text-[10px] font-black uppercase tracking-[0.3em] text-red-400/70 mb-4">Common Mistakes</h4>
                <ul className="space-y-2">
                  {layer.commonMistakes.map((mistake, idx) => (
                    <li key={idx} className="text-xs text-slate-500 flex items-start gap-3 font-mono">
                      <span className="text-red-400/50 mt-1">×</span>
                      <span className="flex-1">{mistake}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="p-6 rounded-xl bg-axiom-charcoal/30 border border-white/5">
                <h4 className="text-[10px] font-black uppercase tracking-[0.3em] text-slate-500 mb-4">System Behavior</h4>
                <p className="text-xs text-slate-500 leading-relaxed font-mono">{layer.systemBehavior}</p>
              </div>

              {layer.proTip && (
                <div className="p-6 rounded-xl bg-gold-gradient/5 border border-axiom-gold/20">
                  <div className="flex items-start gap-4">
                    <div className="text-axiom-gold text-sm">💡</div>
                    <div>
                      <h4 className="text-[10px] font-black uppercase tracking-[0.3em] text-axiom-gold mb-3">Pro Tip</h4>
                      <p className="text-xs text-slate-400 leading-relaxed font-serif italic">{layer.proTip}</p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export const FrameworkReference = () => {
  const [searchTerm, setSearchTerm] = useState('');

  const filteredLayers = frameworkLayers.filter(layer =>
    layer.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
    layer.purpose.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="h-full flex flex-col">
      <div className="px-14 py-12 border-b border-axiom-gold/10 bg-axiom-charcoal/20">
        <div className="max-w-5xl mx-auto">
          <div className="flex items-center gap-4 mb-6">
            <div className="p-3 rounded-lg bg-axiom-gold/10 text-axiom-gold">
              <FiBookOpen className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-4xl font-serif text-slate-100 mb-2">AxiomForge Framework</h1>
              <p className="text-[10px] text-axiom-gold font-black uppercase tracking-[0.4em]">
                Prompt Engineering Methodology
              </p>
            </div>
          </div>
          
          <p className="text-sm text-slate-500 leading-relaxed font-serif mb-8 max-w-3xl">
            A structured, layer-based methodology for constructing high-precision prompts and intelligent agent systems. 
            Each layer contributes to clarity, reduces ambiguity, and ensures outputs are contextually credible and strategically aligned.
          </p>

          <div className="relative">
            <FiSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-600 w-4 h-4" />
            <input
              type="text"
              placeholder="Search framework layers..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-12 pr-4 py-3 rounded-lg bg-axiom-obsidian/60 border border-white/5 text-sm text-slate-300 placeholder-slate-700 focus:border-axiom-gold/30 focus:outline-none transition-all"
            />
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-14 py-12 custom-scrollbar">
        <div className="max-w-5xl mx-auto">
          {filteredLayers.length > 0 ? (
            filteredLayers.map((layer, index) => (
              <LayerSection key={layer.id} layer={layer} index={index} />
            ))
          ) : (
            <div className="text-center py-20">
              <p className="text-slate-600 font-mono text-sm">No framework layers match your search.</p>
            </div>
          )}
        </div>
      </div>

      <div className="px-14 py-8 border-t border-axiom-gold/5 bg-axiom-obsidian/90">
        <div className="max-w-5xl mx-auto">
          <div className="flex items-center justify-between">
            <p className="text-[10px] text-slate-700 font-mono italic">
              "Precision in construction. Clarity in execution. Intelligence in every layer."
            </p>
            <div className="flex items-center gap-4">
              <a
                href="#"
                className="text-[9px] text-axiom-gold/60 hover:text-axiom-gold font-black uppercase tracking-[0.3em] flex items-center gap-2 transition-colors"
              >
                <FiExternalLink className="w-3 h-3" />
                Full Documentation
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};