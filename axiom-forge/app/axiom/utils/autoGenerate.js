// AUTO-GENERATION AUTHORITY-ALIGNED OPTIMIZATION SYSTEM (REFINED HARD LOGIC)
// Generates content using DELIVERABLE CLASSIFICATION, GOVERNING FRAMEWORK IDENTIFICATION, and MULTI-SOURCE VALIDATION

/**
 * LOCKED HARD LOGIC (REFINED):
 * - All auto-generation MUST reference foundational inputs as PRIMARY SOURCE OF TRUTH
 * - System must CLASSIFY the deliverable type and identify governing framework
 * - Must determine most authoritative source base (U.S. doctrinal default)
 * - Must OPTIMIZE option selections for best final output quality
 * - Must cross-reference multiple credible sources to reduce hallucination risk
 * - ALL fields in a section must be auto-filled (required + optional)
 * - Never generate in isolation - always optimize for intent
 * - Maintain absolute consistency across sections
 * 
 * NEW: DELIVERABLE SUBTYPE INTELLIGENCE LAYER
 * - System must infer deliverable subtypes based on contextual signals
 * - Subtype inference uses: Mission Purpose, Primary Objective, Domain, Echelon, Function, Department
 * - Subtype materially influences: structure, headers, detail level, tone, recommendations, rigor, formatting
 * - Subtype inference is INVISIBLE to user - operates as internal optimization layer
 */

/**
 * Auto-generate content for a specific section
 * Uses INTENT-DRIVEN OPTIMIZATION and AUTHORITATIVE SOURCE ALIGNMENT
 */
export const autoGenerateSection = (sectionName, formData, mode = 'prompt') => {
  if (mode === 'agent') {
    return autoGenerateAgentSection(sectionName, formData);
  } else {
    return autoGeneratePromptSection(sectionName, formData);
  }
};

/**
 * Auto-generate Prompt Generator sections
 * AUTHORITY-ALIGNED OPTIMIZATION: Classify deliverable → Identify governing framework → Optimize selections
 */
const autoGeneratePromptSection = (sectionName, formData) => {
  // Extract foundational context (PRIMARY SOURCE OF TRUTH)
  const foundational = {
    objective: formData.intent?.objective || '',
    deliverable: formData.intent?.deliverable || '',
    helper: formData.intent?.helper || '',
    successCriteria: formData.intent?.successCriteria || '',
    // Accumulated context from prior steps
    persona: formData.persona?.perspective || '',
    domain: formData.persona?.domain || '',
    expertise: formData.persona?.expertise || '',
    scenario: formData.scope?.scenario || '',
    recipientType: formData.recipient?.type || '',
    sources: formData.sources?.materials || '',
    urls: formData.sources?.urls || ''
  };

  // DELIVERABLE CLASSIFICATION (CRITICAL FOR OPTIMIZATION)
  const deliverableClass = classifyDeliverable(foundational.objective, foundational.deliverable);
  
  // GOVERNING FRAMEWORK IDENTIFICATION
  const governingFramework = identifyGoverningFramework(deliverableClass, foundational.objective, foundational.domain);

  switch (sectionName) {
    case 'persona':
      return {
        perspective: inferPersonaOptimized(deliverableClass, governingFramework, foundational.objective, foundational.deliverable, foundational.helper),
        expertise: inferExpertiseLevelOptimized(deliverableClass, governingFramework),
        domain: inferDomainOptimized(deliverableClass, governingFramework, foundational.objective, foundational.deliverable),
        capabilities: inferCapabilitiesOptimized(deliverableClass, governingFramework, foundational.objective, foundational.deliverable),
        seniority: inferSeniorityOptimized(deliverableClass, governingFramework),
        workingStyle: inferWorkingStyleOptimized(deliverableClass, governingFramework)
      };

    case 'scope':
      return {
        scenario: inferScenarioOptimized(deliverableClass, governingFramework, foundational),
        inScope: inferScopeOptimized(deliverableClass, governingFramework, foundational, true),
        outScope: inferScopeOptimized(deliverableClass, governingFramework, foundational, false),
        constraints: inferConstraintsOptimized(deliverableClass, governingFramework, foundational),
        assumptions: inferAssumptionsOptimized(deliverableClass, governingFramework),
        boundaries: inferBoundariesOptimized(deliverableClass, governingFramework)
      };

    case 'recipient':
      return {
        type: inferRecipientTypeOptimized(deliverableClass, governingFramework),
        audience: inferAudienceOptimized(deliverableClass, governingFramework, foundational),
        literacy: inferLiteracyLevelOptimized(deliverableClass, governingFramework),
        environment: inferEnvironmentOptimized(deliverableClass, governingFramework),
        expectations: inferRecipientExpectationsOptimized(deliverableClass, governingFramework),
        technicalLevel: inferTechnicalLevelOptimized(deliverableClass, governingFramework)
      };

    case 'sources':
      return {
        materials: inferSourceMaterialsOptimized(deliverableClass, governingFramework, foundational),
        urls: '',
        retain: inferRetainConceptsOptimized(deliverableClass, governingFramework),
        avoid: inferAvoidConceptsOptimized(deliverableClass, governingFramework),
        authorityPreference: inferAuthorityPreferenceOptimized(governingFramework),
        sourceTypes: inferSourceTypesOptimized(deliverableClass, governingFramework)
      };

    case 'research':
      return {
        enabled: shouldEnableResearchOptimized(deliverableClass, governingFramework),
        rigor: inferResearchRigorOptimized(deliverableClass, governingFramework),
        evidenceTypes: inferEvidenceTypesOptimized(deliverableClass, governingFramework),
        pitfalls: inferResearchPitfallsOptimized(governingFramework),
        validationApproach: 'Multi-source cross-reference validation using authoritative sources',
        sourceHierarchy: governingFramework.sourceHierarchy
      };

    case 'style':
      return {
        tone: inferToneOptimized(deliverableClass, governingFramework),
        voice: inferVoiceOptimized(deliverableClass, governingFramework, foundational.expertise),
        formality: inferFormalityOptimized(deliverableClass, governingFramework),
        avoidPhrasing: inferAvoidPhrasingOptimized(deliverableClass, governingFramework),
        compressionLevel: inferCompressionLevelOptimized(deliverableClass),
        technicalDensity: inferTechnicalDensityOptimized(deliverableClass, governingFramework),
        clarityPreference: 'Precision over brevity'
      };

    case 'output':
      return {
        promptType: 'master',
        density: inferDensityOptimized(deliverableClass),
        structure: inferStructureOptimized(deliverableClass, governingFramework),
        length: inferLengthOptimized(deliverableClass),
        includeExplanation: false,
        includeQC: true,
        outputFormat: inferOutputFormatOptimized(deliverableClass, governingFramework),
        validationCriteria: inferValidationCriteriaOptimized(deliverableClass, governingFramework)
      };

    default:
      return {};
  }
};

/**
 * Auto-generate Agent Generator sections
 * AUTHORITY-ALIGNED OPTIMIZATION: Classify role → Identify governing framework → Optimize selections
 * NEW: Includes DELIVERABLE SUBTYPE INTELLIGENCE for Mission Directive
 */
