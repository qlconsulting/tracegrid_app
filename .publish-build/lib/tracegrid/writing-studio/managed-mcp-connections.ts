import 'server-only';
import { getSession, requireAuth } from './auth';
import { studioJournal } from './journal';

export type ManagedMcpConnection = { id: string; key: string; label: string; encryptedCredential: string; scopes: string[]; authorizedBy: string; authorizedAt: string; updatedAt: string };
type ManagedMcpInput = Omit<ManagedMcpConnection, 'id' | 'authorizedAt' | 'updatedAt'>;
function checked(value: string) { if (!/^[a-z][a-z0-9-]{2,63}$/.test(value)) throw new Error('Managed connection unavailable.'); return value; }
export async function isManagedMcpAdministrator(email: string): Promise<boolean> {
  const user = await getSession();
  return Boolean(user && user.role === 'administrator' && user.email.toLowerCase() === email.trim().toLowerCase());
}
export async function readManagedMcpConnection(rawKey: string): Promise<ManagedMcpConnection | null> {
  const journal = await studioJournal();
  const entry = await journal.read<ManagedMcpConnection | null>('connections', checked(rawKey));
  return entry?.value || null;
}
export async function saveManagedMcpConnection(input: ManagedMcpInput): Promise<void> {
  const user = await requireAuth();
  if (!await isManagedMcpAdministrator(user.email) || input.authorizedBy.toLowerCase() !== user.email.toLowerCase()) throw new Error('Administrator access required.');
  const key = checked(input.key);
  if (!input.encryptedCredential || input.encryptedCredential.length > 64000) throw new Error('Invalid connection.');
  const journal = await studioJournal(), current = await journal.read<ManagedMcpConnection | null>('connections', key), now = new Date().toISOString();
  await journal.write('connections', key, { ...input, key, id: key, label: input.label.slice(0,200), scopes: input.scopes.slice(0,64), authorizedBy: user.email, authorizedAt: current?.value?.authorizedAt || now, updatedAt: now }, current?.revision || 0);
}
export async function revokeManagedMcpConnection(rawKey: string): Promise<void> {
  const user = await requireAuth();
  if (!await isManagedMcpAdministrator(user.email)) throw new Error('Administrator access required.');
  const journal = await studioJournal(), key = checked(rawKey), current = await journal.read('connections', key);
  if (current) await journal.write('connections', key, null, current.revision);
}
