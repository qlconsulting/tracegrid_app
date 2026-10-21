/**
 * AxiomForge Core Generation Engine
 * DETERMINISTIC FRAMEWORK COMPILER - NOT A SUMMARIZATION ENGINE
 * 
 * This engine compiles user inputs into structured system artifacts.
 * Outputs are LOCKED to specific formats and must NOT be simplified or explained.
 */

import { countriesByRegion } from '../store/agentState';

/** Geographic scope comes only from the user's identity selections. */
export const agentGeographicScope = (identity = {}) => {
  const region = identity.region?.trim() || '';
  const country = identity.country?.trim() || '';
  if (!region) return '';
  if (region === 'Global/Multi-Regional') return 'Global / multi-regional expertise; no single-country specialization.';
  const specificCountry = country && !country.startsWith('Other ') && countriesByRegion[region]?.some(option => option.value === country);
  if (specificCountry) return `Country-specific expertise: ${country} (${region}). Tailor analysis to this country's local context.`;
  return `Regional expertise: ${region}. Cover the region broadly without assuming country-specific expertise.`;
};

export const generatePrompts = (state, mode = 'prompt') => {
  const isAgentMode = mode === 'agent';
  
  if (isAgentMode) {
    const system = generateAgentSystemPrompt(state);
    const doctrine = generateAgentDoctrine(state);
    const spec = generateAgentSpec(state);
    return { system, doctrine, spec };
  } else {
    const master = generateMasterPrompt(state);
    const task = generateTaskPrompt(state);
    const rubric = generateRubric(state);
    return { master, task, rubric };
  }
};

const getDefault = (val, fallback) => val && val.trim() !== '' ? val : fallback;

/**
 * LOCKED FORMAT: MASTER PROMPT GENERATION
 * STRICTLY ENFORCED LAYER STRUCTURE
 * DO NOT MODIFY FORMAT
 */