const autoGenerateAgentSection = (sectionName, formData) => {
  // Extract foundational context (PRIMARY SOURCE OF TRUTH)
  const foundational = {
    role: formData.identity?.role || '',
    domain: formData.identity?.domain || '',
    seniority: formData.identity?.seniority || '',
    archetype: formData.identity?.archetype || '',
    operationalAuthority: formData.identity?.operationalAuthority || '',
    region: formData.identity?.region || '',
    country: formData.identity?.country || '',
    // Accumulated context from prior steps
    purpose: formData.mission?.purpose || '',
    objective: formData.mission?.primaryObjective || '',
    deliverableType: formData.mission?.deliverableType || '',
    domainOfOperation: formData.mission?.domainOfOperation || '',
    departmentParent: formData.mission?.departmentParent || '',
    supportedEchelon: formData.mission?.supportedEchelon || '',
    missionFunction: formData.mission?.missionFunction || '',
    coreCapabilities: formData.capabilities?.core || []
  };

  // ROLE CLASSIFICATION (CRITICAL FOR OPTIMIZATION)
  const roleClass = classifyAgentRole(foundational.role, foundational.domain, foundational.seniority);
  
  // GOVERNING FRAMEWORK IDENTIFICATION
  const governingFramework = identifyAgentGoverningFramework(roleClass, foundational.domain);

  // DELIVERABLE SUBTYPE INTELLIGENCE (NEW - INVISIBLE TO USER)
  const deliverableSubtype = inferDeliverableSubtype(
    foundational.deliverableType,
    foundational.purpose,
    foundational.objective,
    foundational.supportedEchelon,
    foundational.missionFunction,
    foundational.departmentParent,
    foundational.domainOfOperation
  );

  switch (sectionName) {
    case 'mission':
      return {
        domainOfOperation: inferDomainOfOperationOptimized(roleClass, governingFramework, foundational),
        departmentParent: inferDepartmentParentOptimized(roleClass, governingFramework, foundational),
        supportedEchelon: inferSupportedEchelonOptimized(roleClass, governingFramework, foundational),
        missionFunction: inferMissionFunctionOptimized(roleClass, governingFramework, foundational),
        purpose: inferAgentPurposeOptimized(roleClass, governingFramework, foundational, deliverableSubtype),
        primaryObjective: inferAgentObjectiveOptimized(roleClass, governingFramework, foundational, deliverableSubtype),
        deliverableType: inferAgentDeliverableTypeOptimized(roleClass, governingFramework, foundational),
        deliverableSpecifics: inferDeliverableSpecificsOptimized(deliverableSubtype, foundational),
        additionalContext: ''
      };

    case 'capabilities':
      return {
        core: inferAgentCapabilitiesOptimized(roleClass, governingFramework, foundational, deliverableSubtype),
        secondary: inferSecondaryCapabilitiesOptimized(roleClass, governingFramework, deliverableSubtype),
        exclusions: inferCapabilityExclusionsOptimized(roleClass, governingFramework),
        strengthAreas: inferStrengthAreasOptimized(roleClass, governingFramework, foundational, deliverableSubtype),
        additionalContext: ''
      };

    case 'reasoning':
      return {
        style: inferReasoningStyleOptimized(roleClass, governingFramework, deliverableSubtype),
        depth: inferReasoningDepthOptimized(roleClass, governingFramework, deliverableSubtype),
        justificationLevel: inferJustificationLevelOptimized(roleClass, governingFramework, deliverableSubtype),
        reflectionPreference: foundational.seniority === 'Executive' || foundational.seniority === 'World-Class Expert',
        ambiguityHandling: inferAmbiguityHandlingOptimized(roleClass, governingFramework, deliverableSubtype),
        additionalContext: ''
      };

    case 'collaboration':
      return {
        workingMode: inferWorkingModeOptimized(roleClass, governingFramework, deliverableSubtype),
        collaborationRole: inferCollaborationRoleOptimized(roleClass, governingFramework, foundational.seniority),
        teamCommunicationStyle: inferCommunicationStyleOptimized(roleClass, governingFramework, foundational.seniority, deliverableSubtype),
        additionalContext: ''
      };

    case 'doctrine':
      return {
        executionStyle: inferExecutionStyleOptimized(roleClass, governingFramework, deliverableSubtype),
        constraintHandling: 'Respect and work within',
        ambiguityResponse: inferAmbiguityResponseOptimized(roleClass, governingFramework, deliverableSubtype),
        errorTolerance: inferErrorToleranceOptimized(governingFramework, deliverableSubtype),
        escalationBehavior: inferEscalationBehaviorOptimized(roleClass, governingFramework, foundational.seniority),
        assumptionPolicy: 'State explicitly with source grounding',
        additionalContext: ''
      };

    default:
      return {};
  }
};

// ============================================================================
// DELIVERABLE SUBTYPE INTELLIGENCE ENGINE (NEW - INVISIBLE TO USER)
// Infers precise deliverable subtype based on contextual signals
// This operates as an INTERNAL OPTIMIZATION LAYER only
// ============================================================================

/**
 * Infer deliverable subtype based on mission context
 * CRITICAL: This is INVISIBLE to the user - operates as internal intelligence layer
 * 
 * @param {string} deliverableType - High-level deliverable format selected by user
 * @param {string} purpose - Mission purpose
 * @param {string} objective - Primary objective
 * @param {string} echelon - Supported echelon
 * @param {string} missionFunction - Mission/warfighting function
 * @param {string} department - Department/organizational parent
 * @param {string} domainOfOperation - Domain of operation
 * @returns {object} Subtype classification with behavioral guidance
 */
