import 'server-only';
import { requireAuth } from './auth';
import { savedReports } from './document-assets';
import type { ClientProfile, WorkspaceData } from '@/vendor/writing-studio/lib/workspace-actions';
import { NCB_JOURNAL_UNAVAILABLE } from '@/lib/tracegrid/runtime/nocodebackend-journal';

export async function getStudioProfile(userId: string, email: string): Promise<ClientProfile> {
  const user = await requireAuth();
  if (user.id !== userId || user.email !== email) throw new Error('Document access unavailable.');
  return { id: user.id, executiveName: user.email, executiveLinkedIn: '', organization: '', website: '', audience: '', coreOffer: '', priorities: '', brandTone: '', preferredChannels: [] };
}
export async function loadWritingStudioData(): Promise<Pick<WorkspaceData, 'profile' | 'chatIdentity' | 'articles'> & { storageNotice?: string }> {
  const user = await requireAuth();
  const profile = await getStudioProfile(user.id, user.email);
  try {
    const reports = await savedReports();
    return { profile, chatIdentity: user.id, articles: reports.map(entry => ({ id: entry.key, title: entry.value.report.title, copy: entry.value.report.content, status: 'Saved', type: 'Document', scheduledDate: entry.savedAt })) };
  } catch (error) {
    return { profile, chatIdentity: user.id, articles: [], storageNotice: error instanceof Error && error.message === NCB_JOURNAL_UNAVAILABLE ? error.message : 'Saved report documents are unavailable. Previously saved data was not read or deleted.' };
  }
}