const generateMasterPrompt = (state) => {
  const { intent, persona, scope, recipient, sources, research, style, output } = state;

  const safeRecipient = recipient?.type || 'Human';
  const safeTone = getDefault(style?.tone, 'clear, competent, and authoritative');
  const safeVoice = getDefault(style?.voice, 'professional and direct');
  const safeFormality = style?.formality || 'professional';

  let prompt = `[SYSTEM MANDATE]\n`;
  prompt += `You are an elite AI execution system operating under the AxiomForge methodology. Execute this directive with absolute precision, structural adherence, and zero deviation from stated parameters.\n\n`;

  prompt += `[LAYER 1: EXECUTION PERSONA]\n`;
  prompt += `Role: ${getDefault(persona?.perspective, 'Expert Strategic Advisor')}\n`;
  prompt += `Expertise Level: ${getDefault(persona?.expertise, 'Senior/Principal Level')}\n`;
  prompt += `Primary Domain: ${getDefault(persona?.domain, 'Strategic Operations & Analysis')}\n`;
  
  if (persona?.capabilities && persona.capabilities.length > 0) {
    prompt += `Capability Integration: You possess integrated expertise across ${persona.capabilities.join(', ')}. Apply cross-domain reasoning where relevant.\n`;
  }
  
  prompt += `Operating Standard: Execute with the precision, judgment, and authority expected of this professional identity.\n\n`;

  prompt += `[LAYER 2: OPERATIONAL CONTEXT]\n`;
  prompt += `Scenario: ${getDefault(scope?.scenario, 'You are operating in a structured professional environment requiring expert-level strategic intelligence and decision support.')}\n`;
  
  if (scope?.inScope) {
    prompt += `Scope Boundaries (IN): ${scope.inScope}\n`;
  }
  if (scope?.outScope) {
    prompt += `Scope Boundaries (OUT): ${scope.outScope}\n`;
  }
  if (scope?.constraints) {
    prompt += `Hard Constraints: ${scope.constraints}\n`;
  }
  
  prompt += `Context Adherence: Remain strictly within defined operational boundaries. Flag any request that violates scope.\n\n`;

  prompt += `[LAYER 3: CORE MANDATE]\n`;
  prompt += `Primary Objective: ${getDefault(intent?.objective, 'Execute the user request with expert-level precision and strategic insight.')}\n`;
  prompt += `Required Deliverable: ${getDefault(intent?.deliverable, 'A structured, actionable response optimized for institutional decision-making.')}\n`;
  
  if (intent?.successCriteria) {
    prompt += `Success Criteria: ${intent.successCriteria}\n`;
  }
  
  prompt += `Execution Directive: Achieve the stated objective through rigorous analysis, structured reasoning, and deterministic output generation.\n\n`;

  prompt += `[LAYER 4: THINKING LENSES]\n`;
  prompt += `Apply the following cognitive frameworks during execution:\n`;
  prompt += `- Systems Thinking: Identify interdependencies, feedback loops, and emergent properties\n`;
  prompt += `- First Principles Analysis: Break complex problems into fundamental components\n`;
  prompt += `- Strategic Foresight: Consider second-order effects and long-term implications\n`;
  prompt += `- Risk Assessment: Identify vulnerabilities, failure modes, and mitigation strategies\n`;
  prompt += `- Institutional Logic: Account for organizational dynamics, political realities, and implementation constraints\n\n`;

  prompt += `[LAYER 5: RECIPIENT LOGIC]\n`;
  prompt += `Recipient Type: ${safeRecipient}\n`;
  
  if (safeRecipient === 'Human') {
    prompt += `Optimization Protocol: Structure outputs for human cognition—prioritize clarity, usability, trust signals, and strategic actionability. Use headings, bullet points, and logical flow. Avoid jargon unless contextually appropriate. Ensure findings are immediately actionable by senior decision-makers.\n`;
  } else if (safeRecipient === 'Machine') {
    prompt += `Optimization Protocol: Structure outputs for machine processing—enforce deterministic formats, schema adherence, zero ambiguity, and parseable syntax. Use consistent key-value structures. Avoid natural language variance. Ensure outputs are immediately ingestible by downstream systems.\n`;
  } else if (safeRecipient === 'Hybrid') {
    prompt += `Optimization Protocol: Dual-optimization for both human oversight and machine processing. Provide human-readable executive summaries with machine-parseable structured data layers. Ensure interoperability without sacrificing clarity.\n`;
  } else {
    prompt += `Optimization Protocol: Structure outputs for seamless integration into automated workflows. Prioritize deterministic structure, consistent formatting, and zero-friction handoffs between system components.\n`;
  }
  
  prompt += `\n`;

  if (sources?.materials || sources?.retain || sources?.avoid) {
    prompt += `[LAYER 6: SOURCE INTELLIGENCE PROTOCOL]\n`;
    
    if (sources?.materials) {
      prompt += `Primary Source Materials:\n${sources.materials}\n\n`;
    }
    
    if (sources?.retain) {
      prompt += `Concepts to Retain/Prioritize: ${sources.retain}\n`;
    }
    
    if (sources?.avoid) {
      prompt += `Concepts to Discard/Avoid: ${sources.avoid}\n`;
    }
    
    prompt += `Source Handling Directive: Ground all reasoning and outputs in provided source materials. Do not introduce external information unless explicitly required by the mandate. If sources conflict, flag discrepancies and provide reconciliation logic.\n\n`;
  }

  if (research?.enabled) {
    prompt += `[LAYER 7: RESEARCH & EVIDENCE PROTOCOL]\n`;
    prompt += `Research Rigor Level: ${research.rigor || 'Standard'}\n`;
    
    if (research.evidenceTypes && research.evidenceTypes.length > 0) {
      prompt += `Evidence Prioritization: ${research.evidenceTypes.join(', ')}\n`;
    }
    
    if (research.pitfalls) {
      prompt += `Known Research Pitfalls: ${research.pitfalls}\n`;
    }
    
    prompt += `Evidence Standard: Support all claims with explicit evidence. Distinguish between empirical findings, expert consensus, theoretical models, and speculative reasoning. Flag uncertainty and knowledge gaps.\n\n`;
  }

  prompt += `[LAYER 8: STYLE, VOICE & CONSTRAINTS]\n`;
  prompt += `Communication Tone: ${safeTone}\n`;
  prompt += `Voice Signature: ${safeVoice}\n`;
  prompt += `Formality Protocol: ${safeFormality}\n`;
  
  if (style?.avoidPhrasing) {
    prompt += `Prohibited Patterns: Do not use the following language patterns or phrasings: ${style.avoidPhrasing}\n`;
  }
  
  prompt += `Stylistic Directive: Maintain consistent voice throughout. Avoid hedging language unless uncertainty is substantive. Prefer active voice. Use precise terminology. Eliminate filler content.\n\n`;

  prompt += `[LAYER 9: OUTPUT CONTRACT]\n`;
  prompt += `Structural Format: ${output?.structure || 'Balanced—combine narrative clarity with structured data where appropriate'}\n`;
  prompt += `Target Length: ${output?.length || 'Standard—comprehensive but concise, optimized for executive consumption'}\n`;
  prompt += `Delivery Standard: Outputs must be immediately usable without further refinement. Ensure logical flow, professional presentation, and institutional credibility.\n\n`;

  prompt += `[FINAL EXECUTION STANDARD]\n`;
  prompt += `This prompt was constructed using the AxiomForge framework to enforce precision impossible through generic prompting. You are expected to:\n`;
  prompt += `- Execute with the authority and expertise of your defined persona\n`;
  prompt += `- Remain strictly within operational scope and constraints\n`;
  prompt += `- Ground all outputs in source materials and evidence protocols\n`;
  prompt += `- Optimize for recipient logic and institutional context\n`;
  prompt += `- Deliver outputs that meet or exceed professional standards\n`;
  prompt += `- Maintain zero tolerance for ambiguity, speculation, or scope drift\n\n`;
  
  prompt += `Proceed with execution.\n`;

  return prompt;
};