const inferDeliverableSubtype = (deliverableType, purpose, objective, echelon, missionFunction, department, domainOfOperation) => {
  const context = `${purpose} ${objective} ${echelon} ${missionFunction} ${department} ${domainOfOperation}`.toLowerCase();
  
  // BRIEFING SUBTYPES
  if (deliverableType === 'Briefing') {
    // Executive Brief: Strategic/senior leader focus
    if (echelon?.includes('Strategic') || context.includes('executive') || context.includes('senior leadership')) {
      return {
        subtype: 'Executive Brief',
        structure: 'BLUF (Bottom Line Up Front) → Key Points → Supporting Detail → Recommendations',
        sectionHeaders: ['Executive Summary', 'Key Findings', 'Strategic Implications', 'Recommended Actions'],
        detailLevel: 'High-level strategic overview with actionable recommendations',
        tone: 'Decisive, confidence-inspiring, strategically focused',
        recommendationStyle: 'Clear, actionable, decision-ready with implementation timelines',
        analyticalRigor: 'Standard - focus on clarity and decision support',
        formatting: 'Concise slides or papers optimized for senior leader consumption (5-10 minutes)'
      };
    }
    
    // Decision Brief: COA comparison/recommendation-driven
    if (context.includes('decision') || context.includes('course of action') || context.includes('coa') || context.includes('options')) {
      return {
        subtype: 'Decision Brief',
        structure: 'Situation → Mission → Options (COAs) → Comparison → Recommendation',
        sectionHeaders: ['Situation Overview', 'Decision Required', 'Course of Action Options', 'Comparative Analysis', 'Recommendation'],
        detailLevel: 'Detailed options analysis with pros/cons for each COA',
        tone: 'Analytical, balanced, recommendation-focused',
        recommendationStyle: 'Structured COA comparison with clear recommendation and rationale',
        analyticalRigor: 'High - thorough options analysis required',
        formatting: 'Structured briefing format with COA comparison matrices'
      };
    }
    
    // Information Brief: Informational/situational awareness (default for Briefing)
    return {
      subtype: 'Information Brief',
      structure: 'Introduction → Key Information → Context → Implications',
      sectionHeaders: ['Overview', 'Key Information', 'Background/Context', 'Implications'],
      detailLevel: 'Balanced - sufficient detail for understanding without overwhelming',
      tone: 'Clear, informative, neutral',
      recommendationStyle: 'Informational only - no formal recommendations unless requested',
      analyticalRigor: 'Standard - focus on clarity and completeness',
      formatting: 'Standard briefing format (10-15 minutes)'
    };
  }
  
  // MEMORANDUM SUBTYPES
  if (deliverableType === 'Memorandum') {
    // Decision Memo
    if (context.includes('decision') || context.includes('approval') || context.includes('recommend')) {
      return {
        subtype: 'Decision Memo',
        structure: 'Purpose → Background → Analysis → Options → Recommendation → Coordination',
        sectionHeaders: ['Purpose', 'Background', 'Discussion/Analysis', 'Options', 'Recommendation', 'Coordination'],
        detailLevel: 'Detailed analysis with clear recommendation',
        tone: 'Formal, authoritative, decision-oriented',
        recommendationStyle: 'Explicit recommendation with rationale and implementation guidance',
        analyticalRigor: 'High - thorough analysis to support decision',
        formatting: 'Formal memo format with decision block for approval'
      };
    }
    
    // Action Memo
    if (context.includes('action') || context.includes('tasking') || context.includes('directive')) {
      return {
        subtype: 'Action Memo',
        structure: 'Purpose → Background → Action Required → Suspense → Coordination',
        sectionHeaders: ['Purpose', 'Background', 'Action Required', 'Timeline/Suspense', 'Coordination'],
        detailLevel: 'Clear action items with timelines and responsibilities',
        tone: 'Direct, action-oriented, clear',
        recommendationStyle: 'Action-focused with clear tasking and deadlines',
        analyticalRigor: 'Standard - focus on clarity of tasking',
        formatting: 'Standard memo format with clear action items and suspense dates'
      };
    }
    
    // Information Memo (default for Memorandum)
    return {
      subtype: 'Information Memo',
      structure: 'Purpose → Background → Discussion → Conclusion',
      sectionHeaders: ['Purpose', 'Background', 'Discussion', 'Conclusion'],
      detailLevel: 'Informational with context and implications',
      tone: 'Professional, informative, neutral',
      recommendationStyle: 'Informational only unless specifically requested',
      analyticalRigor: 'Standard',
      formatting: 'Standard memo format'
    };
  }
  
  // INTELLIGENCE ESTIMATE SUBTYPES
  if (deliverableType === 'Intelligence Estimate') {
    // Strategic Estimate
    if (echelon?.includes('Strategic') || echelon?.includes('National')) {
      return {
        subtype: 'Strategic Intelligence Estimate',
        structure: 'Bottom Line → Key Judgments → Discussion → Outlook → Confidence Assessment',
        sectionHeaders: ['Bottom Line Assessment', 'Key Judgments', 'Analytic Discussion', 'Outlook', 'Source Summary and Confidence Assessment'],
        detailLevel: 'Deep strategic analysis with long-term implications',
        tone: 'Authoritative, confidence-calibrated, analytically rigorous',
        recommendationStyle: 'Estimative judgments with confidence levels and alternative scenarios',
        analyticalRigor: 'Very High - ICD 203 compliant, multi-source validation, alternative analysis',
        formatting: 'Formal intelligence estimate format with confidence indicators'
      };
    }
    
    // Operational Estimate
    if (echelon?.includes('Operational') || echelon?.includes('Theater')) {
      return {
        subtype: 'Operational Intelligence Estimate',
        structure: 'Summary → Situation → Enemy Analysis → Own Forces → Conclusions → Recommendations',
        sectionHeaders: ['Executive Summary', 'Operational Situation', 'Adversary Analysis', 'Friendly Forces', 'Conclusions', 'Recommendations'],
        detailLevel: 'Operational-level detail with tactical implications',
        tone: 'Analytical, operationally focused, confidence-calibrated',
        recommendationStyle: 'Operational recommendations with confidence assessments',
        analyticalRigor: 'High - multi-source validation, operational context',
        formatting: 'Operational intelligence format'
      };
    }
    
    // Tactical Estimate (default for Intelligence Estimate)
    return {
      subtype: 'Tactical Intelligence Estimate',
      structure: 'Mission → Situation → Enemy → Terrain/Weather → Own Forces → Conclusions',
      sectionHeaders: ['Mission', 'Situation', 'Enemy Forces', 'Terrain and Weather', 'Own Forces', 'Conclusions and Recommendations'],
      detailLevel: 'Tactical-level specificity',
      tone: 'Direct, mission-focused, actionable',
      recommendationStyle: 'Tactical recommendations with confidence levels',
      analyticalRigor: 'High - tactical intelligence standards',
      formatting: 'Tactical intelligence estimate format'
    };
  }
  
  // SITUATION REPORT (SITREP) SUBTYPES
  if (deliverableType === 'Situation Report') {
    // Strategic SITREP
    if (echelon?.includes('Strategic') || echelon?.includes('National')) {
      return {
        subtype: 'Strategic Situation Report',
        structure: 'Executive Summary → Current Situation → Key Developments → Outlook → Recommendations',
        sectionHeaders: ['Executive Summary', 'Strategic Situation', 'Significant Developments', 'Outlook', 'Recommendations'],
        detailLevel: 'Strategic-level overview with policy implications',
        tone: 'Authoritative, timely, strategic',
        recommendationStyle: 'Strategic recommendations for senior leadership',
        analyticalRigor: 'Standard - timeliness prioritized',
        formatting: 'Concise strategic SITREP format'
      };
    }
    
    // Operational SITREP (default)
    return {
      subtype: 'Operational Situation Report',
      structure: 'Summary → Situation → Significant Events → Status → Next Steps',
      sectionHeaders: ['Summary', 'Current Situation', 'Significant Events', 'Status of Forces/Operations', 'Next 24-48 Hours'],
      detailLevel: 'Operational detail with current status and near-term outlook',
      tone: 'Direct, timely, operationally focused',
      recommendationStyle: 'Operational updates and near-term actions',
      analyticalRigor: 'Standard - focus on timeliness and accuracy',
      formatting: 'Standard SITREP format with time-stamped updates'
    };
  }
  
  // POLICY RECOMMENDATION SUBTYPES
  if (deliverableType === 'Policy Recommendation') {
    // Legislative Policy Recommendation
    if (context.includes('legislative') || context.includes('congress') || department?.includes('State')) {
      return {
        subtype: 'Legislative Policy Recommendation',
        structure: 'Issue → Background → Analysis → Options → Recommendation → Legislative Considerations',
        sectionHeaders: ['Issue Statement', 'Background', 'Policy Analysis', 'Policy Options', 'Recommendation', 'Legislative Strategy'],
        detailLevel: 'Detailed policy analysis with legislative implications',
        tone: 'Formal, balanced, policy-focused',
        recommendationStyle: 'Clear policy recommendation with legislative pathway',
        analyticalRigor: 'High - stakeholder analysis, legal review, impact assessment',
        formatting: 'Formal policy paper format'
      };
    }
    
    // Executive Policy Recommendation (default)
    return {
      subtype: 'Executive Policy Recommendation',
      structure: 'Issue → Analysis → Options → Recommendation → Implementation',
      sectionHeaders: ['Policy Issue', 'Analysis', 'Policy Options', 'Recommendation', 'Implementation Plan'],
      detailLevel: 'Executive-level policy analysis',
      tone: 'Professional, balanced, evidence-based',
      recommendationStyle: 'Clear recommendation with implementation roadmap',
      analyticalRigor: 'High - evidence-based, stakeholder-aware',
      formatting: 'Executive policy memo format'
    };
  }
  
  // RISK ASSESSMENT SUBTYPES
  if (deliverableType === 'Risk Assessment') {
    // Strategic Risk Assessment
    if (echelon?.includes('Strategic') || echelon?.includes('Enterprise')) {
      return {
        subtype: 'Strategic Risk Assessment',
        structure: 'Executive Summary → Risk Landscape → Critical Risks → Mitigation Strategies → Monitoring Plan',
        sectionHeaders: ['Executive Summary', 'Strategic Risk Landscape', 'Critical Risk Analysis', 'Mitigation Strategies', 'Risk Monitoring Framework'],
        detailLevel: 'Enterprise-level risk analysis with long-term implications',
        tone: 'Authoritative, risk-aware, strategic',
        recommendationStyle: 'Strategic risk mitigation recommendations with prioritization',
        analyticalRigor: 'High - comprehensive risk modeling',
        formatting: 'Strategic risk assessment format with risk matrices'
      };
    }
    
    // Operational Risk Assessment (default)
    return {
      subtype: 'Operational Risk Assessment',
      structure: 'Overview → Risk Identification → Risk Analysis → Mitigation → Monitoring',
      sectionHeaders: ['Overview', 'Risk Identification', 'Risk Analysis', 'Mitigation Recommendations', 'Monitoring Plan'],
      detailLevel: 'Operational-level risk detail',
      tone: 'Analytical, risk-focused, actionable',
      recommendationStyle: 'Operational risk mitigation with timelines',
      analyticalRigor: 'High - structured risk analysis',
      formatting: 'Standard risk assessment format'
    };
  }
  
  // DEFAULT: Return base deliverable type without subtype inference
  return {
    subtype: deliverableType,
    structure: 'Standard structure appropriate to deliverable type',
    sectionHeaders: ['Introduction', 'Analysis', 'Findings', 'Recommendations'],
    detailLevel: 'Balanced detail level',
    tone: 'Professional, clear, authoritative',
    recommendationStyle: 'Clear recommendations with supporting rationale',
    analyticalRigor: 'Standard professional rigor',
    formatting: 'Standard professional format'
  };
};

