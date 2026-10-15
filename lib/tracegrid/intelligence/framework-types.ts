export type ReferenceFramework = 'DISARM Red' | 'DISARM Blue' | 'ATT&CK Enterprise';
export type FrameworkBaseline = {
  framework: ReferenceFramework; key: string; version: string; sourceUrl: string;
  sourceCommit: string; sourceSha256: string; licenseNotice: string;
};
export type FrameworkReference = {
  framework: ReferenceFramework; version: string; kind: 'phase' | 'tactic' | 'technique' | 'countermeasure' | 'mitigation';
  id: string; name: string; summary: string; sourceUrl: string;
  parentId?: string; tacticIds?: string[]; phaseIds?: string[]; relatedIds?: string[];
  platforms?: string[]; sourceScope?: string; unresolvedSourceIds?: string[];
};
/** Only public standards. Internal mappings, collectors and report routing have no field in this projection. */
export type FrameworkDictionary = {
  revision: 'framework-reference-v1'; fetchedAt: string; baselines: FrameworkBaseline[];
  records: FrameworkReference[]; awaitingActivation: ReferenceFramework[];
};
export type FrameworkSection = { status: 'ready'; dictionary: FrameworkDictionary } | { status: 'unavailable'; notice: string };