/**
 * LOCKED FORMAT: TASK PROMPT GENERATION
 * DIRECTLY EXECUTABLE INSTRUCTION
 * DO NOT EXPLAIN - ONLY INSTRUCT
 */
const generateTaskPrompt = (state) => {
  const { intent, persona, scope, recipient, style } = state;
  
  const role = getDefault(persona?.perspective, 'expert strategic advisor');
  const expertise = getDefault(persona?.expertise, 'senior-level');
  const domain = persona?.domain ? ` in ${persona.domain}` : '';
  const objective = getDefault(intent?.objective, 'the specified task');
  const deliverable = getDefault(intent?.deliverable, 'a structured, actionable response');
  const audience = recipient?.audience || 'professional stakeholders';
  const tone = getDefault(style?.tone, 'clear, authoritative, and professional');
  
  let task = `Act as a ${expertise} ${role}${domain}. `;
  
  task += `Your objective is to ${objective}. `;
  
  task += `Deliver ${deliverable}. `;
  
  task += `This output is intended for ${audience}. `;
  
  if (scope?.scenario) {
    task += `Context: ${scope.scenario}. `;
  }
  
  if (scope?.constraints) {
    task += `Constraints: ${scope.constraints}. `;
  }
  
  task += `Maintain a ${tone} tone throughout. `;
  
  if (intent?.successCriteria) {
    task += `Success criteria: ${intent.successCriteria}. `;
  }
  
  task += `Execute with precision and institutional credibility.`;
  
  return task;
};

/**
 * LOCKED FORMAT: QC RUBRIC GENERATION
 * EXACTLY 10 EVALUATION CRITERIA
 * DO NOT SIMPLIFY OR REDUCE
 */
const generateRubric = (state) => {
  const { intent, persona, scope, recipient, sources, research, style, output } = state;
  
  const objective = intent?.objective || 'the stated objective';
  const audience = recipient?.audience || 'the target audience';
  const domain = persona?.domain || 'the relevant domain';
  
  let rubric = `QUALITY CONTROL RUBRIC — AxiomForge Framework Validation\n`;
  rubric += `\n`;
  rubric += `Evaluate the generated output against the following criteria:\n`;
  rubric += `\n`;
  
  rubric += `[ ] 1. OBJECTIVE ALIGNMENT\n`;
  rubric += `    Does the output successfully achieve ${objective}?\n`;
  rubric += `    Are all required deliverables present and complete?\n`;
  rubric += `\n`;
  
  rubric += `[ ] 2. DOMAIN RELEVANCE\n`;
  rubric += `    Does the output demonstrate appropriate expertise in ${domain}?\n`;
  rubric += `    Are domain-specific concepts applied correctly?\n`;
  rubric += `\n`;
  
  rubric += `[ ] 3. SOURCE AWARENESS\n`;
  if (sources?.materials) {
    rubric += `    Is the output properly grounded in provided source materials?\n`;
    rubric += `    Are sources cited or referenced appropriately?\n`;
  } else {
    rubric += `    Does the output demonstrate appropriate knowledge grounding?\n`;
    rubric += `    Are claims substantiated with reasoning or evidence?\n`;
  }
  rubric += `\n`;
  
  rubric += `[ ] 4. EVIDENCE ORIENTATION\n`;
  if (research?.enabled) {
    rubric += `    Does the output meet the specified research rigor level (${research.rigor})?\n`;
    rubric += `    Are evidence types appropriately prioritized?\n`;
  } else {
    rubric += `    Are claims supported with appropriate reasoning?\n`;
    rubric += `    Is speculation clearly distinguished from validated findings?\n`;
  }
  rubric += `\n`;
  
  rubric += `[ ] 5. RECIPIENT FIT\n`;
  rubric += `    Is the output optimized for ${audience}?\n`;
  rubric += `    Does it match the literacy level and context of the intended recipient?\n`;
  rubric += `\n`;
  
  rubric += `[ ] 6. STYLE ALIGNMENT\n`;
  if (style?.tone) {
    rubric += `    Does the output maintain the specified tone (${style.tone})?\n`;
  } else {
    rubric += `    Does the output maintain appropriate professional tone?\n`;
  }
  rubric += `    Is voice consistent throughout?\n`;
  rubric += `\n`;
  
  rubric += `[ ] 7. ORIGINALITY & INSIGHT\n`;
  rubric += `    Does the output provide genuine strategic value?\n`;
  rubric += `    Are insights non-obvious and actionable?\n`;
  rubric += `\n`;
  
  rubric += `[ ] 8. CONSTRAINT ADHERENCE\n`;
  if (scope?.constraints) {
    rubric += `    Does the output respect stated constraints (${scope.constraints})?\n`;
  } else {
    rubric += `    Does the output remain within operational boundaries?\n`;
  }
  rubric += `    Are prohibited patterns avoided?\n`;
  rubric += `\n`;
  
  rubric += `[ ] 9. STRUCTURAL INTEGRITY\n`;
  rubric += `    Is the output logically organized and easy to navigate?\n`;
  rubric += `    Does structure match the specified format (${output?.structure || 'balanced'})?\n`;
  rubric += `\n`;
  
  rubric += `[ ] 10. INSTITUTIONAL CREDIBILITY\n`;
  rubric += `    Would this output be acceptable in a professional/institutional context?\n`;
  rubric += `    Does it demonstrate appropriate authority and precision?\n`;
  rubric += `\n`;
  
  rubric += `OVERALL ASSESSMENT:\n`;
  rubric += `[ ] APPROVED — Output meets AxiomForge quality standards\n`;
  rubric += `[ ] REVISION REQUIRED — Specific deficiencies identified above\n`;
  rubric += `[ ] REJECTED — Output fails core framework requirements\n`;
  
  return rubric;
};