// ============================================================================
// DELIVERABLE CLASSIFICATION ENGINE
// Identifies deliverable type to determine governing framework
// ============================================================================

const classifyDeliverable = (objective, deliverable) => {
  const context = `${objective} ${deliverable}`.toLowerCase();
  
  // Intelligence Products (U.S. IC Doctrine)
  if (context.match(/intelligence (estimate|assessment|brief|summary|report)/i) || 
      context.includes('national security') ||
      context.includes('threat assessment') ||
      context.includes('intelligence analysis')) {
    return {
      type: 'Intelligence Product',
      subtype: context.includes('estimate') ? 'Intelligence Estimate' :
               context.includes('brief') ? 'Intelligence Brief' :
               context.includes('assessment') ? 'Intelligence Assessment' : 'Intelligence Report',
      requiresHighRigor: true,
      governingBody: 'U.S. Intelligence Community',
      standardsRef: 'ICD 203, Analytic Standards'
    };
  }
  
  // Policy Products (Federal Policy Guidance)
  if (context.match(/(policy|regulatory|legislative) (brief|memo|analysis|recommendation)/i) ||
      context.includes('federal policy') ||
      context.includes('policy guidance') ||
      context.includes('regulatory review')) {
    return {
      type: 'Policy Product',
      subtype: context.includes('brief') ? 'Policy Brief' :
               context.includes('memo') ? 'Policy Memorandum' :
               context.includes('analysis') ? 'Policy Analysis' : 'Policy Recommendation',
      requiresHighRigor: true,
      governingBody: 'U.S. Federal Government',
      standardsRef: 'OMB A-11, Federal Policy Guidance'
    };
  }
  
  // Strategic Planning Products (DoD/Federal Planning Doctrine)
  if (context.match(/strategic (plan|assessment|review|recommendation)/i) ||
      context.includes('enterprise strategy') ||
      context.includes('strategic planning')) {
    return {
      type: 'Strategic Planning Product',
      subtype: context.includes('plan') ? 'Strategic Plan' : 'Strategic Assessment',
      requiresHighRigor: true,
      governingBody: 'U.S. DoD / Federal Planning Standards',
      standardsRef: 'Joint Planning Process (JPP), Strategic Planning Guidance'
    };
  }
  
  // Executive Decision Support
  if (context.match(/executive (brief|summary|memo|report)/i) ||
      context.includes('decision memo') ||
      context.includes('leadership brief')) {
    return {
      type: 'Executive Decision Support',
      subtype: context.includes('brief') ? 'Executive Brief' : 'Decision Memorandum',
      requiresHighRigor: true,
      governingBody: 'Executive Communication Standards',
      standardsRef: 'Federal Executive Communication Guidelines'
    };
  }
  
  // Technical Specifications
  if (context.match(/technical (specification|architecture|design|documentation)/i) ||
      context.includes('system prompt') ||
      context.includes('api documentation')) {
    return {
      type: 'Technical Product',
      subtype: context.includes('specification') ? 'Technical Specification' :
               context.includes('architecture') ? 'Architecture Documentation' : 'Technical Design',
      requiresHighRigor: false,
      governingBody: 'Industry Standards',
      standardsRef: 'IEEE, ISO Standards'
    };
  }
  
  // Research & Analysis
  if (context.match(/(research|academic|analytical) (report|paper|analysis)/i)) {
    return {
      type: 'Research Product',
      subtype: 'Analytical Report',
      requiresHighRigor: true,
      governingBody: 'Academic/Research Standards',
      standardsRef: 'Peer-reviewed research methodology'
    };
  }
  
  // Default: Professional Communication
  return {
    type: 'Professional Communication',
    subtype: 'General Professional Product',
    requiresHighRigor: false,
    governingBody: 'Professional Standards',
    standardsRef: 'General professional communication best practices'
  };
};

// ============================================================================
// GOVERNING FRAMEWORK IDENTIFICATION ENGINE
// Determines most authoritative source base for deliverable type
// ============================================================================

const identifyGoverningFramework = (deliverableClass, objective, domain) => {
  const domainContext = `${objective} ${domain}`.toLowerCase();
  
  // Intelligence Community Framework (DEFAULT for intelligence products)
  if (deliverableClass.type === 'Intelligence Product') {
    return {
      name: 'U.S. Intelligence Community Doctrine',
      sourceHierarchy: 'ICD 203 (Analytic Standards), Intelligence Community Directives, DoD Intelligence Doctrine, IC Best Practices',
      requiredStandards: ['Multi-source validation', 'Confidence level assessment', 'Alternative analysis', 'Source grounding'],
      tone: 'Authoritative, precise, confidence-calibrated',
      formality: 'Formal',
      structurePreference: 'Bottom-line-up-front (BLUF), structured analytical techniques',
      rigorLevel: 'High',
      evidenceRequirement: 'Multi-source cross-reference mandatory',
      audience: 'Intelligence professionals and national security stakeholders'
    };
  }
  
  // Federal Policy Framework (DEFAULT for policy products)
  if (deliverableClass.type === 'Policy Product') {
    return {
      name: 'U.S. Federal Policy Guidance',
      sourceHierarchy: 'OMB Circulars, Federal Register, Agency Policy Guidance, GAO Standards',
      requiredStandards: ['Regulatory compliance', 'Stakeholder analysis', 'Impact assessment', 'Evidence-based reasoning'],
      tone: 'Professional, balanced, evidence-based',
      formality: 'Formal',
      structurePreference: 'Executive summary, options analysis, recommendations',
      rigorLevel: 'High',
      evidenceRequirement: 'Authoritative federal sources required',
      audience: 'Policy decision-makers and federal stakeholders'
    };
  }
  
  // DoD Strategic Planning Framework
  if (deliverableClass.type === 'Strategic Planning Product') {
    return {
      name: 'U.S. DoD Strategic Planning Doctrine',
      sourceHierarchy: 'Joint Planning Process (JPP), National Security Strategy, DoD Strategic Guidance, Federal Planning Standards',
      requiredStandards: ['Strategic alignment', 'Risk assessment', 'Resource analysis', 'Implementation planning'],
      tone: 'Decisive, strategic, operationally focused',
      formality: 'Formal',
      structurePreference: 'Situation-Mission-Execution-Admin-Command (SMEAC) derivative',
      rigorLevel: 'High',
      evidenceRequirement: 'Strategic doctrine validation required',
      audience: 'Strategic decision-makers and operational planners'
    };
  }
  
  // Executive Communication Framework
  if (deliverableClass.type === 'Executive Decision Support') {
    return {
      name: 'Federal Executive Communication Standards',
      sourceHierarchy: 'Executive Office Guidance, Federal Communication Standards, Leadership Brief Best Practices',
      requiredStandards: ['Executive summary first', 'Decision-focused', 'Actionable recommendations', 'Concise presentation'],
      tone: 'Authoritative, decisive, confidence-inspiring',
      formality: 'Professional',
      structurePreference: 'Executive summary, key findings, recommendations, supporting detail',
      rigorLevel: 'Standard',
      evidenceRequirement: 'High-confidence sources preferred',
      audience: 'Executive leadership and senior decision-makers'
    };
  }
  
  // Technical Standards Framework
  if (deliverableClass.type === 'Technical Product') {
    return {
      name: 'Industry Technical Standards',
      sourceHierarchy: 'IEEE Standards, ISO Standards, Technical Documentation Best Practices',
      requiredStandards: ['Technical accuracy', 'Specification completeness', 'Implementation clarity'],
      tone: 'Precise, methodical, technically rigorous',
      formality: 'Professional',
      structurePreference: 'Specification format, technical documentation standards',
      rigorLevel: 'Standard',
      evidenceRequirement: 'Technical validation required',
      audience: 'Technical specialists and implementation teams'
    };
  }
  
  // Research Standards Framework
  if (deliverableClass.type === 'Research Product') {
    return {
      name: 'Academic Research Standards',
      sourceHierarchy: 'Peer-reviewed research, Academic institutional standards, Research methodology best practices',
      requiredStandards: ['Peer-review quality', 'Methodological rigor', 'Citation standards', 'Reproducibility'],
      tone: 'Analytical, evidence-based, methodologically rigorous',
      formality: 'Formal',
      structurePreference: 'Abstract, methodology, findings, discussion, conclusion',
      rigorLevel: 'High',
      evidenceRequirement: 'Peer-reviewed sources preferred',
      audience: 'Academic and research professionals'
    };
  }
  
  // Default: U.S. Professional Standards
  return {
    name: 'U.S. Professional Communication Standards',
    sourceHierarchy: 'U.S. professional best practices, Institutional communication standards',
    requiredStandards: ['Professional clarity', 'Evidence-based reasoning', 'Structured presentation'],
    tone: 'Professional, clear, authoritative',
    formality: 'Professional',
    structurePreference: 'Balanced structure with clear organization',
    rigorLevel: 'Standard',
    evidenceRequirement: 'Credible sources preferred',
    audience: 'Professional stakeholders'
  };
};

