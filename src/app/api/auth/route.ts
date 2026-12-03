import { z } from "zod";
import { api, HttpError } from "@/lib/server";
import { getRequestOrigin } from "@/lib/request-origin";
import { supabase } from "@/lib/supabase-server";
export async function POST(request: Request) {
  return api(request, async () => {
    const input = z
      .object({
        action: z.enum(["login", "register", "logout", "forgot", "reset"]),
        email: z.string().email().optional(),
        password: z.string().min(8).max(128).optional(),
      })
      .parse(await request.json());
    const db = await supabase();
    if (input.action === "logout") {
      const { error } = await db.auth.signOut();
      if (error) throw new HttpError("Logout failed. Please retry.");
      return { ok: true };
    }
    if (input.action === "forgot") {
      if (!input.email) throw new HttpError("Enter your email address.");
      const origin = getRequestOrigin(request);
      if (!origin) throw new HttpError("Invalid request host.", 400);
      const { error } = await db.auth.resetPasswordForEmail(input.email, {
        redirectTo: `${origin}/auth/callback?next=/counselor/reset-password`,
      });
      if (error) throw new HttpError(error.message, error.status ?? 400);
      return { ok: true };
    }
    if (input.action === "reset") {
      if (!input.password)
        throw new HttpError("Enter a new password of at least 8 characters.");
      const {
        data: { user },
      } = await db.auth.getUser();
      if (!user)
        throw new HttpError(
          "Your reset link has expired. Please request a new one.",
          401,
        );
      const { error } = await db.auth.updateUser({
        password: input.password,
      });
      if (error) throw new HttpError(error.message, 400);
      return { ok: true };
    }
    if (!input.email || !input.password)
      throw new HttpError("Enter your email and password.");
    const { data, error } =
      input.action === "login"
        ? await db.auth.signInWithPassword({
            email: input.email,
            password: input.password,
          })
        : await db.auth.signUp({
            email: input.email,
            password: input.password,
          });
    if (error) throw new HttpError(error.message, 400);
    return { ok: true, confirmationRequired: !data.session };
  });
}
