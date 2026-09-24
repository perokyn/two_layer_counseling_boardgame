import { redirect } from "next/navigation";
import { participant, publicSession } from "@/lib/server";
import { configured } from "@/lib/supabase-server";
import { GameRoom } from "@/components/game-room";
export default async function Page({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  if (!configured()) redirect("/client/login");
  const { sessionId } = await params;
  let result;
  try {
    result = await participant(sessionId, "client");
  } catch {
    redirect("/client/login");
  }
  return <GameRoom role="client" initial={publicSession(result.session)} />;
}