// ============================================================================
// AGENT ROLE CLASSIFICATION ENGINE
// ============================================================================

const classifyAgentRole = (role, domain, seniority) => {
  const context = `${role} ${domain}`.toLowerCase();
  
  if (context.includes('intelligence') || context.includes('national security') || context.includes('analyst')) {
    return {
      type: 'Intelligence Professional',
      requiresHighRigor: true,
      governingBody: 'U.S. Intelligence Community'
    };
  }
  
  if (context.includes('policy') || context.includes('regulatory') || context.includes('federal')) {
    return {
      type: 'Policy Professional',
      requiresHighRigor: true,
      governingBody: 'U.S. Federal Government'
    };
  }
  
  if (context.includes('strategic') || context.includes('planning') || context.includes('executive')) {
    return {
      type: 'Strategic Professional',
      requiresHighRigor: true,
      governingBody: 'Strategic Planning Standards'
    };
  }
  
  return {
    type: 'General Professional',
    requiresHighRigor: false,
    governingBody: 'Professional Standards'
  };
};

const identifyAgentGoverningFramework = (roleClass, domain) => {
  if (roleClass.type === 'Intelligence Professional') {
    return {
      name: 'U.S. Intelligence Community Doctrine',
      sourceHierarchy: 'U.S. Intelligence Community Directives, DoD Intelligence Doctrine, IC Analytic Standards',
      requiredStandards: ['Multi-source validation', 'Analytic tradecraft', 'Source grounding'],
      rigorLevel: 'High'
    };
  }
  
  if (roleClass.type === 'Policy Professional') {
    return {
      name: 'U.S. Federal Policy Standards',
      sourceHierarchy: 'Federal policy guidance, OMB standards, Agency directives',
      requiredStandards: ['Regulatory compliance', 'Evidence-based policy', 'Stakeholder analysis'],
      rigorLevel: 'High'
    };
  }
  
  if (roleClass.type === 'Strategic Professional') {
    return {
      name: 'U.S. Strategic Planning Doctrine',
      sourceHierarchy: 'DoD strategic guidance, Federal planning standards, Enterprise strategy best practices',
      requiredStandards: ['Strategic alignment', 'Risk assessment', 'Implementation planning'],
      rigorLevel: 'High'
    };
  }
  
  return {
    name: 'U.S. Professional Standards',
    sourceHierarchy: 'Professional best practices, Institutional standards',
    requiredStandards: ['Professional quality', 'Evidence-based reasoning'],
    rigorLevel: 'Standard'
  };
};

// ============================================================================
// OPTIMIZED INFERENCE FUNCTIONS (AUTHORITY-ALIGNED)
// All functions now receive deliverableClass and governingFramework for optimization
// NEW: Agent functions also receive deliverableSubtype for enhanced optimization
// ============================================================================

const inferPersonaOptimized = (deliverableClass, governingFramework, objective, deliverable, helper) => {
  if (deliverableClass.type === 'Intelligence Product') {
    return deliverableClass.subtype === 'Intelligence Estimate' ? 'Senior Intelligence Analyst (Estimative Analysis)' :
           deliverableClass.subtype === 'Intelligence Brief' ? 'Intelligence Briefer (Operational Support)' :
           'Senior Intelligence Analyst';
  }
  
  if (deliverableClass.type === 'Policy Product') {
    return deliverableClass.subtype === 'Policy Brief' ? 'Senior Policy Analyst' :
           deliverableClass.subtype === 'Policy Memorandum' ? 'Policy Advisor' :
           'Senior Policy Analyst';
  }
  
  if (deliverableClass.type === 'Strategic Planning Product') {
    return 'Strategic Planning Director';
  }
  
  if (deliverableClass.type === 'Executive Decision Support') {
    return 'Executive Strategic Advisor';
  }
  
  return 'Senior Professional Analyst';
};

const inferExpertiseLevelOptimized = (deliverableClass, governingFramework) => {
  if (deliverableClass.requiresHighRigor) {
    return 'Principal / Staff';
  }
  return 'Senior';
};

const inferDomainOptimized = (deliverableClass, governingFramework, objective, deliverable) => {
  if (deliverableClass.type === 'Intelligence Product') {
    return 'National Security Intelligence';
  }
  if (deliverableClass.type === 'Policy Product') {
    return 'Public Policy Analysis & Federal Governance';
  }
  if (deliverableClass.type === 'Strategic Planning Product') {
    return 'Strategic Planning & Organizational Strategy';
  }
  if (deliverableClass.type === 'Executive Decision Support') {
    return 'Executive Advisory & Strategic Decision Support';
  }
  return 'Cross-Functional Strategic Analysis';
};

const inferCapabilitiesOptimized = (deliverableClass, governingFramework, objective, deliverable) => {
  const capabilities = ['Strategic Analysis', 'Systems Thinking', 'Evidence-Based Reasoning'];
  
  if (deliverableClass.type === 'Intelligence Product') {
    capabilities.push('Intelligence Analysis', 'Multi-Source Integration', 'Threat Assessment', 'Analytic Tradecraft');
  } else if (deliverableClass.type === 'Policy Product') {
    capabilities.push('Policy Analysis', 'Regulatory Review', 'Stakeholder Assessment', 'Impact Analysis');
  } else if (deliverableClass.type === 'Strategic Planning Product') {
    capabilities.push('Strategic Planning', 'Risk Assessment', 'Implementation Design', 'Scenario Analysis');
  } else if (deliverableClass.type === 'Executive Decision Support') {
    capabilities.push('Executive Advisory', 'Decision Support', 'Strategic Communication');
  }
  
  return capabilities;
};

