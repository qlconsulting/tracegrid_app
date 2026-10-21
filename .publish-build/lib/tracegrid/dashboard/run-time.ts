import type { StoredRun } from '../conductor/contracts';

const timestamp = (value: string | null | undefined) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
const display = (value: string) => value.slice(0, 19).replace('T', ' ') + ' UTC';

/** Recorded mission times, never intake search dates, polling time or an execution lease deadline. */
export function dashboardRunTimeRange(record: StoredRun) {
  const start = timestamp(record.run.createdAt);
  if (!start) return 'Run start not recorded';
  const ended = ['completed', 'failed', 'conditional', 'escalated', 'cancelled'].includes(record.run.status);
  const end = ended ? timestamp(record.lifecycle?.completedAt) ?? timestamp(record.run.updatedAt) : null;
  if (end && end >= start) return `${display(start)} — ${display(end)}`;
  if (ended) return `${display(start)} — End time not recorded`;
  const update = timestamp(record.run.updatedAt);
  const progress = ['blocked', 'indeterminate'].includes(record.run.status) ? 'Not finished' : 'Ongoing';
  return `${display(start)} — ${progress}${update && update >= start ? ` · Last recorded update: ${display(update)}` : ''}`;
}
