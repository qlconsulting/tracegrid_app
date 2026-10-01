export const promptInitialState = {
  // Core Intent
  intent: {
    objectiveType: '', // NEW: Selectable classification
    objective: '',
    deliverableType: '', // NEW: Selectable classification
    deliverable: '',
    successCriteria: '',
    helper: '',
    additionalContext: '' // NEW: Optional refinement field
  },
  
  // Execution Persona (NOT agent identity)
  persona: {
    perspective: '',
    perspectiveType: '', // NEW: Selectable classification
    expertise: 'Senior',
    domain: '',
    domainCategory: '', // NEW: Selectable classification
    capabilities: [],
    additionalContext: '' // NEW: Optional refinement field
  },
  
  // Context & Scope
  scope: {
    scenarioType: '', // NEW: Selectable classification
    scenario: '',
    inScope: '',
    outScope: '',
    constraints: '',
    additionalContext: '' // NEW: Optional refinement field
  },
  
  // Recipient Logic
  recipient: {
    type: 'Human',
    audience: '',
    audienceType: '', // NEW: Selectable classification
    literacy: 'informed non-expert',
    environment: '',
    additionalContext: '' // NEW: Optional refinement field
  },
  
  // Knowledge & Sources
  sources: {
    materials: '',
    urls: '',
    retain: '',
    avoid: '',
    additionalContext: '' // NEW: Optional refinement field
  },
  
  // Research Layer (Optional)
  research: {
    enabled: false,
    rigor: 'Standard',
    evidenceTypes: [],
    pitfalls: '',
    additionalContext: '' // NEW: Optional refinement field
  },
  
  // Style & Constraints
  style: {
    tone: '',
    toneCategory: '', // NEW: Selectable classification
    voice: '',
    voiceCategory: '', // NEW: Selectable classification
    formality: 'Professional',
    avoidPhrasing: '',
    compressionLevel: 'Balanced',
    additionalContext: '' // NEW: Optional refinement field
  },
  
  // Output Contract
  output: {
    promptType: 'master',
    density: 'balanced',
    structure: 'Balanced',
    length: 'Standard',
    includeExplanation: false,
    includeQC: false,
    additionalContext: '' // NEW: Optional refinement field
  }
};

export const expertiseLevels = [
  { value: '', label: '-- Select Expertise Level --' },
  { value: 'Junior', label: 'Junior' },
  { value: 'Mid-Level', label: 'Mid-Level' },
  { value: 'Senior', label: 'Senior' },
  { value: 'Expert', label: 'Expert' },
  { value: 'World-Class Specialist', label: 'World-Class Specialist' }
];

export const recipientTypes = [
  { value: 'Human', label: 'Human (Clarity & usability focus)' },
  { value: 'Machine', label: 'Machine (Determinism & parsing focus)' },
  { value: 'Hybrid', label: 'Hybrid (Dual optimization)' }
];

export const promptTypes = [
  { value: 'master', label: 'Master Prompt (Complete system prompt)' },
  { value: 'task', label: 'Task Prompt (Focused execution)' },
  { value: 'evaluation', label: 'Evaluation / QC Prompt' },
  { value: 'chain', label: 'Multi-Step Prompt Chain' }
];

export const densityLevels = [
  { value: 'minimal', label: 'Minimal (Token-efficient)' },
  { value: 'balanced', label: 'Balanced (Recommended)' },
  { value: 'verbose', label: 'Verbose (Fully detailed)' }
];

export const compressionLevels = [
  { value: '', label: '-- Select Compression Level --' },
  { value: 'Minimal (preserve all detail)', label: 'Minimal (preserve all detail)' },
  { value: 'Balanced (optimize clarity)', label: 'Balanced (optimize clarity)' },
  { value: 'Aggressive (maximum efficiency)', label: 'Aggressive (maximum efficiency)' }
];

export const capabilityOptions = [
  'Strategic Analysis',
  'Technical Execution',
  'Research & Synthesis',
  'Communication',
  'Evaluation',
  'Creative Direction',
  'Systems Thinking',
  'Implementation Planning'
];

export const evidenceOptions = [
  'Peer-reviewed research',
  'Official standards',
  'Primary sources',
  'Authoritative documentation',
  'Validated internal knowledge'
];

// NEW: Objective Type Classifications
export const objectiveTypes = [
  { value: '', label: '-- Select Objective Type --' },
  { value: 'Analysis', label: 'Analysis (Examine and evaluate)' },
  { value: 'Synthesis', label: 'Synthesis (Combine and integrate)' },
  { value: 'Recommendation', label: 'Recommendation (Advise and suggest)' },
  { value: 'Planning', label: 'Planning (Design and strategize)' },
  { value: 'Evaluation', label: 'Evaluation (Assess and judge)' },
  { value: 'Communication', label: 'Communication (Inform and explain)' },
  { value: 'Decision Support', label: 'Decision Support (Enable choices)' },
  { value: 'Research', label: 'Research (Investigate and discover)' },
  { value: 'Implementation', label: 'Implementation (Execute and deploy)' },
  { value: 'Other', label: 'Other / Mixed' }
];