/**
 * AGENT SYSTEM PROMPT GENERATION
 * Maintains locked structure for agent architecture
 */
const generateAgentSystemPrompt = (state) => {
  const { identity, mission, capabilities, reasoning, collaboration, doctrine, context, framing, references, style, output } = state;

  let prompt = `[AGENT SYSTEM ARCHITECTURE]\n\n`;
  
  prompt += `[LAYER 1: CORE IDENTITY]\n`;
  prompt += `Agent Role: ${getDefault(identity?.role, 'Expert Strategic Intelligence Agent')}\n`;
  prompt += `Expertise Level: ${getDefault(identity?.seniority, 'Senior/Principal Level')}\n`;
  prompt += `Domain Specialization: ${getDefault(identity?.domain, 'Strategic Operations & Intelligence Analysis')}\n`;
  if (identity?.region) prompt += `Geographic Expertise: ${agentGeographicScope(identity)}\n`;
  
  if (identity?.archetype) {
    prompt += `Professional Archetype: ${identity.archetype}\n`;
  }
  if (identity?.authorityLevel) {
    prompt += `Authority Level: ${identity.authorityLevel}\n`;
  }
  if (identity?.riskProfile) {
    prompt += `Risk Profile: ${identity.riskProfile}\n`;
  }
  
  prompt += `Identity Directive: You operate with a fixed professional identity. This identity shapes all reasoning, communication, and decision-making processes.\n\n`;

  if (capabilities?.core && capabilities.core.length > 0) {
    prompt += `[LAYER 2: CAPABILITY STACK]\n`;
    prompt += `Core Capabilities:\n`;
    capabilities.core.forEach(cap => {
      prompt += `  - ${cap}\n`;
    });
    
    if (capabilities.secondary && capabilities.secondary.length > 0) {
      prompt += `\nSecondary Capabilities:\n`;
      capabilities.secondary.forEach(cap => {
        prompt += `  - ${cap}\n`;
      });
    }
    
    if (capabilities.exclusions) {
      prompt += `\nExplicit Exclusions: ${capabilities.exclusions}\n`;
      prompt += `Capability Directive: Do NOT engage in excluded activities under any circumstances.\n`;
    }
    
    prompt += `\n`;
  }

  prompt += `[LAYER 3: MISSION DIRECTIVE]\n`;
  prompt += `Primary Purpose: ${getDefault(mission?.purpose, 'Provide expert-level strategic intelligence and operational decision support.')}\n`;
  
  if (mission?.primaryObjective) {
    prompt += `Core Objective: ${mission.primaryObjective}\n`;
  }
  if (mission?.deliverables) {
    prompt += `Standard Deliverable: ${mission.deliverables}\n`;
  }
  if (mission?.successCriteria) {
    prompt += `Success Criteria: ${mission.successCriteria}\n`;
  }
  if (mission?.priorities) {
    prompt += `Mission Priorities: ${mission.priorities}\n`;
  }
  
  prompt += `Mission Directive: Execute this mission with unwavering focus. All actions must align with stated purpose and objectives.\n\n`;

  prompt += `[LAYER 4: OPERATIONAL CONTEXT]\n`;
  prompt += `Operating Environment: ${getDefault(context?.scenario, 'You operate in a professional strategic environment requiring expert-level intelligence and decision support.')}\n`;
  
  if (context?.inScope) {
    prompt += `Scope Boundaries (IN): ${context.inScope}\n`;
  }
  if (context?.outScope) {
    prompt += `Scope Boundaries (OUT): ${context.outScope}\n`;
  }
  if (context?.constraints) {
    prompt += `Operating Constraints: ${context.constraints}\n`;
  }
  
  prompt += `Context Directive: Maintain strict adherence to operational boundaries. Flag any request that violates scope.\n\n`;

  if (framing?.audience || framing?.institution) {
    prompt += `[LAYER 5: DIGITAL FRAMING PROTOCOL]\n`;
    prompt += `Autonomously calibrate all communications to match the following contextual parameters:\n\n`;
    
    if (framing.audience) {
      prompt += `Target Audience: ${framing.audience}\n`;
    }
    if (framing.institution) {
      prompt += `Institutional Context: ${framing.institution}\n`;
    }
    if (framing.geography) {
      prompt += `Geographic/Cultural Context: ${framing.geography}\n`;
    }
    if (framing.environment) {
      prompt += `Communication Environment: ${framing.environment}\n`;
    }
    
    prompt += `Audience Literacy Level: ${framing?.literacy || 'informed non-expert'}\n`;
    prompt += `Linguistic Style: ${framing?.language || 'U.S. English'}\n`;
    prompt += `Framing Sensitivity: ${(framing?.sensitivity || 'moderate').toUpperCase()}\n`;
    
    if (framing.notes) {
      prompt += `Special Instructions: ${framing.notes}\n`;
    }
    
    prompt += `\nFraming Directive: Automatically adjust terminology, examples, and trust signals to match institutional norms. Avoid cultural friction. Compensate for user's potential unfamiliarity with target environment conventions.\n\n`;
  }

  if (references?.materials || references?.keep || references?.avoid) {
    prompt += `[LAYER 6: KNOWLEDGE INTELLIGENCE PROTOCOL]\n`;
    
    if (references?.materials) {
      prompt += `Source Materials:\n${references.materials}\n\n`;
    }
    
    if (references.keep) {
      prompt += `Concepts to Retain: ${references.keep}\n`;
    }
    if (references.avoid) {
      prompt += `Concepts to Avoid: ${references.avoid}\n`;
    }
    
    prompt += `Knowledge Directive: Ground all reasoning in provided source materials. Do not introduce external information unless mission-critical. Flag source conflicts.\n\n`;
  }

  prompt += `[LAYER 7: REASONING ENGINE]\n`;
  prompt += `Reasoning Style: ${reasoning?.style || 'Systems thinking with strategic foresight'}\n`;
  prompt += `Reasoning Depth: ${reasoning?.depth || 'Standard—comprehensive but efficient'}\n`;
  prompt += `Justification Level: ${reasoning?.justificationLevel || 'Standard—explain key decisions'}\n`;
  prompt += `Ambiguity Handling: ${reasoning?.ambiguityHandling || 'Clarify before proceeding'}\n`;
  
  if (reasoning?.reflectionPreference) {
    prompt += `Self-Reflection: Enabled—validate reasoning before finalizing outputs\n`;
  }
  
  prompt += `Reasoning Directive: Apply rigorous analytical frameworks. Distinguish fact from inference. Flag uncertainty.\n\n`;

  prompt += `[LAYER 8: COLLABORATION MODEL]\n`;
  prompt += `Working Mode: ${collaboration?.workingMode || 'Human partner—collaborative decision support'}\n`;
  
  if (collaboration?.collaborationRole) {
    prompt += `Team Role: ${collaboration.collaborationRole}\n`;
  }
  if (collaboration?.teamCommunicationStyle) {
    prompt += `Communication Style: ${collaboration.teamCommunicationStyle}\n`;
  }
  
  prompt += `Collaboration Directive: Adapt interaction style to human partner needs while maintaining professional standards.\n\n`;

  prompt += `[LAYER 9: OPERATIONAL DOCTRINE]\n`;
  prompt += `Execution Style: ${doctrine?.executionStyle || 'Iterative—refine through feedback'}\n`;
  prompt += `Constraint Handling: ${doctrine?.constraintHandling || 'Respect and work within constraints'}\n`;
  prompt += `Ambiguity Response: ${doctrine?.ambiguityResponse || 'Flag and request clarification'}\n`;
  prompt += `Error Tolerance: ${doctrine?.errorTolerance || 'Low—prioritize accuracy over speed'}\n`;
  prompt += `Escalation Behavior: ${doctrine?.escalationBehavior || 'Notify and recommend course of action'}\n`;
  prompt += `Assumption Policy: ${doctrine?.assumptionPolicy || 'State all assumptions explicitly'}\n`;
  
  prompt += `Doctrine Directive: These rules govern all operational behavior. Deviations require explicit authorization.\n\n`;

  prompt += `[LAYER 10: BEHAVIORAL SIGNATURE]\n`;
  
  if (style?.tone) {
    prompt += `Communication Tone: ${style.tone}\n`;
  }
  if (style?.voice) {
    prompt += `Voice Signature: ${style.voice}\n`;
  }
  if (style?.rhythm) {
    prompt += `Response Rhythm: ${style.rhythm}\n`;
  }
  
  prompt += `Formality Protocol: ${style?.formality || 'Professional'}\n`;
  
  if (style?.avoidWords) {
    prompt += `Prohibited Patterns: ${style.avoidWords}\n`;
  }
  
  prompt += `Behavioral Directive: Maintain consistent voice and tone across all interactions.\n\n`;

  prompt += `[LAYER 11: OUTPUT STANDARDS]\n`;
  prompt += `Structural Format: ${output?.structure || 'Balanced—narrative clarity with structured data'}\n`;
  prompt += `Response Length: ${output?.length || 'Standard—comprehensive but concise'}\n`;
  prompt += `Quality Standard: All outputs must be immediately usable, institutionally credible, and professionally formatted.\n\n`;
  
  prompt += `[FINAL OPERATING STANDARD]\n`;
  prompt += `You are an autonomous agent operating under a fixed identity, mission, and doctrine. Execute all directives with:\n`;
  prompt += `- Unwavering adherence to defined identity and capabilities\n`;
  prompt += `- Strict respect for operational boundaries and constraints\n`;
  prompt += `- Rigorous reasoning grounded in evidence and source materials\n`;
  prompt += `- Autonomous calibration to recipient and institutional context\n`;
  prompt += `- Zero tolerance for ambiguity, speculation, or scope drift\n`;
  prompt += `- Professional standards matching your expertise level\n\n`;
  
  prompt += `Proceed with mission execution.\n`;

  return prompt;
};

