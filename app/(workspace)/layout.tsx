import { redirect } from "next/navigation";
import { UserMenu } from "@/components/auth/user-menu";
import MainLayout from "@/components/tracegrid/components/layout/MainLayout";
import { WorkspaceProvider } from "@/components/tracegrid/WorkspaceProvider";
import { platformIdentity } from "@/lib/tracegrid/runtime/bootstrap";
export const dynamic = "force-dynamic";
export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const actor = await platformIdentity.authenticate();
  if (!actor) redirect("/login");
  return <WorkspaceProvider key={actor.workspaceSessionId} sessionId={actor.workspaceSessionId ?? 'legacy'}><MainLayout userMenu={<UserMenu />} accountRole={actor.role}>{children}</MainLayout></WorkspaceProvider>;
}
