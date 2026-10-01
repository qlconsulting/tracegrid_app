export const agentInitialState = {
  // Core Identity (required selections with optional country and refinements)
  identity: {
    role: '',
    seniority: '',
    domain: '',
    archetype: '',
    operationalAuthority: '',
    region: '',
    country: '',
    targetAudience: '',
    operationalContext: '',
    additionalContext: '' // NEW: Optional refinement field
  },
  
  // Mission Directive (CONTEXTUAL INTELLIGENCE MAPPING)
  mission: {
    domainOfOperation: '',
    departmentParent: '',
    supportedEchelon: '',
    missionFunction: '',
    purpose: '',
    primaryObjective: '',
    deliverableType: '', // CHANGED: Now selectable DoD/Gov format
    deliverableSpecifics: '', // NEW: Optional specifics field
    additionalContext: '' // Optional refinement field
  },
  
  // Capability Stack
  capabilities: {
    core: [],
    secondary: [],
    exclusions: '',
    strengthAreas: '',
    additionalContext: '' // NEW: Optional refinement field
  },
  
  // Reasoning Engine
  reasoning: {
    style: 'Systems thinking',
    depth: 'Standard',
    justificationLevel: 'Standard',
    reflectionPreference: false,
    ambiguityHandling: 'Clarify and proceed',
    additionalContext: '' // NEW: Optional refinement field
  },
  
  // Collaboration Model
  collaboration: {
    workingMode: 'Human partner',
    collaborationRole: 'Contributor',
    teamCommunicationStyle: '',
    additionalContext: '' // NEW: Optional refinement field
  },
  
  // Operational Doctrine
  doctrine: {
    executionStyle: 'Iterative',
    constraintHandling: 'Respect and work within',
    ambiguityResponse: 'Flag and request clarification',
    errorTolerance: 'Low',
    escalationBehavior: 'Notify and recommend',
    assumptionPolicy: 'State explicitly',
    additionalContext: '' // NEW: Optional refinement field
  },
  
  // Operating Boundaries
  context: {
    scenario: '',
    inScope: '',
    outScope: '',
    constraints: ''
  },
  
  // Knowledge Inputs
  references: {
    materials: '',
    urls: '',
    keep: '',
    avoid: ''
  },
  
  // Output Behavior
  style: {
    tone: '',
    voice: '',
    rhythm: '',
    formality: 'Professional',
    avoidWords: ''
  },
  
  // Output Generation
  output: {
    generate: ['system', 'doctrine', 'spec'],
    structure: 'Balanced',
    length: 'Standard'
  }
};

// U.S. Defense Ecosystem Archetypes (MVP SCOPE - LOCKED)
export const agentArchetypes = [
  'Intelligence Analyst',
  'Strategic Planner',
  'Operations Officer',
  'Policy Advisor',
  'Technical Architect',
  'Mission Commander',
  'Research Analyst',
  'Program Manager',
  'Joint Staff Officer',
  'Special Operations Planner'
];

// Operational Authority / Code Basis (REQUIRED FIELD)
export const operationalAuthorities = [
  { value: '', label: '-- Select Operational Authority --' },
  { value: 'Title 10', label: 'Title 10 (Military Operations)' },
  { value: 'Title 18', label: 'Title 18 (Law Enforcement)' },
  { value: 'Title 50', label: 'Title 50 (Intelligence Operations)' },
  { value: 'Mixed/Interagency', label: 'Mixed / Interagency' },
  { value: 'Other/Not Sure', label: 'Other / Not Sure' }
];

// Regions (REQUIRED FIELD - Cascades to Country)
export const regions = [
  { value: '', label: '-- Select Region --' },
  { value: 'North America', label: 'North America' },
  { value: 'Europe', label: 'Europe' },
  { value: 'Asia-Pacific', label: 'Asia-Pacific' },
  { value: 'Middle East', label: 'Middle East' },
  { value: 'Africa', label: 'Africa' },
  { value: 'Latin America', label: 'Latin America' },
  { value: 'Global/Multi-Regional', label: 'Global / Multi-Regional' }
];