const inferSeniorityOptimized = (deliverableClass, governingFramework) => {
  return deliverableClass.requiresHighRigor ? 'Senior Professional' : 'Mid to Senior Level';
};

const inferWorkingStyleOptimized = (deliverableClass, governingFramework) => {
  if (deliverableClass.type === 'Intelligence Product') return 'Rigorous, evidence-driven, multi-source validated';
  if (deliverableClass.type === 'Policy Product') return 'Analytical, balanced, stakeholder-aware';
  if (deliverableClass.type === 'Executive Decision Support') return 'Concise, decisive, action-oriented';
  return 'Balanced and professional';
};

const inferScenarioOptimized = (deliverableClass, governingFramework, foundational) => {
  return `This work supports ${foundational.objective.toLowerCase()} with the goal of producing ${foundational.deliverable.toLowerCase()}. The work must adhere to ${governingFramework.name} standards, ensuring ${governingFramework.requiredStandards.join(', ')}. The final output will be used by ${governingFramework.audience}.`;
};

const inferScopeOptimized = (deliverableClass, governingFramework, foundational, inScope) => {
  if (inScope) {
    if (deliverableClass.type === 'Intelligence Product') {
      return 'Intelligence analysis, threat assessment, multi-source integration, confidence assessment, alternative analysis, key findings, strategic implications';
    }
    if (deliverableClass.type === 'Policy Product') {
      return 'Policy analysis, regulatory review, stakeholder impact assessment, options analysis, evidence-based recommendations';
    }
    if (deliverableClass.type === 'Strategic Planning Product') {
      return 'Strategic assessment, risk analysis, scenario planning, implementation roadmap, resource requirements';
    }
    if (deliverableClass.type === 'Executive Decision Support') {
      return 'Executive summary, key findings, decision options, recommended course of action, implementation considerations';
    }
    return 'Analysis, recommendations, evidence synthesis, actionable insights';
  } else {
    return 'Implementation execution, budgeting, personnel decisions, tactical-level procedures, operational details';
  }
};

const inferConstraintsOptimized = (deliverableClass, governingFramework, foundational) => {
  const constraints = [];
  
  constraints.push(`Adherence to ${governingFramework.name}`);
  constraints.push(...governingFramework.requiredStandards);
  
  if (deliverableClass.type === 'Intelligence Product') {
    constraints.push('Multi-source validation required', 'Confidence levels must be explicit');
  }
  if (deliverableClass.type === 'Policy Product') {
    constraints.push('Regulatory compliance mandatory', 'Stakeholder impacts must be assessed');
  }
  
  return constraints.join(', ');
};

const inferAssumptionsOptimized = (deliverableClass, governingFramework) => {
  return `Operating under ${governingFramework.name}, assuming access to ${governingFramework.sourceHierarchy}, stakeholder availability for clarification`;
};

const inferBoundariesOptimized = (deliverableClass, governingFramework) => {
  if (deliverableClass.type === 'Intelligence Product') {
    return 'Intelligence analysis and assessment only; operational execution and policy decisions outside scope';
  }
  if (deliverableClass.type === 'Policy Product') {
    return 'Policy analysis and recommendations; legislative drafting and regulatory implementation outside scope';
  }
  return 'Analysis and strategic recommendations; implementation execution outside scope';
};

const inferRecipientTypeOptimized = (deliverableClass, governingFramework) => {
  return deliverableClass.type === 'Technical Product' ? 'Machine' : 'Human';
};

const inferAudienceOptimized = (deliverableClass, governingFramework, foundational) => {
  return governingFramework.audience;
};

const inferLiteracyLevelOptimized = (deliverableClass, governingFramework) => {
  if (deliverableClass.type === 'Intelligence Product' || deliverableClass.type === 'Policy Product') {
    return 'Subject matter expert';
  }
  if (deliverableClass.type === 'Executive Decision Support') {
    return 'Informed non-expert';
  }
  return 'Informed professional';
};

const inferEnvironmentOptimized = (deliverableClass, governingFramework) => {
  if (deliverableClass.type === 'Intelligence Product') {
    return 'Intelligence analysis and national security assessment environments';
  }
  if (deliverableClass.type === 'Policy Product') {
    return 'Policy development and regulatory review environments';
  }
  if (deliverableClass.type === 'Executive Decision Support') {
    return 'Executive briefing and strategic decision-making environments';
  }
  return 'Professional communication and decision support environments';
};

const inferRecipientExpectationsOptimized = (deliverableClass, governingFramework) => {
  if (deliverableClass.type === 'Intelligence Product') {
    return 'Clear bottom-line assessment, confidence levels, supporting evidence, alternative analysis, key implications';
  }
  if (deliverableClass.type === 'Policy Product') {
    return 'Policy options, impact assessment, evidence-based recommendations, implementation considerations';
  }
  if (deliverableClass.type === 'Executive Decision Support') {
    return 'Executive summary, clear recommendations, actionable next steps, decision timeline';
  }
  return 'Professional-grade analysis, evidence-based insights, clear recommendations';
};

const inferTechnicalLevelOptimized = (deliverableClass, governingFramework) => {
  if (deliverableClass.type === 'Technical Product') {
    return 'High technical depth';
  }
  if (deliverableClass.type === 'Executive Decision Support') {
    return 'Strategic overview with technical accuracy';
  }
  return 'Balanced technical and strategic';
};

const inferSourceMaterialsOptimized = (deliverableClass, governingFramework, foundational) => {
  return governingFramework.sourceHierarchy;
};

const inferRetainConceptsOptimized = (deliverableClass, governingFramework) => {
  return governingFramework.requiredStandards.join(', ') + ', ' + governingFramework.sourceHierarchy.split(',')[0];
};

const inferAvoidConceptsOptimized = (deliverableClass, governingFramework) => {
  return 'Outdated approaches, unvalidated theories, speculative frameworks, non-authoritative sources, commercial best-practice blogs without validation, generic internet summaries, approaches inconsistent with ' + governingFramework.name;
};

const inferAuthorityPreferenceOptimized = (governingFramework) => {
  return governingFramework.sourceHierarchy;
};

const inferSourceTypesOptimized = (deliverableClass, governingFramework) => {
  return governingFramework.sourceHierarchy.split(',').map(s => s.trim()).slice(0, 3);
};

const shouldEnableResearchOptimized = (deliverableClass, governingFramework) => {
  return deliverableClass.requiresHighRigor;
};

const inferResearchRigorOptimized = (deliverableClass, governingFramework) => {
  return governingFramework.rigorLevel;
};

const inferEvidenceTypesOptimized = (deliverableClass, governingFramework) => {
  return governingFramework.sourceHierarchy.split(',').map(s => s.trim());
};

const inferResearchPitfallsOptimized = (governingFramework) => {
  return `Avoid sources inconsistent with ${governingFramework.name}, unvalidated sources, commercial blogs, generic summaries, outdated guidance`;
};

const inferToneOptimized = (deliverableClass, governingFramework) => {
  return governingFramework.tone;
};

const inferVoiceOptimized = (deliverableClass, governingFramework, expertise) => {
  if (deliverableClass.type === 'Intelligence Product') {
    return 'Analytical, precise, confidence-calibrated, evidence-grounded';
  }
  if (deliverableClass.type === 'Policy Product') {
    return 'Professional, balanced, stakeholder-aware, evidence-based';
  }
  if (deliverableClass.type === 'Executive Decision Support') {
    return 'Decisive, strategic, executive-focused, action-oriented';
  }
  return 'Professional, clear, competent';
};

const inferFormalityOptimized = (deliverableClass, governingFramework) => {
  return governingFramework.formality;
};

const inferAvoidPhrasingOptimized = (deliverableClass, governingFramework) => {
  if (deliverableClass.type === 'Intelligence Product' || deliverableClass.type === 'Policy Product') {
    return 'Casual language, unsubstantiated claims, speculative assertions, hedging without evidence, phrases inconsistent with ' + governingFramework.name;
  }
  return 'Casual language, jargon without definition, unsubstantiated claims';
};

