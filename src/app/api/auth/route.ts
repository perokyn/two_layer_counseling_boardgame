import { z } from "zod";
import { api, HttpError } from "@/lib/server";
import { supabase } from "@/lib/supabase-server";
export async function POST(request: Request) {
  return api(request, async () => {
    const input = z
      .object({
        action: z.enum(["login", "register", "logout"]),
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