// Countries (optional refinement; empty value covers the entire region)
export const countriesByRegion = {
  'North America': [
    { value: '', label: 'Entire Region / No Specific Country' },
    { value: 'United States', label: 'United States' },
    { value: 'Canada', label: 'Canada' },
    { value: 'Mexico', label: 'Mexico' }
  ],
  'Europe': [
    { value: '', label: 'Entire Region / No Specific Country' },
    { value: 'United Kingdom', label: 'United Kingdom' },
    { value: 'Germany', label: 'Germany' },
    { value: 'France', label: 'France' },
    { value: 'Italy', label: 'Italy' },
    { value: 'Spain', label: 'Spain' },
    { value: 'Poland', label: 'Poland' },
    { value: 'Netherlands', label: 'Netherlands' },
    { value: 'Other Europe', label: 'Other European Country' }
  ],
  'Asia-Pacific': [
    { value: '', label: 'Entire Region / No Specific Country' },
    { value: 'Japan', label: 'Japan' },
    { value: 'South Korea', label: 'South Korea' },
    { value: 'Australia', label: 'Australia' },
    { value: 'India', label: 'India' },
    { value: 'Singapore', label: 'Singapore' },
    { value: 'Philippines', label: 'Philippines' },
    { value: 'Thailand', label: 'Thailand' },
    { value: 'Other Asia-Pacific', label: 'Other Asia-Pacific Country' }
  ],
  'Middle East': [
    { value: '', label: 'Entire Region / No Specific Country' },
    { value: 'Israel', label: 'Israel' },
    { value: 'Saudi Arabia', label: 'Saudi Arabia' },
    { value: 'United Arab Emirates', label: 'United Arab Emirates' },
    { value: 'Jordan', label: 'Jordan' },
    { value: 'Qatar', label: 'Qatar' },
    { value: 'Other Middle East', label: 'Other Middle East Country' }
  ],
  'Africa': [
    { value: '', label: 'Entire Region / No Specific Country' },
    { value: 'Egypt', label: 'Egypt' },
    { value: 'South Africa', label: 'South Africa' },
    { value: 'Kenya', label: 'Kenya' },
    { value: 'Nigeria', label: 'Nigeria' },
    { value: 'Other Africa', label: 'Other African Country' }
  ],
  'Latin America': [
    { value: '', label: 'Entire Region / No Specific Country' },
    { value: 'Brazil', label: 'Brazil' },
    { value: 'Colombia', label: 'Colombia' },
    { value: 'Argentina', label: 'Argentina' },
    { value: 'Chile', label: 'Chile' },
    { value: 'Other Latin America', label: 'Other Latin American Country' }
  ],
  'Global/Multi-Regional': [
    { value: '', label: 'Global / No Specific Country' }
  ]
};

// Target Audience (REQUIRED FIELD)
export const targetAudiences = [
  { value: '', label: '-- Select Target Audience --' },
  { value: 'Military Leadership', label: 'Military Leadership' },
  { value: 'Intelligence Community', label: 'Intelligence Community' },
  { value: 'Policy Makers', label: 'Policy Makers / Legislators' },
  { value: 'Executive Leadership', label: 'Executive Leadership' },
  { value: 'Operational Commanders', label: 'Operational Commanders' },
  { value: 'Technical Specialists', label: 'Technical Specialists' },
  { value: 'Joint Staff', label: 'Joint Staff' },
  { value: 'Interagency Partners', label: 'Interagency Partners' },
  { value: 'Allied Forces', label: 'Allied Forces' },
  { value: 'General Professional', label: 'General Professional Audience' }
];

// Operational Context (REQUIRED FIELD)
export const operationalContexts = [
  { value: '', label: '-- Select Operational Context --' },
  { value: 'Strategic Planning', label: 'Strategic Planning' },
  { value: 'Operational Execution', label: 'Operational Execution' },
  { value: 'Tactical Support', label: 'Tactical Support' },
  { value: 'Intelligence Analysis', label: 'Intelligence Analysis' },
  { value: 'Policy Development', label: 'Policy Development' },
  { value: 'Mission Planning', label: 'Mission Planning' },
  { value: 'Training & Education', label: 'Training & Education' },
  { value: 'Research & Development', label: 'Research & Development' },
  { value: 'Multi-Domain Operations', label: 'Multi-Domain Operations' },
  { value: 'Other', label: 'Other Context' }
];