// NEW: Deliverable Type Classifications
export const deliverableTypes = [
  { value: '', label: '-- Select Deliverable Type --' },
  { value: 'Report', label: 'Report (Formal document)' },
  { value: 'Briefing', label: 'Briefing (Executive summary)' },
  { value: 'Memo', label: 'Memo (Internal communication)' },
  { value: 'Analysis', label: 'Analysis (Detailed examination)' },
  { value: 'Recommendation', label: 'Recommendation (Action-oriented advice)' },
  { value: 'Plan', label: 'Plan (Strategic or operational)' },
  { value: 'Assessment', label: 'Assessment (Evaluation)' },
  { value: 'Presentation', label: 'Presentation (Slide deck)' },
  { value: 'Technical Document', label: 'Technical Document (Specification)' },
  { value: 'Other', label: 'Other / Custom' }
];

// NEW: Perspective Type Classifications
export const perspectiveTypes = [
  { value: '', label: '-- Select Perspective Type --' },
  { value: 'Analyst', label: 'Analyst (Research and evaluation)' },
  { value: 'Strategist', label: 'Strategist (Planning and foresight)' },
  { value: 'Advisor', label: 'Advisor (Guidance and counsel)' },
  { value: 'Specialist', label: 'Specialist (Technical expertise)' },
  { value: 'Executive', label: 'Executive (Leadership perspective)' },
  { value: 'Coordinator', label: 'Coordinator (Integration and alignment)' },
  { value: 'Implementer', label: 'Implementer (Execution focus)' },
  { value: 'Evaluator', label: 'Evaluator (Assessment and critique)' },
  { value: 'Other', label: 'Other / Custom' }
];

// NEW: Domain Category Classifications
export const domainCategories = [
  { value: '', label: '-- Select Domain Category --' },
  { value: 'National Security', label: 'National Security' },
  { value: 'Defense & Military', label: 'Defense & Military' },
  { value: 'Intelligence', label: 'Intelligence' },
  { value: 'Policy & Governance', label: 'Policy & Governance' },
  { value: 'Technology & Engineering', label: 'Technology & Engineering' },
  { value: 'Business & Strategy', label: 'Business & Strategy' },
  { value: 'Research & Academia', label: 'Research & Academia' },
  { value: 'Operations & Logistics', label: 'Operations & Logistics' },
  { value: 'Legal & Compliance', label: 'Legal & Compliance' },
  { value: 'Other', label: 'Other / Cross-Domain' }
];

// NEW: Scenario Type Classifications
export const scenarioTypes = [
  { value: '', label: '-- Select Scenario Type --' },
  { value: 'Strategic Planning', label: 'Strategic Planning' },
  { value: 'Operational Execution', label: 'Operational Execution' },
  { value: 'Crisis Response', label: 'Crisis Response' },
  { value: 'Policy Development', label: 'Policy Development' },
  { value: 'Technical Implementation', label: 'Technical Implementation' },
  { value: 'Research & Analysis', label: 'Research & Analysis' },
  { value: 'Training & Education', label: 'Training & Education' },
  { value: 'Evaluation & Assessment', label: 'Evaluation & Assessment' },
  { value: 'Other', label: 'Other / Custom' }
];

// NEW: Audience Type Classifications
export const audienceTypes = [
  { value: '', label: '-- Select Audience Type --' },
  { value: 'Executive Leadership', label: 'Executive Leadership' },
  { value: 'Technical Specialists', label: 'Technical Specialists' },
  { value: 'Policy Makers', label: 'Policy Makers' },
  { value: 'Operational Staff', label: 'Operational Staff' },
  { value: 'General Professional', label: 'General Professional' },
  { value: 'Academic', label: 'Academic / Research' },
  { value: 'Mixed Audience', label: 'Mixed Audience' },
  { value: 'Other', label: 'Other / Custom' }
];

// NEW: Tone Category Classifications
export const toneCategories = [
  { value: '', label: '-- Select Tone Category --' },
  { value: 'Formal', label: 'Formal (Official and professional)' },
  { value: 'Analytical', label: 'Analytical (Objective and precise)' },
  { value: 'Directive', label: 'Directive (Clear and authoritative)' },
  { value: 'Consultative', label: 'Consultative (Advisory and supportive)' },
  { value: 'Neutral', label: 'Neutral (Balanced and unbiased)' },
  { value: 'Persuasive', label: 'Persuasive (Compelling and influential)' },
  { value: 'Educational', label: 'Educational (Informative and clear)' },
  { value: 'Other', label: 'Other / Custom' }
];

// NEW: Voice Category Classifications
export const voiceCategories = [
  { value: '', label: '-- Select Voice Category --' },
  { value: 'Active', label: 'Active (Direct and engaging)' },
  { value: 'Passive', label: 'Passive (Formal and detached)' },
  { value: 'Balanced', label: 'Balanced (Mixed as appropriate)' },
  { value: 'Technical', label: 'Technical (Precise and specialized)' },
  { value: 'Narrative', label: 'Narrative (Story-driven)' },
  { value: 'Structured', label: 'Structured (Organized and systematic)' },
  { value: 'Other', label: 'Other / Custom' }
];