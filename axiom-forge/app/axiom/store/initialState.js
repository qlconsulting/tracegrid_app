export const initialState = {
  generatorMode: 'prompt', // 'prompt' or 'agent'
  intent: {
    helper: '',
    task: '',
    deliverable: '',
    success: ''
  },
  persona: {
    role: '',
    seniority: 'Senior',
    domain: '',
    capabilities: []
  },
  context: {
    scenario: '',
    inScope: '',
    outScope: '',
    constraints: '',
    assumptions: ''
  },
  recipient: 'Human',
  framing: {
    audience: '',
    geography: '',
    language: 'U.S. English',
    institution: '',
    environment: '',
    literacy: 'informed non-expert',
    sensitivity: 'low',
    notes: ''
  },
  references: {
    materials: '',
    urls: '',
    keep: '',
    avoid: ''
  },
  research: {
    required: false,
    rigor: 'standard',
    evidenceTypes: [],
    risk: 'moderate',
    pitfalls: ''
  },
  style: {
    tone: '',
    voice: '',
    rhythm: '',
    formality: 'professional',
    detail: 'standard',
    format: '',
    avoidWords: '',
    emulate: ''
  },
  output: {
    generate: ['master', 'task', 'rubric'],
    structure: 'balanced',
    length: 'standard'
  }
};

export const capabilityOptions = [
  'Strategist', 'Analyst', 'Technical Expert', 'Researcher', 'Communicator', 
  'Operator', 'Educator', 'Evaluator', 'Creative Director', 'Systems Thinker', 'Implementation Specialist'
];

export const evidenceOptions = [
  'Peer-reviewed research', 'Official standards', 'Primary sources', 'Authoritative documentation', 'Validated internal knowledge', 'Benchmark examples'
];

export const framingOptions = {
  literacy: [
    { value: 'novice', label: 'Novice (Foundational explanation)' },
    { value: 'informed non-expert', label: 'Informed Non-Expert (Contextual focus)' },
    { value: 'technical expert', label: 'Technical Expert (Precision focus)' },
    { value: 'executive decision-maker', label: 'Executive (Strategic focus)' },
    { value: 'specialist practitioner', label: 'Specialist (Implementation focus)' },
    { value: 'machine consumer', label: 'Machine/System (Parsing focus)' }
  ],
  sensitivity: [
    { value: 'low', label: 'Low (Standard Professional)' },
    { value: 'moderate', label: 'Moderate (Institutional Care)' },
    { value: 'high', label: 'High (Diplomatic/Risk-Aware)' },
    { value: 'mission-critical', label: 'Mission-Critical (Zero-Error Framing)' }
  ],
  languages: [
    'U.S. English', 
    'British English', 
    'Plain Language (Accessibility Focus)', 
    'Formal Institutional', 
    'Technical System Language',
    'Neutral Global English'
  ],
  institutions: [
    'Federal Government', 
    'Defense / Intelligence', 
    'Civic / Local Government', 
    'Nonprofit / NGO', 
    'Enterprise / Corporate', 
    'Research / Academic', 
    'Regulated Industry (Finance/Healthcare)'
  ],
  environments: [
    'Executive Briefing', 
    'Internal Technical Memo', 
    'Public-Facing Report', 
    'Policy Communication', 
    'System-to-System Transfer', 
    'API/Software Workflow', 
    'Public Website/Copy', 
    'Training Documentation'
  ]
};