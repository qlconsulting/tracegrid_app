export const MOCK_AGENTS = [
  { id: 'a1', name: 'Mission Conductor', role: 'Orchestration', task: 'Allocating sub-tasks to collectors', status: 'Active', progress: 85, confidence: 98, runtime: '4h 12m', lastActivity: '2m ago' },
  { id: 'a2', name: 'Planning Agent', role: 'Strategy', task: 'Idling', status: 'Standby', progress: 100, confidence: 95, runtime: '1h 05m', lastActivity: '1h ago' },
  { id: 'a3', name: 'Browser Collector', role: 'Collection', task: 'Scraping target domain lists', status: 'Active', progress: 42, confidence: 88, runtime: '2h 30m', lastActivity: '10s ago' },
  { id: 'a4', name: 'Signal Monitor', role: 'Monitoring', task: 'Listening for keyword spikes', status: 'Active', progress: 67, confidence: 91, runtime: '24h+', lastActivity: 'Just now' },
  { id: 'a5', name: 'Entity Discovery', role: 'Analysis', task: 'Resolving aliases in Doc-7A', status: 'Processing', progress: 23, confidence: 76, runtime: '0h 45m', lastActivity: '1m ago' },
  { id: 'a6', name: 'Validation Agent', role: 'Verification', task: 'Cross-referencing claims', status: 'Active', progress: 89, confidence: 94, runtime: '3h 10m', lastActivity: '5m ago' },
  { id: 'a7', name: 'Entity Research Agent', role: 'Research', task: 'Investigating linked corporate and personnel records', status: 'Active', progress: 58, confidence: 87, runtime: '1h 18m', lastActivity: 'Just now' },
  { id: 'a8', name: 'Artifact Extraction Agent', role: 'Extraction', task: 'Extracting entities and claims from incoming artifacts', status: 'Processing', progress: 74, confidence: 90, runtime: '0h 36m', lastActivity: '3m ago' },
  { id: 'a9', name: 'Local Reasoning Agent', role: 'Contextual Analysis', task: 'Interpreting regional signals through local cultural and operational context', status: 'Active', progress: 63, confidence: 84, runtime: '1h 06m', lastActivity: 'Just now' },
  { id: 'a10', name: 'Technical Analysis Agent', role: 'Technical Analysis', task: 'Assessing advanced equipment specifications and technical indicators', status: 'Processing', progress: 51, confidence: 89, runtime: '0h 52m', lastActivity: '2m ago' },
  { id: 'a11', name: 'QA/QC Agent', role: 'Quality Assurance', task: 'Verifying collection completeness and integrity before Mission Conductor review', status: 'Active', progress: 78, confidence: 96, runtime: '1h 42m', lastActivity: 'Just now' },
  { id: 'a12', name: 'Sentiment Analysis Agent', role: 'Sentiment Analysis', task: 'Assessing collected signal sentiment against mission success indicators', status: 'Processing', progress: 69, confidence: 86, runtime: '0h 48m', lastActivity: '4m ago' },
];

export const MOCK_AGENT_RUN_HISTORY = {
  a1: [
    { id: 'r1', activity: 'Rebalanced collector assignments', timestamp: '2m ago', status: 'Completed' },
    { id: 'r2', activity: 'Validated collection priority queue', timestamp: '18m ago', status: 'Completed' },
    { id: 'r3', activity: 'Issued collection activity directives', timestamp: '41m ago', status: 'Completed' },
  ],
  a2: [
    { id: 'r4', activity: 'Reviewed collection plan dependencies', timestamp: '1h ago', status: 'Completed' },
    { id: 'r5', activity: 'Prepared next planning cycle', timestamp: '2h ago', status: 'Completed' },
  ],
  a3: [
    { id: 'r6', activity: 'Captured target domain results', timestamp: '10s ago', status: 'Running' },
    { id: 'r7', activity: 'Normalized source metadata', timestamp: '12m ago', status: 'Completed' },
    { id: 'r8', activity: 'Validated crawl scope', timestamp: '29m ago', status: 'Completed' },
  ],
  a4: [
    { id: 'r9', activity: 'Detected monitored keyword spike', timestamp: 'Just now', status: 'Running' },
    { id: 'r10', activity: 'Updated signal watchlist', timestamp: '16m ago', status: 'Completed' },
  ],
  a5: [
    { id: 'r11', activity: 'Resolved entity aliases', timestamp: '1m ago', status: 'Running' },
    { id: 'r12', activity: 'Linked document references', timestamp: '22m ago', status: 'Completed' },
  ],
  a6: [
    { id: 'r13', activity: 'Cross-referenced source claims', timestamp: '5m ago', status: 'Completed' },
  ],
  a7: [
    { id: 'r14', activity: 'Mapped corporate ownership relationships', timestamp: 'Just now', status: 'Running' },
    { id: 'r15', activity: 'Queued personnel record research', timestamp: '14m ago', status: 'Completed' },
  ],
  a8: [
    { id: 'r16', activity: 'Extracted entities from artifact batch 18', timestamp: '3m ago', status: 'Running' },
    { id: 'r17', activity: 'Classified supporting source documents', timestamp: '19m ago', status: 'Completed' },
  ],
  a9: [
    { id: 'r18', activity: 'Reviewed regional context for Port Facility B reporting', timestamp: 'Just now', status: 'Running' },
    { id: 'r19', activity: 'Compared local terminology across collected sources', timestamp: '11m ago', status: 'Completed' },
  ],
  a10: [
    { id: 'r20', activity: 'Analyzed equipment imagery and specification indicators', timestamp: '2m ago', status: 'Running' },
    { id: 'r21', activity: 'Correlated technical signatures with known platforms', timestamp: '17m ago', status: 'Completed' },
  ],
  a11: [
    { id: 'r22', activity: 'Checked collection package integrity before conductor review', timestamp: 'Just now', status: 'Running' },
    { id: 'r23', activity: 'Verified source metadata and evidence completeness', timestamp: '9m ago', status: 'Completed' },
  ],
  a12: [
    { id: 'r24', activity: 'Scored signal sentiment against mission success criteria', timestamp: '4m ago', status: 'Running' },
    { id: 'r25', activity: 'Flagged adverse narrative trends in monitored sources', timestamp: '16m ago', status: 'Completed' },
  ],
};

