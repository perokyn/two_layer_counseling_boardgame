import { Shell } from "@/components/shell";
import { AuthForm } from "@/components/auth-form";
import { configured, supabase } from "@/lib/supabase-server";

export default async function Page() {
  const isConfigured = configured();
  let hasSession = false;
  if (isConfigured) {
    const db = await supabase();
    const {
      data: { user },
    } = await db.auth.getUser();
    hasSession = Boolean(user);
  }
  return (
    <Shell>
      <AuthForm
        mode="reset"
        configured={isConfigured}
        hasSession={hasSession}
      />
    </Shell>
  );
}
