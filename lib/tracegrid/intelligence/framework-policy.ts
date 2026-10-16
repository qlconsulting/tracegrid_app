export const CLOSED_FRAMEWORK_TABLES = {
  tbljc94WfxKQW1NHjsp: 'Reference Framework Versions',
  tblSWYvCE9xRsGCawME: 'DISARM Phases',
  tbl8AwoT3Khob4oEhiJ: 'DISARM Tactics',
  tblWtYhhfm0IH8ctH7I: 'DISARM Techniques (Red)',
  tblYSi2WIqAasC8nPTz: 'DISARM Countermeasures (Blue)',
  tblWOL2ANagY18ok33J: 'ATT&CK Tactics',
  tblxnMkmTceH94aBVYb: 'ATT&CK Techniques',
  tblNfsQgboig5wNAgDW: 'ATT&CK Mitigations',
  tblmSAwuJRigFwl8xws: 'TraceGrid Technique Mapping',
} as const;
const identities = new Set<string>([...Object.keys(CLOSED_FRAMEWORK_TABLES), ...Object.values(CLOSED_FRAMEWORK_TABLES), 'DISARM', 'DISARM Red', 'DISARM Blue', 'ATT&CK Enterprise', 'MITRE ATT&CK', 'MITRE ATT&CK Enterprise'].map(value => value.trim().toLowerCase()));
/** Closed external standards and their private overlay never enter mission writes or operational overrides. */
export const isClosedFrameworkTable = (table: string) => identities.has(table.trim().toLowerCase());
export function assertFrameworkWriteForbidden(table: string) {
  if (isClosedFrameworkTable(table)) throw new Error('Framework reference tables accept administrator imports only.');
}
