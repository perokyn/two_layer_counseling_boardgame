import { z } from "zod";
import { api, participant, pusher, HttpError } from "@/lib/server";
export async function POST(request: Request) {
  return api(request, async () => {
    const form = await request.formData();
    const channel = z
      .string()
      .regex(/^presence-session-[0-9a-f-]{36}$/)
      .parse(form.get("channel_name"));
    const socket = z
      .string()
      .regex(/^\d+\.\d+$/)
      .parse(form.get("socket_id"));
    const requestedRole = z
      .enum(["client", "counselor"])
      .parse(new URL(request.url).searchParams.get("role"));
    const id = z
      .string()
      .uuid()
      .parse(channel.slice("presence-session-".length));
    const { session, role } = await participant(id, requestedRole);
    if (session.status === "pending")
      throw new HttpError("The session is not ready.", 403);
    return pusher().authorizeChannel(socket, channel, {
      user_id: `${role}-${id}`,
      user_info: { role },
    });
  });
}