export const MOCK_AGENT_FAILURE_ALERTS = [
  {
    id: 'failure-1',
    title: 'Source access retries exhausted',
    summary: 'The Browser Collector could not authenticate against a priority corporate-records source after three retry attempts.',
    agent: 'Browser Collector',
    severity: 'Critical',
    retryStatus: 'Escalated to QA/QC Agent',
    timestamp: '3m ago'
  },
  {
    id: 'failure-2',
    title: 'Entity resolution confidence below threshold',
    summary: 'Entity Discovery could not resolve a high-priority alias cluster within the required confidence threshold.',
    agent: 'Entity Discovery',
    severity: 'High',
    retryStatus: 'Retry 2 of 3 scheduled',
    timestamp: '11m ago'
  },
  {
    id: 'failure-3',
    title: 'Technical signature feed timeout',
    summary: 'The advanced equipment reference feed did not return a response during the current technical analysis cycle.',
    agent: 'Technical Analysis Agent',
    severity: 'High',
    retryStatus: 'Retry 1 of 3 scheduled',
    timestamp: '19m ago'
  }
];

export const MOCK_FEED = [
  { id: 'f1', timestamp: '10:42:05z', source: 'DarkWeb Forum', agent: 'Signal Monitor', summary: 'New alias detected for Target Alpha in secure communications board.', tags: ['Alias', 'High Priority'], entities: 3, priority: 'High' },
  { id: 'f2', timestamp: '10:38:12z', source: 'Corporate Registry', agent: 'Web Collector', summary: 'Shell company registration updated in Panama jurisdiction.', tags: ['Financial'], entities: 5, priority: 'Medium' },
  { id: 'f3', timestamp: '10:15:00z', source: 'News Aggregator', agent: 'Browser Collector', summary: 'Local news reports unusual activity at Port Facility B.', tags: ['Logistics', 'OSINT'], entities: 2, priority: 'Low' },
  { id: 'f4', timestamp: '09:55:30z', source: 'Social Media', agent: 'Signal Monitor', summary: 'Coordinated sentiment shift detected regarding Project X.', tags: ['Sentiment'], entities: 12, priority: 'Medium' },
];

export const MOCK_SIGNAL_ENTITY_LINKS = {
  f1: ['0', '3'],
  f2: ['1', '2', '5'],
  f3: ['0', '4'],
  f4: ['0']
};

export const MOCK_COLLECTION_ALERTS = [
  {
    id: 'alert-1',
    title: 'Priority alias signal detected',
    summary: 'A new Target Alpha alias matches the active entity-resolution watchlist.',
    source: 'DarkWeb Forum',
    timestamp: 'Just now',
    priority: 'High'
  },
  {
    id: 'alert-2',
    title: 'Collection coverage gap',
    summary: 'Restricted-source monitoring has not returned a corroborating record in the last 6 hours.',
    source: 'Specialized Data Sources',
    timestamp: '18m ago',
    priority: 'Medium'
  },
  {
    id: 'alert-3',
    title: 'Logistics activity spike',
    summary: 'Port Facility B mentions rose above the configured news-monitoring baseline.',
    source: 'News and Media Monitoring',
    timestamp: '34m ago',
    priority: 'Medium'
  }
];

