import { administrativeView } from '@/lib/tracegrid/runtime/customer-view';
import { redirect } from "next/navigation";
import SystemAdmin from "@/components/tracegrid/pages/SystemAdmin";
import { platformIdentity } from "@/lib/tracegrid/runtime/bootstrap";

export default async function AdminPage() {
  const actor = await platformIdentity.authenticate();
  if (!actor) redirect("/login");
  if (!administrativeView(actor)) redirect("/");
  return <SystemAdmin />;
}
