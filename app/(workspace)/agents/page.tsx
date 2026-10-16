import { redirect } from 'next/navigation';
import AgentOpsCenter from '@/components/tracegrid/pages/AgentOpsCenter';
import { verifiedIdentity } from '@/lib/tracegrid/runtime/identity';
import { administratorAgentDirectory } from '@/lib/tracegrid/admin-agent-directory';

export default async function AgentsPage() {
  const actor = await verifiedIdentity();
  if (!actor) redirect('/login');
  return <AgentOpsCenter agentDirectory={administratorAgentDirectory(actor)} />;
}
