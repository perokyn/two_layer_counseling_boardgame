import { Shell } from "@/components/shell";
import { AuthForm } from "@/components/auth-form";
import { configured } from "@/lib/supabase-server";
import { sanitizeJoinCode } from "@/lib/invite";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const { code } = await searchParams;
  return (
    <Shell brandLink={false} actions={null}>
      <AuthForm
        mode="client"
        configured={configured()}
        initialCode={sanitizeJoinCode(code)}
      />
    </Shell>
  );
}
