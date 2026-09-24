import sanitize from "sanitize-html";
import { z } from "zod";
import { api, counselor, HttpError } from "@/lib/server";
export async function GET(request: Request) {
  return api(request, async () => {
    const { db, user } = await counselor();
    const number = z
      .string()
      .trim()
      .min(1)
      .max(100)
      .parse(new URL(request.url).searchParams.get("client_number"));
    const { data, error } = await db
      .from("client_notes")
      .select("content_html")
      .eq("counselor_id", user.id)
      .eq("client_number", number)
      .maybeSingle();
    if (error) throw new HttpError("Unable to load notes.", 500);
    return { content_html: data?.content_html ?? "" };
  });
}
export async function POST(request: Request) {
  return api(request, async () => {
    const { db, user } = await counselor();
    const input = z
      .object({
        client_number: z.string().trim().min(1).max(100),
        content_html: z.string().max(100_000),
      })
      .parse(await request.json());
    const { error } = await db.from("client_notes").upsert(
      {
        ...input,
        content_html: sanitize(input.content_html, {
          allowedTags: [
            "p",
            "br",
            "strong",
            "em",
            "s",
            "h2",
            "h3",
            "ul",
            "ol",
            "li",
            "blockquote",
            "hr",
          ],
          allowedAttributes: {},
        }),
        counselor_id: user.id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "counselor_id,client_number" },
    );
    if (error) throw new HttpError("Unable to save notes.", 500);
    return { ok: true };
  });
}