export const MOCK_SOURCE_COVERAGE = [
  {
    id: 'corporate-records',
    name: 'Corporate and Commercial Records',
    coverage: 91,
    sources: 15,
    signals: 42,
    status: 'Strong',
    detail: 'Entity and ownership records provide consistent baseline coverage.'
  },
  {
    id: 'open-source',
    name: 'Open-Source Intelligence Feeds',
    coverage: 76,
    sources: 22,
    signals: 68,
    status: 'Adequate',
    detail: 'High collection volume; regional reporting remains uneven.'
  },
  {
    id: 'restricted-sources',
    name: 'Restricted and Obscure Sources',
    coverage: 38,
    sources: 8,
    signals: 11,
    status: 'Gap',
    detail: 'Corroborating records have not been observed within the current window.'
  }
];

export const MOCK_SOURCE_GAP_RECOMMENDATIONS = [
  {
    id: 'gap-1',
    priority: 'High',
    domain: 'Restricted and Obscure Sources',
    action: 'Expand corroborating financial-record collection',
    detail: 'Task specialized collectors to identify payment intermediaries and ownership records connected to Target Alpha.',
    impact: 'Raises restricted-source coverage from 38% toward the 65% threshold.',
    assignee: 'Validation Agent'
  },
  {
    id: 'gap-2',
    priority: 'Medium',
    domain: 'Open-Source Intelligence Feeds',
    action: 'Broaden regional logistics monitoring',
    detail: 'Add local port authority releases and regional transport reporting to the Port Facility B watchlist.',
    impact: 'Improves geographic coverage across the active logistics corridor.',
    assignee: 'Signal Monitor'
  },
  {
    id: 'gap-3',
    priority: 'Low',
    domain: 'Corporate and Commercial Records',
    action: 'Schedule ownership-record refresh',
    detail: 'Refresh jurisdictional filings for recently identified shell-company relationships.',
    impact: 'Maintains strong coverage and detects late registration changes.',
    assignee: 'Browser Collector'
  }
];

export const MOCK_REQUIREMENT_PRIORITIZATION_RULES = [
  {
    id: 'mission-impact',
    title: 'Mission Impact',
    description: 'Prioritize requirements that directly resolve the active mission objective.',
    weight: 40,
    status: 'Primary'
  },
  {
    id: 'time-sensitivity',
    title: 'Time Sensitivity',
    description: 'Elevate signals with expiring relevance, live movement, or short decision windows.',
    weight: 30,
    status: 'Active'
  },
  {
    id: 'coverage-gap',
    title: 'Coverage Gap',
    description: 'Increase priority when collection coverage falls below the required confidence threshold.',
    weight: 20,
    status: 'Active'
  },
  {
    id: 'corroboration',
    title: 'Corroboration Potential',
    description: 'Favor requirements likely to validate or challenge high-impact existing signals.',
    weight: 10,
    status: 'Supporting'
  }
];

export const MOCK_REQUIREMENT_STATUS = [
  {
    id: 'ir-01',
    title: 'Identify controlling entities in the supply-chain network',
    status: 'In Progress',
    owner: 'Entity Discovery',
    updated: '4m ago',
    progress: 68
  },
  {
    id: 'ir-02',
    title: 'Monitor Port Facility B logistics activity',
    status: 'Active',
    owner: 'Signal Monitor',
    updated: 'Just now',
    progress: 84
  },
  {
    id: 'ir-03',
    title: 'Corroborate restricted-source financial records',
    status: 'At Risk',
    owner: 'Validation Agent',
    updated: '18m ago',
    progress: 35
  },
  {
    id: 'ir-04',
    title: 'Map newly identified Target Alpha aliases',
    status: 'Complete',
    owner: 'Browser Collector',
    updated: '31m ago',
    progress: 100
  }
];

export const MOCK_EVIDENCE = [
  { id: 'e1', headline: 'Financial Transaction Ledger Q3', summary: 'Leaked ledger showing transfers between known front companies.', entities: ['Corp A', 'Bank B', 'Person X'], sources: 2, confidence: 92, date: '2023-10-15' },
  { id: 'e2', headline: 'Satellite Imagery Port B', summary: 'Vessel loading sequence contradicts official manifest.', entities: ['Vessel Y', 'Port B'], sources: 1, confidence: 88, date: '2023-10-14' },
  { id: 'e3', headline: 'Intercepted Comms Transcript', summary: 'Discussion of timeline acceleration for Project Omega.', entities: ['Person Z', 'Project Omega'], sources: 3, confidence: 75, date: '2023-10-12' },
];

