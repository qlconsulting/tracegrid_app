import 'server-only';
import { requireAuth } from './auth';
import { savedReports } from './document-assets';
import { clientSafeChatText } from '@/vendor/writing-studio/lib/general-chat-policy';
import type { ClientProfile } from '@/vendor/writing-studio/lib/workspace-actions';
import type { GeneralChatPersona } from '@/vendor/writing-studio/lib/general-chat-tools';

export async function loadGeneralChatContext(profile: ClientProfile | null, _persona: GeneralChatPersona, question: string) {
  const user = await requireAuth();
  if (profile && profile.id !== user.id) throw new Error('Document access unavailable.');
  const limitations = ['Only this account’s saved report documents are available in this tab. Business notes, leads, websites, other analyst tools and mission workspaces are not connected to this studio. Saved references do not establish a fresh external review.'];
  if (!/\b(?:my|our|workspace|saved|assets?|files?|documents?|drafts?|records?)\b/i.test(question)) return { profile: null, relevantRecords: [], limitations: [] };
  try {
    const terms = question.toLowerCase().match(/[a-z0-9]{3,}/g)?.filter(term => !['the','and','for','our','show','find','list','saved','workspace','documents'].includes(term)).slice(0,24) || [];
    const reports = await savedReports(30);
    return { profile: null, relevantRecords: reports.filter(entry => !terms.length || terms.some(term => `${entry.value.report.title} ${entry.value.report.content}`.toLowerCase().includes(term))).slice(0,12).map(entry => ({ kind: 'article', title: clientSafeChatText(entry.value.report.title), content: clientSafeChatText(entry.value.report.content).slice(0,2200), date: entry.savedAt })), limitations };
  } catch { return { profile: null, relevantRecords: [], limitations: [...limitations, 'Document records could not be loaded'] }; }
}
