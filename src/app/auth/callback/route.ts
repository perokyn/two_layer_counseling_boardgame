import { createServerClient } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { getRequestOrigin, safeRedirectPath } from "@/lib/request-origin";

const OTP_TYPES: readonly EmailOtpType[] = [
  "recovery",
  "signup",
  "invite",
  "magiclink",
  "email_change",
  "email",
];

export async function GET(request: NextRequest) {
  const origin = getRequestOrigin(request) ?? new URL(request.url).origin;
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const typeParam = searchParams.get("type");
  const next = safeRedirectPath(
    searchParams.get("next"),
    "/counselor/reset-password",
  );

  const errorRedirect = (reason: string) =>
    NextResponse.redirect(
      new URL(
        `/counselor/forgot-password?error=${encodeURIComponent(reason)}`,
        origin,
      ),
    );

  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return errorRedirect("unconfigured");
  }

  if (searchParams.get("error")) {
    return errorRedirect("expired");
  }

  const response = NextResponse.redirect(new URL(next, origin));
  const db = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (changes) => {
          changes.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  if (code) {
    const { error } = await db.auth.exchangeCodeForSession(code);
    if (!error) return response;
    return errorRedirect("expired");
  }

  if (tokenHash && typeParam && OTP_TYPES.includes(typeParam as EmailOtpType)) {
    const { error } = await db.auth.verifyOtp({
      token_hash: tokenHash,
      type: typeParam as EmailOtpType,
    });
    if (!error) return response;
    return errorRedirect("expired");
  }

  return errorRedirect("invalid");
}
