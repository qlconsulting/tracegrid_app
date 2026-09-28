import { missionDraftSchema, type Mission } from '../intelligence-types';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
const digest=(value:unknown)=>bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(value))));
import { intakeSnapshot } from './qualification';

/** Use the same schema field ordering as the HTTP endpoints when binding a
 * prepared mission to its review. Suggestions can append new fields after the
 * intake field; schema parsing moves them without changing their values. */
export function preparedIntakeDigest(mission: Mission): string {
  return digest(intakeSnapshot(missionDraftSchema.parse(mission)));
}

/** Preserve exact legacy matches while allowing the current validated shape.
 * Both hashes cover every field in the existing governed snapshot. */
export function matchesIntakeDigest(hash: string, mission: Mission): boolean {
  return hash === digest(intakeSnapshot(mission)) || hash === preparedIntakeDigest(mission);
}