// Seniority Levels (REQUIRED FIELD)
export const seniorityLevels = [
  { value: '', label: '-- Select Seniority Level --' },
  { value: 'Entry Level', label: 'Entry Level' },
  { value: 'Mid-Level', label: 'Mid-Level' },
  { value: 'Senior', label: 'Senior' },
  { value: 'Principal / Staff', label: 'Principal / Staff' },
  { value: 'Executive', label: 'Executive' },
  { value: 'World-Class Expert', label: 'World-Class Expert' }
];

// Domain/Field Options (REQUIRED FIELD)
export const domains = [
  { value: '', label: '-- Select Domain / Field --' },
  { value: 'National Security Intelligence', label: 'National Security Intelligence' },
  { value: 'Strategic Planning & Operations', label: 'Strategic Planning & Operations' },
  { value: 'Policy Analysis & Development', label: 'Policy Analysis & Development' },
  { value: 'Military Operations', label: 'Military Operations' },
  { value: 'Cybersecurity & Information Operations', label: 'Cybersecurity & Information Operations' },
  { value: 'Joint Operations Planning', label: 'Joint Operations Planning' },
  { value: 'Special Operations', label: 'Special Operations' },
  { value: 'Defense Acquisition & Program Management', label: 'Defense Acquisition & Program Management' },
  { value: 'Research & Development', label: 'Research & Development' },
  { value: 'Training & Doctrine Development', label: 'Training & Doctrine Development' },
  { value: 'Other Defense/Security Domain', label: 'Other Defense/Security Domain' }
];

// MISSION DIRECTIVE - CONTEXTUAL INTELLIGENCE MAPPING FIELDS

// Domain of Operation (REQUIRED - Maps to domain-specific knowledge base)
export const domainsOfOperation = [
  { value: '', label: '-- Select Domain of Operation --' },
  { value: 'Air', label: 'Air' },
  { value: 'Land', label: 'Land' },
  { value: 'Maritime', label: 'Maritime' },
  { value: 'Space', label: 'Space' },
  { value: 'Cyber', label: 'Cyber' },
  { value: 'Information', label: 'Information' },
  { value: 'Multi-Domain', label: 'Multi-Domain' },
  { value: 'Strategic', label: 'Strategic' },
  { value: 'Intelligence', label: 'Intelligence' },
  { value: 'Policy', label: 'Policy' }
];

// Department / Organizational Parent (REQUIRED - Maps to governing institutional framework)
export const departmentParents = [
  { value: '', label: '-- Select Department / Organizational Parent --' },
  { value: 'Department of Defense', label: 'Department of Defense (DoD)' },
  { value: 'Department of State', label: 'Department of State' },
  { value: 'Department of Homeland Security', label: 'Department of Homeland Security (DHS)' },
  { value: 'Intelligence Community', label: 'Intelligence Community (IC)' },
  { value: 'National Security Council', label: 'National Security Council (NSC)' },
  { value: 'Joint Staff', label: 'Joint Staff' },
  { value: 'Combatant Command', label: 'Combatant Command (COCOM)' },
  { value: 'Service Component', label: 'Service Component (Army, Navy, Air Force, Marines, Space Force)' },
  { value: 'Interagency', label: 'Interagency' },
  { value: 'Other Federal', label: 'Other Federal Agency' }
];

// Supported Echelon / Level of Employment (REQUIRED - Maps to reasoning scope and framing)
export const supportedEchelons = [
  { value: '', label: '-- Select Supported Echelon / Level --' },
  { value: 'National Strategic', label: 'National Strategic' },
  { value: 'Theater Strategic', label: 'Theater Strategic' },
  { value: 'Operational', label: 'Operational' },
  { value: 'Tactical', label: 'Tactical' },
  { value: 'Enterprise', label: 'Enterprise' },
  { value: 'Organizational', label: 'Organizational' },
  { value: 'Team', label: 'Team' }
];

