import { z } from "zod";
import { api, counselor, HttpError } from "@/lib/server";
import { questionsSchema } from "@/lib/validation";
export async function GET(request: Request) {
  return api(request, async () => {
    const { db } = await counselor();
    const { data, error } = await db
      .from("questionnaires")
      .select("id,title,questions")
      .order("updated_at", { ascending: false });
    if (error) throw new HttpError("Unable to load questionnaires.", 500);
    return data;
  });
}
export async function POST(request: Request) {
  return api(request, async () => {
    const { db, user } = await counselor();
    const input = z
      .object({
        title: z.string().trim().min(1).max(150),
        questions: questionsSchema,
      })
      .parse(await request.json());
    const { error } = await db.from("questionnaires").upsert(
      {
        ...input,
        questions: input.questions.map((q, i) => ({ ...q, order: i })),
        storage_key: `questionaries/${input.title}`,
        counselor_id: user.id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "counselor_id,title" },
    );
    if (error) throw new HttpError("Unable to save questionnaire.", 500);
    return { ok: true };
  });
}
