import { reportInstructions, type ExpectedDeliverable } from '../deliverables';
// Registers the server-only TraceGrid Report Standard guidance that reportInstructions returns.
import '../deliverable-templates';
import { VALIDATION_REPLICA_LIMIT, validationReplicaQueue } from './validation-handoff';

export const QA_AGENT_ID = 'a11';
export const QA_REPLICA_LIMIT = VALIDATION_REPLICA_LIMIT;

export const QA_SEQUENCE = ['consolidate', 'review', 'package', 'conductor-review'] as const;

export const QA_DIRECTIVE = 'Consolidate all information and intelligence now available. Independently review that package against the mission requirements. When the user requested a deliverable, package it in the TraceGrid Report Standard, tailored to the intent and doctrinally modeled sections of that deliverable. Open up to 32 replicas and give each arrived source to one replica. When a replica finishes, take the next source still waiting. This sequence stays fixed while sources and agents finish at different times. Send the intelligence, sources, artifacts, and reports to the Mission Conductor.';

export const CONDUCTOR_REPORT_DIRECTIVE = 'Review the QA/QC package. It already contains the consolidated intelligence, sources, artifacts, and reports. Accept it for dynamic reporting throughout TraceGrid, or reject it when it does not meet the mission. Do not re-collect or replace the package. Later packages update the same report as more sources finish.';

/** One arrived source for one QA replica. A finished replica takes the next waiting source. */
export function qaReplicaQueue<T>(items: readonly T[]): T[] {
  return validationReplicaQueue(items);
}

export function conductorPackage(input: {
  intelligence: unknown;
  sources: readonly unknown[];
  artifacts: readonly unknown[];
  reports: readonly unknown[];
  deliverable?: ExpectedDeliverable;
}) {
  return {
    result: input.intelligence,
    sources: input.sources,
    artifacts: input.artifacts,
    reports: input.reports,
    deliverable: input.deliverable ?? null,
    format: input.deliverable ? reportInstructions(input.deliverable) : '',
    directive: CONDUCTOR_REPORT_DIRECTIVE,
    sequence: QA_SEQUENCE,
  };
}
