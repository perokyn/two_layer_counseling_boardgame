import { api, counselor, HttpError } from "@/lib/server";
import { setupSchema } from "@/lib/validation";
export async function GET(request: Request) {
  return api(request, async () => {
    const { db } = await counselor();
    const { data, error } = await db
      .from("game_sessions")
      .select("*")
      .neq("status", "finished")
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) throw new HttpError("Unable to load sessions.", 500);
    return data;
  });
}
export async function POST(request: Request) {
  return api(request, async () => {
    const { db, user } = await counselor();
    const input = setupSchema.parse(await request.json());
    const { data, error } = await db
      .from("game_sessions")
      .insert({
        counselor_id: user.id,
        client_number: input.client_number,
        attached_questions: input.questions,
        step_count: input.step_count,
        status: "pending",
      })
      .select("*")
      .single();
    if (error) throw new HttpError("Unable to create session.", 500);
    return data;
  });
}
