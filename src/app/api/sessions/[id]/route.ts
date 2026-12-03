import { randomInt } from "node:crypto";
import { z } from "zod";
import { api, participant, publicSession, cas, HttpError } from "@/lib/server";
import { generateBoard, initialState, roll, dismiss } from "@/lib/game";
import { setupSchema } from "@/lib/validation";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context) {
  return api(request, async () => {
    const { id } = await context.params;
    const role = z
      .enum(["client", "counselor"])
      .parse(new URL(request.url).searchParams.get("role"));
    const { session } = await participant(id, role);
    return role === "counselor" ? session : publicSession(session);
  });
}
export async function POST(request: Request, context: Context) {
  return api(request, async () => {
    const { id } = await context.params;
    const input = z
      .object({
        action: z.enum([
          "attach",
          "code",
          "start",
          "roll",
          "dismiss",
          "override",
          "figure",
        ]),
        role: z.enum(["client", "counselor"]),
        version: z.number().int().nonnegative(),
        setup: setupSchema.optional(),
        figure: z.enum(["fox", "bunny", "bear", "otter"]).optional(),
      })
      .parse(await request.json());
    const { session, role } = await participant(id, input.role);
    if (session.version !== input.version)
      throw new HttpError("The session changed. Please retry.", 409);
    let patch: Record<string, unknown>;
    if (["attach", "code", "start"].includes(input.action)) {
      if (role !== "counselor")
        throw new HttpError("Counselor access required.", 403);
      if (input.action === "attach") {
        if (
          !["pending", "ready_to_join"].includes(session.status) ||
          !input.setup
        )
          throw new HttpError("Setup is locked after the client joins.");
        patch = {
          client_number: input.setup.client_number,
          attached_questions: input.setup.questions,
          step_count: input.setup.step_count,
        };
      } else if (input.action === "code") {
        if (
          !["pending", "ready_to_join"].includes(session.status) ||
          !session.attached_questions.length
        )
          throw new HttpError("Attach questions before generating a code.");
        const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        const code = Array.from(
          { length: 10 },
          () => alphabet[randomInt(alphabet.length)],
        ).join("");
        patch = {
          session_code: code,
          code_expires_at: new Date(Date.now() + 600_000).toISOString(),
          status: "ready_to_join",
        };
      } else {
        if (session.status !== "client_waiting")
          throw new HttpError("Wait for the client to join before starting.");
        patch = {
          status: "in_game",
          board_config: generateBoard(
            session.attached_questions,
            session.step_count,
            randomInt,
          ),
          game_state: initialState(
            Date.now(),
            session.game_state?.clientFigure,
          ),
        };
      }
    } else if (input.action === "figure") {
      if (role !== "client")
        throw new HttpError("Client access required.", 403);
      if (!input.figure)
        throw new HttpError("Choose a companion figure.", 400);
      if (!["client_waiting", "in_game"].includes(session.status))
        throw new HttpError("Cannot change figure right now.", 400);
      patch = {
        game_state: session.game_state
          ? { ...session.game_state, clientFigure: input.figure }
          : { clientFigure: input.figure },
      };
    } else {
      if (session.status !== "in_game")
        throw new HttpError("The game is not active.");
      let state;
      try {
        state =
          input.action === "roll"
            ? roll(
                session.board_config,
                session.game_state,
                role,
                randomInt(1, 7),
                randomInt(1, 4),
                Date.now(),
              )
            : dismiss(
                session.board_config,
                session.game_state,
                role,
                Date.now(),
                input.action === "override",
              );
      } catch (error) {
        throw new HttpError((error as Error).message);
      }
      patch = {
        game_state: state,
        status: state.winner ? "finished" : "in_game",
      };
    }
    const result = await cas(id, input.version, patch);
    return role === "counselor" ? result : publicSession(result);
  });
}
