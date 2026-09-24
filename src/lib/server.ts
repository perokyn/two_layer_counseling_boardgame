import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { NextResponse } from "next/server";
import Pusher from "pusher";
import { admin, supabase } from "./supabase-server";
import type { Role, SessionView } from "./game";
import { hasValidRequestOrigin } from "./request-origin";
export class HttpError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export async function counselor() {
  const db = await supabase();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) throw new HttpError("Please sign in as a counselor.", 401);
  return { user, db };
}
function key() {
  const secret = process.env.CLIENT_JWT_SECRET;
  if (!secret || secret.length < 32)
    throw new Error(
      "Set CLIENT_JWT_SECRET to a random secret of at least 32 characters.",
    );
  return new TextEncoder().encode(secret);
}
export async function clientToken(sessionId: string, clientName: string) {
  return new SignJWT({ sessionId, clientName, role: "client" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setIssuer("counseling-journey")
    .setAudience("game-client")
    .setExpirationTime("6h")
    .sign(key());
}
export async function clientIdentity() {
  const token = (await cookies()).get("client_session_token")?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), {
      algorithms: ["HS256"],
      issuer: "counseling-journey",
      audience: "game-client",
    });
    return payload.role === "client" && typeof payload.sessionId === "string"
      ? payload
      : null;
  } catch {
    return null;
  }
}
export async function participant(id: string, requestedRole?: Role) {
  const { data: session, error } = await admin()
    .from("game_sessions")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error || !session) throw new HttpError("Session not found.", 404);
  if (requestedRole !== "client") {
    const db = await supabase();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (user?.id === session.counselor_id)
      return { session, role: "counselor" as Role };
  }
  if (requestedRole !== "counselor") {
    const identity = await clientIdentity();
    if (identity?.sessionId === id && session.is_used)
      return { session, role: "client" as Role };
  }
  throw new HttpError("You do not have access to this session.", 403);
}
export function publicSession(s: SessionView): SessionView {
  return {
    id: s.id,
    status: s.status,
    board_config: s.board_config,
    game_state: s.game_state,
    version: s.version,
    client_name: s.client_name,
  };
}
export function pusher() {
  return new Pusher({
    appId: process.env.PUSHER_APP_ID!,
    secret: process.env.PUSHER_SECRET!,
    key: process.env.NEXT_PUBLIC_PUSHER_KEY!,
    cluster: process.env.NEXT_PUBLIC_PUSHER_CLUSTER!,
    useTLS: true,
  });
}
export async function broadcast(s: SessionView) {
  if (!process.env.PUSHER_APP_ID) return;
  try {
    // Small revision events avoid Pusher's payload limit and never distribute clinical notes.
    await pusher().trigger(`presence-session-${s.id}`, "game-state-sync", {
      version: s.version,
      status: s.status,
      game_state: s.game_state,
    });
  } catch {
    console.error(
      "Live notification failed; participants will recover state by polling.",
    );
  }
}
export async function cas(
  id: string,
  version: number,
  patch: Record<string, unknown>,
) {
  const { data, error } = await admin()
    .from("game_sessions")
    .update({
      ...patch,
      version: version + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("version", version)
    .select("*")
    .maybeSingle();
  if (error) throw new HttpError("Could not save the session.", 500);
  if (!data)
    throw new HttpError("The session changed. Refresh and try again.", 409);
  await broadcast(data);
  return data;
}
export async function api(request: Request, fn: () => Promise<unknown>) {
  try {
    if (request.method !== "GET") {
      if (!hasValidRequestOrigin(request))
        throw new HttpError("Cross-origin request rejected.", 403);
    }
    const result = await fn();
    return result instanceof Response
      ? result
      : NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof HttpError)
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    if (error instanceof Error && error.name === "ZodError")
      return NextResponse.json(
        { error: "Check your input and try again." },
        { status: 400 },
      );
    console.error(
      "Request failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return NextResponse.json(
      {
        error:
          "The request could not be completed. Check the server configuration and try again.",
      },
      { status: 500 },
    );
  }
}