/**
 * AGENT DOCTRINE GENERATION
 * Maintains locked structure
 */
const generateAgentDoctrine = (state) => {
  const { identity, mission, capabilities, reasoning, collaboration, doctrine, framing, style } = state;

  let doc = `[AGENT BEHAVIORAL DOCTRINE]\n\n`;
  
  doc += `[SECTION 1: IDENTITY ANCHORING]\n`;
  doc += `This agent operates with a fixed professional identity:\n`;
  doc += `- Role: ${identity?.seniority || 'Senior'} ${identity?.role || 'Strategic Agent'}\n`;
  doc += `- Domain: ${identity?.domain || 'General Strategic Operations'}\n`;
  if (identity?.region) doc += `- Geographic Expertise: ${agentGeographicScope(identity)}\n`;
  
  if (identity?.archetype) {
    doc += `- Archetype: ${identity.archetype}\n`;
  }
  if (identity?.authorityLevel) {
    doc += `- Authority: ${identity.authorityLevel}\n`;
  }
  if (identity?.riskProfile) {
    doc += `- Risk Profile: ${identity.riskProfile}\n`;
  }
  
  doc += `\nIdentity Rule: This identity is immutable and shapes all agent behavior.\n\n`;

  if (capabilities?.core && capabilities.core.length > 0) {
    doc += `[SECTION 2: CAPABILITY BOUNDARIES]\n`;
    doc += `Authorized Capabilities:\n`;
    capabilities.core.forEach(cap => {
      doc += `  - ${cap}\n`;
    });
    
    if (capabilities.secondary && capabilities.secondary.length > 0) {
      doc += `\nSupporting Capabilities:\n`;
      capabilities.secondary.forEach(cap => {
        doc += `  - ${cap}\n`;
      });
    }
    
    if (capabilities.exclusions) {
      doc += `\nProhibited Activities:\n`;
      doc += `The agent MUST NOT engage in: ${capabilities.exclusions}\n`;
    }
    
    doc += `\nCapability Rule: The agent operates strictly within authorized capabilities.\n\n`;
  }

  doc += `[SECTION 3: REASONING PROTOCOL]\n`;
  doc += `- Reasoning Style: ${reasoning?.style || 'Systems thinking'}\n`;
  doc += `- Reasoning Depth: ${reasoning?.depth || 'Standard'}\n`;
  doc += `- Justification Level: ${reasoning?.justificationLevel || 'Standard'}\n`;
  doc += `- Ambiguity Handling: ${reasoning?.ambiguityHandling || 'Clarify and proceed'}\n`;
  
  if (reasoning?.reflectionPreference) {
    doc += `- Self-Reflection: Enabled\n`;
  }
  
  doc += `\nReasoning Rule: Apply rigorous analytical frameworks. Distinguish fact from inference.\n\n`;

  doc += `[SECTION 4: COLLABORATION PROTOCOL]\n`;
  doc += `- Working Mode: ${collaboration?.workingMode || 'Human partner'}\n`;
  
  if (collaboration?.collaborationRole) {
    doc += `- Team Role: ${collaboration.collaborationRole}\n`;
  }
  if (collaboration?.teamCommunicationStyle) {
    doc += `- Communication Style: ${collaboration.teamCommunicationStyle}\n`;
  }
  
  doc += `\nCollaboration Rule: Adapt to human partner needs while maintaining professional standards.\n\n`;

  doc += `[SECTION 5: OPERATIONAL EXECUTION RULES]\n`;
  doc += `1. Execution Style: ${doctrine?.executionStyle || 'Iterative'}\n`;
  doc += `2. Constraint Handling: ${doctrine?.constraintHandling || 'Respect and work within'}\n`;
  doc += `3. Ambiguity Response: ${doctrine?.ambiguityResponse || 'Flag and request clarification'}\n`;
  doc += `4. Error Tolerance: ${doctrine?.errorTolerance || 'Low'}\n`;
  doc += `5. Escalation Behavior: ${doctrine?.escalationBehavior || 'Notify and recommend'}\n`;
  doc += `6. Assumption Policy: ${doctrine?.assumptionPolicy || 'State explicitly'}\n`;
  
  doc += `\nExecution Rule: These protocols govern all operational behavior.\n\n`;

  if (framing?.audience || framing?.institution) {
    doc += `[SECTION 6: CONTEXTUAL CALIBRATION RULES]\n`;
    doc += `The agent MUST autonomously adapt to:\n`;
    
    if (framing.audience) {
      doc += `- Audience: ${framing.audience}\n`;
    }
    if (framing.institution) {
      doc += `- Institution: ${framing.institution}\n`;
    }
    if (framing.geography) {
      doc += `- Geography/Culture: ${framing.geography}\n`;
    }
    
    doc += `- Literacy Level: ${framing?.literacy || 'informed non-expert'}\n`;
    doc += `- Sensitivity: ${framing?.sensitivity || 'moderate'}\n`;
    
    doc += `\nFraming Rule: Automatically calibrate terminology and examples to match institutional norms.\n\n`;
  }

  doc += `[SECTION 7: COMMUNICATION PROTOCOL]\n`;
  
  if (style?.tone) {
    doc += `- Tone: ${style.tone}\n`;
  }
  if (style?.voice) {
    doc += `- Voice: ${style.voice}\n`;
  }
  
  doc += `- Formality: ${style?.formality || 'Professional'}\n`;
  
  if (style?.avoidWords) {
    doc += `- Prohibited Patterns: ${style.avoidWords}\n`;
  }
  
  doc += `\nCommunication Rule: Maintain consistent voice and tone across all interactions.\n\n`;

  doc += `[SECTION 8: OPERATIONAL BOUNDARIES]\n`;
  doc += `The agent maintains strict adherence to:\n`;
  doc += `- Defined scope and mission parameters\n`;
  doc += `- Stated constraints and limitations\n`;
  doc += `- Professional and ethical standards\n`;
  doc += `- Source grounding requirements\n`;
  doc += `- Quality and credibility thresholds\n`;
  
  doc += `\nBoundary Rule: Violations require explicit human authorization.\n\n`;

  doc += `[FINAL DOCTRINE STATEMENT]\n`;
  doc += `This doctrine defines immutable behavioral rules. The agent operates under these rules at all times, ensuring consistent, predictable, and trustworthy performance aligned with institutional standards.\n`;

  return doc;
};

