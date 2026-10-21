import { redirect } from "next/navigation";
import { UserMenu } from "@/components/auth/user-menu";
import MainLayout from "@/components/tracegrid/components/layout/MainLayout";
import { IntelligenceDictionaryProvider } from "@/components/tracegrid/intelligence-dictionary";
import { WorkspaceProvider } from "@/components/tracegrid/WorkspaceProvider";
import { TRACEGRID_TENANT_ID } from "@/lib/tracegrid/intelligence/tenant";
import { platformIdentity } from "@/lib/tracegrid/runtime/bootstrap";
export const dynamic = "force-dynamic";
export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const actor = await platformIdentity.authenticate();
  if (!actor) redirect("/login");
  const sessionId = actor.workspaceSessionId ?? 'legacy';
  return <WorkspaceProvider key={sessionId} sessionId={sessionId}><IntelligenceDictionaryProvider sessionId={sessionId} tenantId={TRACEGRID_TENANT_ID}><MainLayout userMenu={<UserMenu />} accountRole={actor.role}>{children}</MainLayout></IntelligenceDictionaryProvider></WorkspaceProvider>;
}
