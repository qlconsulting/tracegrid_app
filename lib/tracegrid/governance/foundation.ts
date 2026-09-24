import 'server-only';
import { createHash } from 'node:crypto';
import versionOne from './packages/v1.json';
import versionTwo from './packages/v2.json';
import { RuntimeFailure } from '../runtime/contracts';

export const ACTIVE_FOUNDATION_VERSION = '2';
export const FOUNDATION_IDS = ['mission_conductor_system_prompt', 'mission_conductor_behavioral_doctrine', 'mission_conductor_agent_specification', 'axiom_forge_methodology_rag'] as const;
const REFERENCE_ID = 'mission_conductor_implementation_requirements';
const releases: Record<string, { content: typeof versionOne; digest: string }> = {
  '1': { content: versionOne, digest: '3c66ffef17a250f546d48a416e46655b8ae265eaca1dfdb5fa739490cb44198e' },
  '2': { content: versionTwo, digest: '153bd0f1f1d892afd42453b45e15afa35f26ff724b693cd67d1a5199758680ec' },
};
const sha256 = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
const unavailable = () => new RuntimeFailure('not_configured', 'The locked Mission Conductor foundation is missing or failed its integrity check. An authorized application administrator must restore the approved package before execution.', 503);

/** Validate the entire approved release and every original document, without fallback. */
export function verifyFoundationPackage(value: unknown, expectedDigest: string): typeof versionOne {
  try {
    if (sha256(JSON.stringify(value)) !== expectedDigest) throw unavailable();
    const package_ = value as typeof versionOne;
    const ids: readonly string[] = [...FOUNDATION_IDS, REFERENCE_ID];
    if (package_.documents.length !== ids.length || new Set(package_.documents.map(document => document.id)).size !== ids.length) throw unavailable();
    for (const document of package_.documents) {
      if (!ids.includes(document.id) || document.classification !== (document.id === REFERENCE_ID ? 'implementation-reference' : 'governing') || !document.text.trim() || Buffer.byteLength(document.text, 'utf8') !== document.bytes || sha256(document.text) !== document.sha256) throw unavailable();
    }
    return structuredClone(package_);
  } catch { throw unavailable(); }
}
export function foundationPackage(version = ACTIVE_FOUNDATION_VERSION) {
  const release = Object.hasOwn(releases, version) ? releases[version] : undefined;
  if (!release) throw unavailable();
  return verifyFoundationPackage(release.content, release.digest);
}
export function foundationMetadata(version = ACTIVE_FOUNDATION_VERSION) {
  const { documents, ...metadata } = foundationPackage(version);
  return { ...metadata, sha256: releases[version].digest, status: ['LOCKED', 'ADMIN_EDIT_ONLY', 'ACTIVE', 'VERSIONED'], documents: documents.map(({ text: _text, ...document }) => document) };
}
export function foundationHistory() {
  return Object.keys(releases).map(version => ({ ...foundationMetadata(version), active: version === ACTIVE_FOUNDATION_VERSION }));
}

/** Only a1 receives the private foundation. Ordinary mission inputs cannot supply it. */
export function applyConductorFoundation(agentId: string, configuration: Record<string, unknown>, version = ACTIVE_FOUNDATION_VERSION): Record<string, unknown> {
  if (agentId !== 'a1') return configuration;
  const package_ = foundationPackage(version);
  const document = (id: string) => package_.documents.find(item => item.id === id)!.text;
  return {
    ...configuration,
    runArtifacts: { system: document(FOUNDATION_IDS[0]), doctrine: document(FOUNDATION_IDS[1]), spec: document(FOUNDATION_IDS[2]) },
    lockedFoundation: { id: package_.id, version, sha256: releases[version].digest, documentDigests: Object.fromEntries(package_.documents.filter(item => item.classification === 'governing').map(item => [item.id, item.sha256])), methodologyRag: document(FOUNDATION_IDS[3]) },
  };
}

/** Public execution receipts contain references, never the protected document bodies. */
export function foundationArtifacts(version = ACTIVE_FOUNDATION_VERSION) {
  const package_ = foundationPackage(version);
  const reference = (id: string) => {
    const document = package_.documents.find(item => item.id === id)!;
    return `a1 · Locked foundation v${version} · ${document.title}\nIntegration: ${id}\nSHA-256: ${document.sha256}\nThe approved document is applied server-side. This receipt does not expose its protected text.`;
  };
  return { system: reference(FOUNDATION_IDS[0]), doctrine: reference(FOUNDATION_IDS[1]), spec: reference(FOUNDATION_IDS[2]), model: `TraceGrid locked foundation v${version} (not generated)`, generatedAt: package_.importedAt, appliedAt: new Date().toISOString() };
}