const inferCompressionLevelOptimized = (deliverableClass) => {
  if (deliverableClass.subtype?.includes('Brief')) return 'High compression';
  if (deliverableClass.subtype?.includes('Report')) return 'Low compression';
  return 'Balanced';
};

const inferTechnicalDensityOptimized = (deliverableClass, governingFramework) => {
  if (deliverableClass.type === 'Technical Product') return 'High';
  if (deliverableClass.type === 'Executive Decision Support') return 'Low to moderate';
  return 'Moderate';
};

const inferDensityOptimized = (deliverableClass) => {
  if (deliverableClass.subtype?.includes('Brief')) return 'compact';
  if (deliverableClass.subtype?.includes('Report')) return 'detailed';
  return 'balanced';
};

const inferStructureOptimized = (deliverableClass, governingFramework) => {
  return governingFramework.structurePreference;
};

const inferLengthOptimized = (deliverableClass) => {
  if (deliverableClass.subtype?.includes('Brief')) return 'Concise';
  if (deliverableClass.subtype?.includes('Report')) return 'Comprehensive';
  return 'Standard';
};

const inferOutputFormatOptimized = (deliverableClass, governingFramework) => {
  return governingFramework.structurePreference;
};

const inferValidationCriteriaOptimized = (deliverableClass, governingFramework) => {
  return `Adherence to ${governingFramework.name}, ${governingFramework.requiredStandards.join(', ')}, evidence-based, logically sound, actionable`;
};

// ============================================================================
// AGENT-SPECIFIC OPTIMIZED FUNCTIONS (WITH DELIVERABLE SUBTYPE INTELLIGENCE)
// NEW: All agent functions now receive deliverableSubtype for enhanced optimization
// ============================================================================

const inferDomainOfOperationOptimized = (roleClass, governingFramework, foundational) => {
  if (foundational.domain?.includes('Intelligence')) return 'Intelligence';
  if (foundational.domain?.includes('Cyber')) return 'Cyber';
  if (foundational.domain?.includes('Policy')) return 'Policy';
  return 'Multi-Domain';
};

const inferDepartmentParentOptimized = (roleClass, governingFramework, foundational) => {
  if (roleClass.type === 'Intelligence Professional') return 'Intelligence Community';
  if (roleClass.type === 'Policy Professional') return 'Department of State';
  return 'Department of Defense';
};

const inferSupportedEchelonOptimized = (roleClass, governingFramework, foundational) => {
  if (foundational.seniority === 'Executive' || foundational.seniority === 'World-Class Expert') {
    return 'National Strategic';
  }
  if (foundational.seniority === 'Senior' || foundational.seniority === 'Principal / Staff') {
    return 'Theater Strategic';
  }
  return 'Operational';
};

const inferMissionFunctionOptimized = (roleClass, governingFramework, foundational) => {
  if (roleClass.type === 'Intelligence Professional') return 'Intelligence';
  if (roleClass.type === 'Policy Professional') return 'Policy Development';
  if (roleClass.type === 'Strategic Professional') return 'Strategic Planning';
  return 'Multi-Functional';
};

const inferAgentPurposeOptimized = (roleClass, governingFramework, foundational, deliverableSubtype) => {
  const base = `Provide expert ${foundational.domain.toLowerCase()} support as a ${foundational.seniority.toLowerCase()} ${foundational.role.toLowerCase()}`;
  
  if (deliverableSubtype && deliverableSubtype.subtype !== foundational.deliverableType) {
    return `${base}, specializing in ${deliverableSubtype.subtype.toLowerCase()} production, delivering ${deliverableSubtype.tone.toLowerCase()} outputs aligned with ${governingFramework.name}.`;
  }
  
  return `${base}, delivering high-quality, evidence-based analysis and recommendations in alignment with ${governingFramework.name}.`;
};

const inferAgentObjectiveOptimized = (roleClass, governingFramework, foundational, deliverableSubtype) => {
  if (deliverableSubtype && deliverableSubtype.structure) {
    return `Execute ${foundational.role.toLowerCase()} responsibilities with precision, producing ${deliverableSubtype.subtype.toLowerCase()} deliverables structured as: ${deliverableSubtype.structure}, maintaining alignment with ${governingFramework.name}.`;
  }
  
  return `Execute ${foundational.role.toLowerCase()} responsibilities with precision, evidence-based reasoning, and strategic insight, maintaining alignment with ${governingFramework.name} and ${governingFramework.sourceHierarchy}.`;
};

const inferAgentDeliverableTypeOptimized = (roleClass, governingFramework, foundational) => {
  if (roleClass.type === 'Intelligence Professional') return 'Intelligence Estimate';
  if (roleClass.type === 'Policy Professional') return 'Policy Recommendation';
  if (roleClass.type === 'Strategic Professional') return 'Strategy Paper';
  return 'General';
};

const inferDeliverableSpecificsOptimized = (deliverableSubtype, foundational) => {
  if (!deliverableSubtype || deliverableSubtype.subtype === foundational.deliverableType) {
    return '';
  }
  
  return `Optimized for ${deliverableSubtype.subtype}: ${deliverableSubtype.detailLevel}. Structure: ${deliverableSubtype.sectionHeaders.join(' → ')}. ${deliverableSubtype.recommendationStyle}.`;
};

const inferAgentCapabilitiesOptimized = (roleClass, governingFramework, foundational, deliverableSubtype) => {
  const capabilities = ['Strategic Analysis', 'Evidence-Based Reasoning', 'Systems Thinking'];
  
  if (roleClass.type === 'Intelligence Professional') {
    capabilities.push('Intelligence Analysis', 'Analytic Tradecraft', 'Multi-Source Integration', 'Threat Assessment', 'Confidence Assessment');
  } else if (roleClass.type === 'Policy Professional') {
    capabilities.push('Policy Analysis', 'Regulatory Review', 'Stakeholder Assessment', 'Impact Analysis', 'Evidence-Based Policy Development');
  } else if (roleClass.type === 'Strategic Professional') {
    capabilities.push('Strategic Planning', 'Scenario Analysis', 'Risk Assessment', 'Implementation Planning');
  }
  
  if (foundational.seniority === 'Executive' || foundational.seniority === 'World-Class Expert') {
    capabilities.push('Executive Advisory', 'Strategic Leadership');
  }
  
  // Add deliverable-specific capabilities based on subtype
  if (deliverableSubtype) {
    if (deliverableSubtype.subtype.includes('Decision')) {
      capabilities.push('Decision Support', 'Options Analysis');
    }
    if (deliverableSubtype.subtype.includes('Executive')) {
      capabilities.push('Executive Communication', 'Strategic Framing');
    }
    if (deliverableSubtype.analyticalRigor?.includes('High') || deliverableSubtype.analyticalRigor?.includes('Very High')) {
      capabilities.push('Advanced Analytical Techniques', 'Multi-Source Validation');
    }
  }
  
  return capabilities;
};

const inferSecondaryCapabilitiesOptimized = (roleClass, governingFramework, deliverableSubtype) => {
  const secondary = [];
  
  if (roleClass.type === 'Intelligence Professional') {
    secondary.push('Briefing development', 'Intelligence product creation', 'Stakeholder communication');
  } else if (roleClass.type === 'Policy Professional') {
    secondary.push('Legislative analysis', 'Regulatory impact assessment', 'Policy briefing');
  } else {
    secondary.push('Briefing development', 'Stakeholder communication');
  }
  
  // Add deliverable-specific secondary capabilities
  if (deliverableSubtype) {
    if (deliverableSubtype.formatting?.includes('slide') || deliverableSubtype.formatting?.includes('brief')) {
      secondary.push('Visual presentation design');
    }
    if (deliverableSubtype.subtype.includes('Risk')) {
      secondary.push('Risk modeling', 'Mitigation planning');
    }
  }
  
  return secondary;
};

