import { redirect } from "next/navigation";
import { participant } from "@/lib/server";
import { configured } from "@/lib/supabase-server";
import { GameRoom } from "@/components/game-room";
export default async function Page({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  if (!configured()) redirect("/counselor/login");
  const { sessionId } = await params;
  let result;
  try {
    result = await participant(sessionId, "counselor");
  } catch {
    redirect("/counselor/login");
  }
  return <GameRoom role="counselor" initial={result.session} />;
}
