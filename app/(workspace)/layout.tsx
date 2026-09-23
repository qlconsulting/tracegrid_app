import { redirect } from "next/navigation";
import { UserMenu } from "@/components/auth/user-menu";
import MainLayout from "@/components/tracegrid/components/layout/MainLayout";
import { WorkspaceProvider } from "@/components/tracegrid/WorkspaceProvider";
import { platformIdentity } from "@/lib/tracegrid/runtime/bootstrap";
export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  if (!await platformIdentity.authenticate()) redirect("/login");
  return <WorkspaceProvider><MainLayout userMenu={<UserMenu />}>{children}</MainLayout></WorkspaceProvider>;
}
