import { z } from "zod";
import { NextResponse } from "next/server";
import { api, clientToken, HttpError, broadcast } from "@/lib/server";
import { admin } from "@/lib/supabase-server";
export async function POST(request: Request) {
  return api(request, async () => {
    const input = z
      .object({
        name: z.string().trim().min(1).max(100),
        code: z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z2-9]{10}$/),
      })
      .parse(await request.json());
    // Verify token configuration before consuming an invitation.
    await clientToken("configuration-check", input.name);
    const { data, error } = await admin().rpc(
      "validate_and_claim_session_code",
      { p_code: input.code, p_client_name: input.name },
    );
    if (error) throw new HttpError("Unable to join. Please try again.", 500);
    const result = data?.[0];
    if (!result?.success)
      throw new HttpError(
        (
          {
            INVALID_CODE: "This code is invalid.",
            CODE_ALREADY_USED: "This code has already been used.",
            CODE_EXPIRED:
              "This code has expired. Ask your counselor for a new code.",
            NOT_READY: "This session is not ready to join.",
          } as Record<string, string>
        )[result?.error_code] ?? "Unable to join.",
      );
    const token = await clientToken(result.session_id, input.name);
    const response = NextResponse.json({ sessionId: result.session_id });
    response.cookies.set("client_session_token", token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 6 * 60 * 60,
    });
    const { data: session } = await admin()
      .from("game_sessions")
      .select("*")
      .eq("id", result.session_id)
      .single();
    if (session) await broadcast(session);
    return response;
  });
}
