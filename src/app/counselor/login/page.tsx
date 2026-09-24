import { Shell } from "@/components/shell";
import { AuthForm } from "@/components/auth-form";
import { configured } from "@/lib/supabase-server";
export default function Page() {
  return (
    <Shell>
      <AuthForm mode="login" configured={configured()} />
    </Shell>
  );
}
