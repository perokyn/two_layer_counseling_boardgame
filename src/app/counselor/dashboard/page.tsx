import { redirect } from "next/navigation";
import { configured, supabase } from "@/lib/supabase-server";
import { Dashboard } from "@/components/dashboard";
export const dynamic = "force-dynamic";
export default async function Page() {
  if (!configured()) redirect("/counselor/login");
  const {
    data: { user },
  } = await (await supabase()).auth.getUser();
  if (!user) redirect("/counselor/login");
  return <Dashboard />;
}