export const MOCK_EVIDENCE_CORROBORATION = [
  {
    evidenceId: 'e1',
    status: 'Corroborated',
    claim: 'Transfers between the identified front companies were coordinated through Bank B during Q3.',
    sources: [
      { id: 'e1-s1', name: 'Corporate Registry Filing', stance: 'Supports', confidence: 94, detail: 'Confirms common beneficial ownership across both entities.' },
      { id: 'e1-s2', name: 'Payment Network Record', stance: 'Supports', confidence: 89, detail: 'Matches ledger transaction amounts and counterparties.' },
      { id: 'e1-s3', name: 'Open-source Reporting', stance: 'Pending', confidence: 61, detail: 'Collection queued for independent timeline validation.' }
    ]
  },
  {
    evidenceId: 'e2',
    status: 'Partially Corroborated',
    claim: 'The observed vessel loading sequence is inconsistent with the declared manifest.',
    sources: [
      { id: 'e2-s1', name: 'Port Authority Notice', stance: 'Supports', confidence: 82, detail: 'Shows berth timing consistent with imagery observations.' },
      { id: 'e2-s2', name: 'Declared Cargo Manifest', stance: 'Conflicts', confidence: 68, detail: 'Lists a cargo volume below the observed loading estimate.' },
      { id: 'e2-s3', name: 'AIS Movement Feed', stance: 'Pending', confidence: 57, detail: 'Awaiting a complete vessel movement history.' }
    ]
  },
  {
    evidenceId: 'e3',
    status: 'Partially Corroborated',
    claim: 'Project Omega activity was accelerated ahead of the previously assessed timeline.',
    sources: [
      { id: 'e3-s1', name: 'Related Communications Intercept', stance: 'Supports', confidence: 79, detail: 'References an expedited operational milestone.' },
      { id: 'e3-s2', name: 'Project Planning Record', stance: 'Supports', confidence: 74, detail: 'Shows an updated schedule with earlier delivery dates.' },
      { id: 'e3-s3', name: 'Human Source Report', stance: 'Pending', confidence: 52, detail: 'Validation review is in progress for source reliability.' }
    ]
  }
];

export const MOCK_EXPORT_PACKAGES = [
  {
    id: 'package-e1',
    evidenceId: 'e1',
    status: 'Ready',
    format: 'PDF dossier · 2.4 MB',
    generated: '18m ago',
    contents: ['Evidence summary and confidence assessment', '2 linked source records', 'Entity references and validation lineage']
  },
  {
    id: 'package-e2',
    evidenceId: 'e2',
    status: 'Draft',
    format: 'PDF dossier · 1.8 MB',
    generated: 'Not generated',
    contents: ['Evidence summary and confidence assessment', '1 linked source record', 'Entity references and validation lineage']
  },
  {
    id: 'package-e3',
    evidenceId: 'e3',
    status: 'Ready',
    format: 'PDF dossier · 3.1 MB',
    generated: '42m ago',
    contents: ['Evidence summary and confidence assessment', '3 linked source records', 'Entity references and validation lineage']
  }
];

export const MOCK_PIPELINE_STEPS = [
  { id: 1, name: 'Source Integrity', status: 'completed', progress: 100, agent: 'Validation Agent', duration: '12s' },
  { id: 2, name: 'Temporal Verification', status: 'completed', progress: 100, agent: 'Validation Agent', duration: '45s' },
  { id: 3, name: 'Entity Resolution', status: 'active', progress: 65, agent: 'Entity Discovery', duration: '2m 10s' },
  { id: 4, name: 'Multi-source Corroboration', status: 'pending', progress: 0, agent: 'Synthesis Agent', duration: '-' },
  { id: 5, name: 'Narrative Consistency', status: 'pending', progress: 0, agent: 'Synthesis Agent', duration: '-' },
];

export const MOCK_SIGNAL_VALIDATION_QUEUE = [
  {
    id: 'sv-014',
    title: 'Port Facility B container transfer',
    source: 'Satellite Imagery',
    timestamp: '10:42Z',
    confidence: 82,
    priority: 'High',
    stage: 'Entity Resolution'
  },
  {
    id: 'sv-021',
    title: 'Target Alpha alias reference',
    source: 'DarkWeb Forum',
    timestamp: '10:38Z',
    confidence: 71,
    priority: 'High',
    stage: 'Source Integrity'
  },
  {
    id: 'sv-033',
    title: 'Front company registration change',
    source: 'Corporate Registry',
    timestamp: '10:15Z',
    confidence: 64,
    priority: 'Medium',
    stage: 'Temporal Verification'
  },
  {
    id: 'sv-047',
    title: 'Project Omega timeline statement',
    source: 'Intercepted Comms',
    timestamp: '09:55Z',
    confidence: 58,
    priority: 'Medium',
    stage: 'Corroboration'
  }
];