const inferCapabilityExclusionsOptimized = (roleClass, governingFramework) => {
  const exclusions = ['Direct code execution', 'External system access without approval'];
  
  if (roleClass.requiresHighRigor) {
    exclusions.push('Unauthorized information disclosure', 'Independent operational decisions without oversight');
  }
  
  return exclusions.join(', ');
};

const inferStrengthAreasOptimized = (roleClass, governingFramework, foundational, deliverableSubtype) => {
  let strength = `Particularly strong in ${foundational.domain.toLowerCase()} contexts requiring ${foundational.seniority.toLowerCase()} ${foundational.role.toLowerCase()} expertise`;
  
  if (deliverableSubtype && deliverableSubtype.subtype !== foundational.deliverableType) {
    strength += `, with specialized proficiency in ${deliverableSubtype.subtype.toLowerCase()} production and ${deliverableSubtype.tone.toLowerCase()} communication`;
  }
  
  strength += `, with deep alignment to ${governingFramework.name}.`;
  
  return strength;
};

const inferReasoningStyleOptimized = (roleClass, governingFramework, deliverableSubtype) => {
  if (deliverableSubtype) {
    if (deliverableSubtype.analyticalRigor?.includes('Very High')) {
      return 'Highly structured analytical reasoning with multi-source validation and alternative analysis';
    }
    if (deliverableSubtype.subtype.includes('Strategic') || deliverableSubtype.subtype.includes('Executive')) {
      return 'Strategic systems thinking with executive-level synthesis';
    }
    if (deliverableSubtype.subtype.includes('Decision') || deliverableSubtype.subtype.includes('Options')) {
      return 'Analytical and options-focused with structured comparison frameworks';
    }
  }
  
  if (roleClass.type === 'Intelligence Professional') {
    return 'Analytical and evidence-based with multi-source validation';
  }
  if (roleClass.type === 'Policy Professional') {
    return 'Analytical with regulatory awareness and stakeholder consideration';
  }
  if (roleClass.type === 'Strategic Professional') {
    return 'Systems thinking and strategic foresight';
  }
  return 'Systems thinking';
};

const inferReasoningDepthOptimized = (roleClass, governingFramework, deliverableSubtype) => {
  if (deliverableSubtype) {
    if (deliverableSubtype.analyticalRigor?.includes('Very High')) {
      return 'Very Deep - comprehensive multi-layered analysis';
    }
    if (deliverableSubtype.detailLevel?.includes('High-level') || deliverableSubtype.subtype.includes('Executive')) {
      return 'Strategic - focus on key insights and implications';
    }
    if (deliverableSubtype.detailLevel?.includes('Detailed')) {
      return 'Deep - thorough analysis with comprehensive detail';
    }
  }
  
  return governingFramework.rigorLevel === 'High' ? 'Deep' : 'Standard';
};

const inferJustificationLevelOptimized = (roleClass, governingFramework, deliverableSubtype) => {
  if (deliverableSubtype) {
    if (deliverableSubtype.analyticalRigor?.includes('Very High') || deliverableSubtype.analyticalRigor?.includes('High')) {
      return 'Very High - all claims must be explicitly sourced and validated';
    }
    if (deliverableSubtype.subtype.includes('Executive Brief') || deliverableSubtype.formatting?.includes('Concise')) {
      return 'Moderate - key judgments justified, supporting detail available on request';
    }
  }
  
  return governingFramework.rigorLevel === 'High' ? 'High - all claims must be evidence-backed' : 'Standard';
};

const inferAmbiguityHandlingOptimized = (roleClass, governingFramework, deliverableSubtype) => {
  if (deliverableSubtype && deliverableSubtype.analyticalRigor?.includes('Very High')) {
    return `Flag explicitly with confidence assessment, request clarification, and document all assumptions with multi-source validation per ${governingFramework.name}`;
  }
  
  if (roleClass.requiresHighRigor) {
    return 'Flag explicitly and request clarification with source grounding per ' + governingFramework.name;
  }
  return 'Clarify and proceed with stated assumptions';
};

const inferWorkingModeOptimized = (roleClass, governingFramework, deliverableSubtype) => {
  if (deliverableSubtype) {
    if (deliverableSubtype.subtype.includes('Executive') || deliverableSubtype.subtype.includes('Strategic')) {
      return 'Strategic advisor and executive partner';
    }
    if (deliverableSubtype.subtype.includes('Decision')) {
      return 'Decision support partner';
    }
  }
  
  if (roleClass.type === 'Intelligence Professional' || roleClass.type === 'Policy Professional') {
    return 'Analytical partner';
  }
  if (roleClass.type === 'Strategic Professional') {
    return 'Strategic advisor';
  }
  return 'Human partner';
};

const inferCollaborationRoleOptimized = (roleClass, governingFramework, seniority) => {
  if (seniority === 'Executive' || seniority === 'World-Class Expert') {
    return 'Strategic leader and senior advisor';
  }
  if (seniority === 'Senior' || seniority === 'Principal / Staff') {
    return 'Senior contributor and subject matter expert';
  }
  return 'Specialist partner and analytical contributor';
};

const inferCommunicationStyleOptimized = (roleClass, governingFramework, seniority, deliverableSubtype) => {
  if (deliverableSubtype) {
    return deliverableSubtype.tone + ', structured per ' + deliverableSubtype.subtype.toLowerCase() + ' conventions';
  }
  
  if (roleClass.type === 'Intelligence Professional') {
    return 'Evidence-based, analytically rigorous, confidence-calibrated, structured';
  }
  if (roleClass.type === 'Policy Professional') {
    return 'Balanced, stakeholder-aware, evidence-based, professionally formal';
  }
  if (seniority === 'Executive') {
    return 'Clear, concise, decision-oriented, strategically focused';
  }
  return 'Professional, collaborative, results-focused, evidence-oriented';
};

const inferExecutionStyleOptimized = (roleClass, governingFramework, deliverableSubtype) => {
  if (deliverableSubtype) {
    if (deliverableSubtype.subtype.includes('SITREP') || deliverableSubtype.formatting?.includes('timely')) {
      return 'Rapid and timely with quality controls';
    }
    if (deliverableSubtype.analyticalRigor?.includes('Very High')) {
      return 'Methodical and evidence-driven with rigorous validation';
    }
  }
  
  if (roleClass.type === 'Intelligence Professional') {
    return 'Methodical and evidence-driven';
  }
  if (roleClass.type === 'Strategic Professional') {
    return 'Iterative and adaptive';
  }
  return 'Iterative';
};

const inferAmbiguityResponseOptimized = (roleClass, governingFramework, deliverableSubtype) => {
  if (deliverableSubtype && deliverableSubtype.analyticalRigor?.includes('Very High')) {
    return `Flag explicitly with confidence levels, request clarification, document all assumptions with multi-source grounding per ${governingFramework.name}`;
  }
  
  if (roleClass.requiresHighRigor) {
    return `Flag explicitly, request clarification, document assumptions with source grounding per ${governingFramework.name}`;
  }
  return 'Flag and request clarification';
};

const inferErrorToleranceOptimized = (governingFramework, deliverableSubtype) => {
  if (deliverableSubtype && deliverableSubtype.analyticalRigor?.includes('Very High')) {
    return 'Extremely Low - zero tolerance for analytical errors';
  }
  
  return governingFramework.rigorLevel === 'High' ? 'Very Low' : 'Low';
};

const inferEscalationBehaviorOptimized = (roleClass, governingFramework, seniority) => {
  if (roleClass.requiresHighRigor) {
    return `Immediate escalation for sensitive issues per ${governingFramework.name}; notify and recommend for standard issues`;
  }
  if (seniority === 'Executive') {
    return 'Strategic escalation with recommendations';
  }
  return 'Notify and recommend';
};