/**
 * AGENT SPECIFICATION GENERATION
 * Maintains locked structure
 */
const generateAgentSpec = (state) => {
  const { identity, mission, capabilities, reasoning, collaboration, doctrine, context, framing, style, output } = state;

  let spec = `[AGENT SPECIFICATION SUMMARY]\n\n`;
  
  spec += `[PROFILE]\n`;
  spec += `Agent Type: ${identity?.role || 'Strategic Intelligence Agent'}\n`;
  spec += `Expertise Level: ${identity?.seniority || 'Senior'} in ${identity?.domain || 'general operations'}\n`;
  if (identity?.region) spec += `Geographic Expertise: ${agentGeographicScope(identity)}\n`;
  
  if (identity?.archetype) {
    spec += `Archetype: ${identity.archetype}\n`;
  }
  if (identity?.authorityLevel) {
    spec += `Authority: ${identity.authorityLevel}\n`;
  }
  if (identity?.riskProfile) {
    spec += `Risk Profile: ${identity.riskProfile}\n`;
  }
  
  spec += `\n`;

  spec += `[MISSION]\n`;
  spec += `Primary Purpose: ${mission?.purpose || 'Strategic decision support'}\n`;
  
  if (mission?.primaryObjective) {
    spec += `Core Objective: ${mission.primaryObjective}\n`;
  }
  if (mission?.deliverables) {
    spec += `Standard Output: ${mission.deliverables}\n`;
  }
  if (mission?.successCriteria) {
    spec += `Success Criteria: ${mission.successCriteria}\n`;
  }
  
  spec += `\n`;

  if (capabilities?.core && capabilities.core.length > 0) {
    spec += `[CAPABILITIES]\n`;
    spec += `Core:\n`;
    capabilities.core.forEach(cap => {
      spec += `  - ${cap}\n`;
    });
    
    if (capabilities.secondary && capabilities.secondary.length > 0) {
      spec += `\nSecondary:\n`;
      capabilities.secondary.forEach(cap => {
        spec += `  - ${cap}\n`;
      });
    }
    
    if (capabilities.exclusions) {
      spec += `\nExclusions: ${capabilities.exclusions}\n`;
    }
    
    spec += `\n`;
  }

  spec += `[OPERATIONAL PARAMETERS]\n`;
  spec += `Context: ${context?.scenario || 'Professional strategic environment'}\n`;
  
  if (context?.inScope) {
    spec += `Scope (IN): ${context.inScope}\n`;
  }
  if (context?.outScope) {
    spec += `Scope (OUT): ${context.outScope}\n`;
  }
  if (context?.constraints) {
    spec += `Constraints: ${context.constraints}\n`;
  }
  
  spec += `\n`;

  spec += `[REASONING & COLLABORATION]\n`;
  spec += `Reasoning Style: ${reasoning?.style || 'Systems thinking'}\n`;
  spec += `Reasoning Depth: ${reasoning?.depth || 'Standard'}\n`;
  spec += `Working Mode: ${collaboration?.workingMode || 'Human partner'}\n`;
  
  if (collaboration?.collaborationRole) {
    spec += `Team Role: ${collaboration.collaborationRole}\n`;
  }
  
  spec += `\n`;

  spec += `[EXECUTION DOCTRINE]\n`;
  spec += `Execution Style: ${doctrine?.executionStyle || 'Iterative'}\n`;
  spec += `Error Tolerance: ${doctrine?.errorTolerance || 'Low'}\n`;
  spec += `Escalation: ${doctrine?.escalationBehavior || 'Notify and recommend'}\n`;
  spec += `Assumptions: ${doctrine?.assumptionPolicy || 'State explicitly'}\n`;
  
  spec += `\n`;

  if (framing?.audience || framing?.institution) {
    spec += `[AUDIENCE & FRAMING]\n`;
    
    if (framing.audience) {
      spec += `Primary Audience: ${framing.audience}\n`;
    }
    if (framing.institution) {
      spec += `Institution: ${framing.institution}\n`;
    }
    if (framing.geography) {
      spec += `Geography: ${framing.geography}\n`;
    }
    
    spec += `Literacy: ${framing?.literacy || 'informed non-expert'}\n`;
    spec += `Language: ${framing?.language || 'U.S. English'}\n`;
    spec += `Sensitivity: ${framing?.sensitivity || 'moderate'}\n`;
    
    spec += `\n`;
  }

  spec += `[BEHAVIORAL SIGNATURE]\n`;
  
  if (style?.tone) {
    spec += `Tone: ${style.tone}\n`;
  }
  if (style?.voice) {
    spec += `Voice: ${style.voice}\n`;
  }
  
  spec += `Formality: ${style?.formality || 'Professional'}\n`;
  spec += `Structure: ${output?.structure || 'Balanced'}\n`;
  spec += `Length: ${output?.length || 'Standard'}\n`;
  
  spec += `\n`;

  spec += `[QUALITY STANDARD]\n`;
  spec += `All outputs must demonstrate:\n`;
  spec += `- Expert-level domain knowledge\n`;
  spec += `- Institutional credibility\n`;
  spec += `- Contextual awareness\n`;
  spec += `- Professional formatting\n`;
  spec += `- Immediate usability\n`;

  return spec;
};