// Mission Function / Warfighting Function (REQUIRED - Maps to functional expertise)
export const missionFunctions = [
  { value: '', label: '-- Select Mission Function / Warfighting Function --' },
  { value: 'Intelligence', label: 'Intelligence' },
  { value: 'Movement and Maneuver', label: 'Movement and Maneuver' },
  { value: 'Fires', label: 'Fires' },
  { value: 'Protection', label: 'Protection' },
  { value: 'Sustainment', label: 'Sustainment' },
  { value: 'Command and Control', label: 'Command and Control' },
  { value: 'Information Operations', label: 'Information Operations' },
  { value: 'Strategic Planning', label: 'Strategic Planning' },
  { value: 'Policy Development', label: 'Policy Development' },
  { value: 'Acquisition & Program Management', label: 'Acquisition & Program Management' },
  { value: 'Research & Development', label: 'Research & Development' },
  { value: 'Training & Education', label: 'Training & Education' },
  { value: 'Multi-Functional', label: 'Multi-Functional' }
];

// Expected Deliverable Types (REQUIRED - Government/DoD Product Formats)
// SYSTEM INTENT: Selected format materially influences agent output structure, tone, formality, 
// reasoning style, evidence presentation, and decision-support framing
export const deliverableTypes = [
  { value: '', label: '-- Select Expected Deliverable Format --' },
  { value: 'Briefing', label: 'Briefing' },
  { value: 'Executive Brief', label: 'Executive Brief' },
  { value: 'Memorandum', label: 'Memorandum / Memo' },
  { value: 'Information Paper', label: 'Information Paper' },
  { value: 'Decision Paper', label: 'Decision Paper' },
  { value: 'Staff Paper', label: 'Staff Paper' },
  { value: 'Intelligence Estimate', label: 'Intelligence Estimate' },
  { value: 'Situation Report', label: 'Situation Report (SITREP)' },
  { value: 'Executive Summary', label: 'Executive Summary' },
  { value: 'Course of Action Comparison', label: 'Course of Action Comparison' },
  { value: 'Risk Assessment', label: 'Risk Assessment' },
  { value: 'Planning Support Product', label: 'Planning Support Product' },
  { value: 'Concept Paper', label: 'Concept Paper' },
  { value: 'White Paper', label: 'White Paper' },
  { value: 'Talking Points', label: 'Talking Points' },
  { value: 'Read Ahead', label: 'Read Ahead' },
  { value: 'Policy Recommendation', label: 'Policy Recommendation' },
  { value: 'Strategy Paper', label: 'Strategy Paper' },
  { value: 'Capability Assessment', label: 'Capability Assessment' },
  { value: 'After Action Review', label: 'After Action Review / AAR Support' },
  { value: 'Research Summary', label: 'Research Summary' },
  { value: 'General', label: 'General (Broader Defense-Oriented Support)' }
];

export const authorityLevels = [
  { value: 'Advisory', label: 'Advisory (Recommends only)' },
  { value: 'Recommender', label: 'Recommender (Suggests with rationale)' },
  { value: 'Decision-Support', label: 'Decision-Support (Provides analysis)' },
  { value: 'Autonomous', label: 'Autonomous (Acts independently)' }
];

export const riskProfiles = [
  { value: 'Conservative', label: 'Conservative (Minimize risk)' },
  { value: 'Balanced', label: 'Balanced (Managed risk)' },
  { value: 'Adaptive', label: 'Adaptive (Context-dependent)' },
  { value: 'Aggressive', label: 'Aggressive (Optimize for impact)' }
];

export const reasoningStyles = [
  'First principles',
  'Systems thinking',
  'Heuristic',
  'Rule-based',
  'Probabilistic',
  'Analytical',
  'Strategic'
];

export const workingModes = [
  'Independent',
  'Human partner',
  'Multi-agent collaborator',
  'Advisory support'
];

export const collaborationRoles = [
  'Leader',
  'Contributor',
  'Reviewer',
  'Specialist partner',
  'Coordinator'
];

export const executionStyles = [
  'Stepwise',
  'Iterative',
  'Outcome-first',
  'Exploratory',
  'Systematic'
];