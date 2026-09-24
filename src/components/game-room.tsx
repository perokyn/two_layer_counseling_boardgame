"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import Pusher from "pusher-js";
import { Board } from "./board";
import { Shell } from "./shell";
import { Notes } from "./notes";
import { Modal } from "./modal";
import { request } from "@/lib/http";
import {
  dismiss,
  generateBoard,
  initialState,
  roll,
  type Role,
  type SessionView,
} from "@/lib/game";
function sample(): SessionView {
  const questions = [
    "What is something you’re carrying with you today?",
    "When do you feel most like yourself?",
    "What helps you feel supported?",
    "What is one small step you would like to take?",
  ].map((content, i) => ({
    id: `preview-${i}`,
    content,
    order: i,
    type: "Reflection",
  }));
  return {
    id: "preview",
    status: "in_game",
    version: 0,
    client_name: "You",
    board_config: generateBoard(questions, 30, (max) =>
      Math.floor(Math.random() * max),
    ),
    game_state: initialState(Date.now()),
  };
}
export function GameRoom({
  initial,
  role: initialRole,
  demo = false,
}: {
  initial?: SessionView;
  role: Role;
  demo?: boolean;
}) {
  const [session, setSession] = useState<SessionView | null>(initial ?? null);
  const [role, setRole] = useState(initialRole);
  const [now, setNow] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [animating, setAnimating] = useState(false);
  const [sidebar, setSidebar] = useState(true);
  const [clock, setClock] = useState(true);
  const [connection, setConnection] = useState(
    demo ? "Local preview" : "Connecting…",
  );
  useEffect(() => {
    if (demo) setSession(sample());
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [demo]);
  useEffect(() => {
    if (demo || !initial) return;
    let alive = true;
    const refresh = () =>
      request<SessionView>(`/api/sessions/${initial.id}?role=${role}`)
        .then((next) => {
          if (alive) {
            setSession((old) =>
              !old || next.version > old.version ? next : old,
            );
            setError("");
          }
        })
        .catch((e) => {
          if (alive) setError(e.message);
        });
    const timer = setInterval(refresh, 5000);
    let pusher: Pusher | undefined;
    if (
      process.env.NEXT_PUBLIC_PUSHER_KEY &&
      process.env.NEXT_PUBLIC_PUSHER_CLUSTER
    ) {
      pusher = new Pusher(process.env.NEXT_PUBLIC_PUSHER_KEY, {
        cluster: process.env.NEXT_PUBLIC_PUSHER_CLUSTER,
        channelAuthorization: {
          endpoint: `/api/pusher/auth?role=${role}`,
          transport: "ajax",
        },
      });
      const channel = pusher.subscribe(`presence-session-${initial.id}`);
      channel.bind("game-state-sync", refresh);
      channel.bind("pusher:subscription_succeeded", () => {
        setConnection("Live connection");
        refresh();
      });
      channel.bind("pusher:subscription_error", () =>
        setConnection("Refreshing every 5 seconds"),
      );
      pusher.connection.bind("disconnected", () =>
        setConnection("Reconnecting…"),
      );
      pusher.connection.bind("unavailable", () =>
        setConnection("Refreshing every 5 seconds"),
      );
    } else setConnection("Refreshing every 5 seconds");
    return () => {
      alive = false;
      clearInterval(timer);
      pusher?.disconnect();
    };
  }, [demo, initial, role]);
  async function act(action: "roll" | "dismiss" | "override") {
    if (!session) return;
    setBusy(true);
    setError("");
    try {
      if (demo) {
        const board = session.board_config!,
          state = session.game_state!;
        const next =
          action === "roll"
            ? roll(
                board,
                state,
                role,
                Math.floor(Math.random() * 6) + 1,
                Math.floor(Math.random() * 3) + 1,
                Date.now(),
              )
            : dismiss(board, state, role, Date.now(), action === "override");
        setSession({
          ...session,
          game_state: next,
          version: session.version + 1,
          status: next.winner ? "finished" : "in_game",
        });
      } else {
        const next = await request<SessionView>(`/api/sessions/${session.id}`, {
          action,
          role,
          version: session.version,
        });
        setSession((old) => (!old || next.version >= old.version ? next : old));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const state = session?.game_state,
    board = session?.board_config,
    popup = state?.popup;
  const question = board?.questions.find((q) => q.id === popup?.questionId);
  const owner = popup?.owner === role;
  const override =
    role === "counselor" &&
    popup?.owner === "client" &&
    now - popup.openedAt > 90_000;
  const elapsed = state
    ? Math.max(0, Math.floor((now - state.startedAt) / 1000))
    : 0;
  return (
    <Shell
      tag={demo ? "An invitation to explore" : "A shared space to connect"}
      actions={
        <Link
          className="text-link"
          href={role === "counselor" && !demo ? "/counselor/dashboard" : "/"}
        >
          {role === "counselor" && !demo ? "← Workspace" : "← Home"}
        </Link>
      }
    >
      <div className="room-heading">
        <div>
          <p className="eyebrow">
            {demo ? "INTERACTIVE BOARD PREVIEW" : "YOUR SHARED JOURNEY"}
          </p>
          <h1>One step at a time.</h1>
        </div>
        <div className="room-tools">
          <span className="live-dot">{connection}</span>
          {demo && (
            <label className="role-select">
              Play as
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
              >
                <option value="counselor">Counselor</option>
                <option value="client">Client</option>
              </select>
            </label>
          )}
          {role === "counselor" && (
            <>
              <button
                className="secondary small"
                onClick={() => setClock(!clock)}
              >
                {clock ? "Hide" : "Show"} time
              </button>
              {!demo && (
                <button
                  className="secondary small"
                  onClick={() => setSidebar(!sidebar)}
                >
                  {sidebar ? "Hide" : "Show"} notes
                </button>
              )}
            </>
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="error banner">
          {error}
        </p>
      )}
      {!state || !board ? (
        <section className="waiting panel">
          <div className="waiting-orbit">✦</div>
          <p className="eyebrow">YOU’RE IN THE RIGHT PLACE</p>
          <h2>
            Waiting for your counselor
            <br />
            to launch the journey.
          </h2>
          <p className="muted">
            Get comfortable. Your board will appear here when the session
            begins.
          </p>
        </section>
      ) : (
        <div
          className={`room-grid ${role === "counselor" && sidebar && !demo ? "with-notes" : ""}`}
        >
          <section className="board-panel">
            <div className="board-top">
              <div
                className={`player ${state.turn === "counselor" ? "active" : ""}`}
              >
                <span className="pawn-dot counselor" />
                <div>
                  Counselor
                  <small>
                    {state.stuck.counselor
                      ? "Resting next turn"
                      : `Step ${state.positions.counselor + 1}`}
                  </small>
                </div>
                {state.turn === "counselor" && !state.winner && (
                  <span className="pill">
                    {role === "counselor" ? "Your turn" : "Their turn"}
                  </span>
                )}
              </div>
              <span className="muted">
                {state.completed.length} / {board.questions.length} reflections
              </span>
              <div
                className={`player ${state.turn === "client" ? "active" : ""}`}
              >
                <span className="pawn-dot client" />
                <div>
                  {session?.client_name ?? "Client"}
                  <small>
                    {state.stuck.client
                      ? "Resting next turn"
                      : `Step ${state.positions.client + 1}`}
                  </small>
                </div>
                {state.turn === "client" && !state.winner && (
                  <span className="pill">
                    {role === "client" ? "Your turn" : "Their turn"}
                  </span>
                )}
              </div>
            </div>
            <Board board={board} state={state} onAnimation={setAnimating} />
            <div className="board-legend">
              <span>
                <i style={{ background: "#dfad58" }} />
                Reflection
              </span>
              <span>
                <i style={{ background: "#97b7a0" }} />
                Forward breeze
              </span>
              <span>
                <i style={{ background: "#beabc8" }} />
                Rest a turn
              </span>
              <span>
                <i style={{ background: "#d89572" }} />
                Reflection return
              </span>
              <span className="muted">
                {demo
                  ? "Placeholder artwork"
                  : "Take your time. There is no rush."}
              </span>
            </div>
            <div className="game-controls">
              <div
                className="dice"
                aria-label={
                  state.lastRoll ? `Rolled ${state.lastRoll}` : "Dice ready"
                }
              >
                {state.lastRoll
                  ? ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"][state.lastRoll - 1]
                  : "⚄"}
              </div>
              <div className="turn-copy">
                <h3>
                  {state.winner
                    ? "A journey worth sharing."
                    : state.turn === role
                      ? "Your next step awaits."
                      : "A moment to listen."}
                </h3>
                <p aria-live="polite">{state.notice}</p>
              </div>
              <button
                disabled={
                  busy ||
                  animating ||
                  !!popup ||
                  !!state.winner ||
                  state.turn !== role
                }
                onClick={() => act("roll")}
              >
                {busy || animating
                  ? "Moving…"
                  : state.turn === role
                    ? "Roll the dice ↗"
                    : "Waiting for your partner"}
              </button>
            </div>
            {clock && role === "counselor" && (
              <div className="clock-strip">
                <span>{now ? new Date(now).toLocaleTimeString() : ""}</span>
                <span>
                  Session time {Math.floor(elapsed / 60)}:
                  {String(elapsed % 60).padStart(2, "0")}
                </span>
              </div>
            )}
          </section>
          {role === "counselor" && sidebar && !demo && (
            <aside className="panel">
              <p className="eyebrow">COUNSELOR SPACE</p>
              <h2>Room for reflection.</h2>
              <p className="muted">Client {session?.client_number}</p>
              <Notes clientNumber={session?.client_number ?? ""} />
              {override && (
                <button onClick={() => act("override")} disabled={busy}>
                  Advance turn
                </button>
              )}
            </aside>
          )}
        </div>
      )}
      {popup && question && !animating && (
        <Modal
          label="Shared reflection"
          onClose={owner && !busy ? () => act("dismiss") : undefined}
        >
          <div className="section-line">
            <span className="eyebrow">A MOMENT TO REFLECT</span>
            <button
              className="tool close"
              aria-label="Close question and complete reflection"
              disabled={!owner || busy}
              onClick={() => act("dismiss")}
            >
              ×
            </button>
          </div>
          <span className="reflection-icon">✦</span>
          {question.type && <span className="pill">{question.type}</span>}
          <h2 className="question-prompt">{question.content}</h2>
          <p className="muted">
            Take the time you need. This moment belongs to both of you.
          </p>
          <p className="tiny muted">
            {owner
              ? "Close this question when you’re ready to continue."
              : `The ${popup.owner} will close this question when you’re ready.`}
          </p>
          {override && (
            <button disabled={busy} onClick={() => act("override")}>
              Counselor override · Advance turn
            </button>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </Modal>
      )}
      {state?.winner && !animating && (
        <div className="finish-banner" role="status">
          <span>✦</span>
          <div>
            <h2>Every step brought you here.</h2>
            <p>
              All reflections complete. Take a moment to celebrate the
              conversation.
            </p>
          </div>
          {demo ? (
            <button
              className="secondary"
              onClick={() => {
                setSession(sample());
                setRole("counselor");
              }}
            >
              Explore again
            </button>
          ) : (
            <Link
              className="button secondary"
              href={role === "counselor" ? "/counselor/dashboard" : "/"}
            >
              Wrap up ↗
            </Link>
          )}
        </div>
      )}
      {demo && (
        <p className="preview-link">
          <span>
            Local preview · switch between both players to explore the rules.
            Live sessions keep each player in their own view.
          </span>
          <button
            className="text-link"
            onClick={() => {
              setSession(sample());
              setRole("counselor");
            }}
          >
            Restart preview
          </button>
        </p>
      )}
    </Shell>
  );
}
