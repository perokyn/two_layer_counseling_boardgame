import { Shell } from "@/components/shell";
import { AuthForm } from "@/components/auth-form";
import { configured } from "@/lib/supabase-server";

const ERRORS: Record<string, string> = {
  expired: "Your reset link has expired or was already used. Request a new link below.",
  invalid: "That password reset link is invalid. Request a new link below.",
  unconfigured: "Password reset requires Supabase configuration.",
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const initialError = error ? (ERRORS[error] ?? ERRORS.invalid) : "";
  return (
    <Shell>
      <AuthForm
        mode="forgot"
        configured={configured()}
        initialError={initialError}
      />
    </Shell>
  );
}
