"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Pusher from "pusher-js";
import { Board } from "./board";
import { DiceTray, type RollSignal } from "./dice-tray";
import { FarewellCelebration } from "./farewell-celebration";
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
import {
  CLIENT_FIGURES,
  COUNSELOR_FIGURE,
  getClientFigure,
  type ClientFigureId,
} from "@/lib/figures";
import {
  applyDirectUpdate,
  beginLocalRoll,
  completeLocalRoll,
  createRollSyncState,
  failLocalRoll,
  landRoll,
  receiveRefresh,
} from "@/lib/roll-sync";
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
  const [diceRolling, setDiceRolling] = useState(false);
  const [rollSignal, setRollSignal] = useState<RollSignal | null>(null);
  const rollSyncRef = useRef(createRollSyncState(initial ?? null));
  const [sidebar, setSidebar] = useState(true);
  const [clock, setClock] = useState(true);
  const [selectedFigure, setSelectedFigure] = useState<ClientFigureId>(
    initial?.game_state?.clientFigure ?? "fox",
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [connection, setConnection] = useState(
    demo ? "Local preview" : "Connecting…",
  );
  function commitSessionIfNewer(next: SessionView) {
    setSession((old) => (!old || next.version > old.version ? next : old));
  }
  useEffect(() => {
    if (demo) {
      const s = sample();
      rollSyncRef.current = createRollSyncState(s);
      setSession(s);
    }
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [demo]);
  useEffect(() => {
    if (session?.game_state?.clientFigure) {
      setSelectedFigure(session.game_state.clientFigure);
    }
  }, [session?.game_state?.clientFigure]);
  useEffect(() => {
    if (demo || !initial) return;
    let alive = true;
    const refresh = () =>
      request<SessionView>(`/api/sessions/${initial.id}?role=${role}`)
        .then((next) => {
          if (alive) {
            const reduced = window.matchMedia(
              "(prefers-reduced-motion: reduce)",
            ).matches;
            const res = receiveRefresh(rollSyncRef.current, next, reduced);
            rollSyncRef.current = res.sync;
            if (res.diceRolling !== null) setDiceRolling(res.diceRolling);
            if (res.signal) setRollSignal(res.signal);
            if (res.commitSession) commitSessionIfNewer(res.commitSession);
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
  function handleRollLanded(id: number) {
    const res = landRoll(rollSyncRef.current, id);
    rollSyncRef.current = res.sync;
    if (!res.handled) return;
    if (res.commitSession) commitSessionIfNewer(res.commitSession);
    setDiceRolling(false);
    setBusy(false);
  }
  function resetPreview() {
    const s = sample();
    rollSyncRef.current = createRollSyncState(s);
    setDiceRolling(false);
    setRollSignal(null);
    setAnimating(false);
    setSession(s);
    setRole("counselor");
  }
  async function act(action: "roll" | "dismiss" | "override") {
    if (!session) return;
    setBusy(true);
    setError("");
    if (action === "roll") {
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      const started = beginLocalRoll(rollSyncRef.current, reduced);
      rollSyncRef.current = started.sync;
      if (started.diceRolling) setDiceRolling(true);
      if (started.signal) setRollSignal(started.signal);
      try {
        const next: SessionView = demo
          ? (() => {
              const nextState = roll(
                session.board_config!,
                session.game_state!,
                role,
                Math.floor(Math.random() * 6) + 1,
                Math.floor(Math.random() * 3) + 1,
                Date.now(),
              );
              return {
                ...session,
                game_state: nextState,
                version: session.version + 1,
                status: nextState.winner ? "finished" : "in_game",
              };
            })()
          : await request<SessionView>(`/api/sessions/${session.id}`, {
              action: "roll",
              role,
              version: session.version,
            });
        const done = completeLocalRoll(rollSyncRef.current, next, reduced);
        rollSyncRef.current = done.sync;
        if (done.signal) setRollSignal(done.signal);
        if (done.commitSession) commitSessionIfNewer(done.commitSession);
        if (done.done) {
          setDiceRolling(false);
          setBusy(false);
        }
      } catch (e) {
        const failed = failLocalRoll(rollSyncRef.current);
        rollSyncRef.current = failed.sync;
        if (failed.commitSession) commitSessionIfNewer(failed.commitSession);
        setDiceRolling(false);
        setRollSignal(null);
        setBusy(false);
        setError((e as Error).message);
      }
      return;
    }
    try {
      const next: SessionView = demo
        ? (() => {
            const board = session.board_config!,
              state = session.game_state!;
            const nextState = dismiss(
              board,
              state,
              role,
              Date.now(),
              action === "override",
            );
            return {
              ...session,
              game_state: nextState,
              version: session.version + 1,
              status: nextState.winner ? "finished" : "in_game",
            };
          })()
        : await request<SessionView>(`/api/sessions/${session.id}`, {
            action,
            role,
            version: session.version,
          });
      rollSyncRef.current = applyDirectUpdate(rollSyncRef.current, next);
      commitSessionIfNewer(next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function chooseFigure(figure: ClientFigureId) {
    if (!session) return;
    setBusy(true);
    setError("");
    try {
      const next: SessionView = demo
        ? {
            ...session,
            game_state: {
              ...session.game_state!,
              clientFigure: figure,
            },
            version: session.version + 1,
          }
        : await request<SessionView>(`/api/sessions/${session.id}`, {
            action: "figure",
            role: "client",
            version: session.version,
            figure,
          });
      rollSyncRef.current = applyDirectUpdate(rollSyncRef.current, next);
      commitSessionIfNewer(next);
      setSelectedFigure(figure);
      setPickerOpen(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const state = session?.game_state,
    board = session?.board_config,
    activeState =
      state && "positions" in state && state.positions ? state : null,
    popup = activeState?.popup;
  const question = board?.questions.find((q) => q.id === popup?.questionId);
  const owner = popup?.owner === role;
  const override =
    role === "counselor" &&
    popup?.owner === "client" &&
    now - popup.openedAt > 90_000;
  const elapsed = activeState?.startedAt
    ? Math.max(0, Math.floor((now - activeState.startedAt) / 1000))
    : 0;
  const currentClientFigure = getClientFigure(state?.clientFigure);
  const showFigureModal =
    !popup &&
    ((role === "client" &&
      !!session &&
      !state?.clientFigure &&
      session.status !== "finished") ||
      pickerOpen);
  return (
    <Shell
      tag={demo ? "An invitation to explore" : "A shared space to connect"}
      brandLink={demo || role === "counselor"}
      actions={
        role === "client" && !demo ? null : (
          <Link
            className="text-link"
            href={role === "counselor" && !demo ? "/counselor/dashboard" : "/"}
          >
            {role === "counselor" && !demo ? "← Workspace" : "← Home"}
          </Link>
        )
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
          {role === "client" && session && session.status !== "finished" && (
            <button
              className="secondary small"
              onClick={() => {
                setSelectedFigure(currentClientFigure.id);
                setPickerOpen(true);
              }}
            >
              Change companion
            </button>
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
      {!activeState || !board ? (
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
          {role === "client" && state?.clientFigure && (
            <div className="waiting-companion">
              <img
                className="figure-avatar"
                src={currentClientFigure.src}
                alt={currentClientFigure.name}
              />
              <span>
                Playing as <strong>{currentClientFigure.name}</strong>
              </span>
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  setSelectedFigure(currentClientFigure.id);
                  setPickerOpen(true);
                }}
              >
                Change
              </button>
            </div>
          )}
        </section>
      ) : (
        <div
          className={`room-grid ${role === "counselor" && sidebar && !demo ? "with-notes" : ""}`}
        >
          <section className="board-panel">
            <div className="board-top">
              <div
                className={`player ${activeState.turn === "counselor" ? "active" : ""}`}
              >
                <img
                  className="figure-avatar"
                  src={COUNSELOR_FIGURE.src}
                  alt={COUNSELOR_FIGURE.name}
                />
                <div>
                  Counselor
                  <small>
                    {activeState.stuck.counselor
                      ? "Resting next turn"
                      : `Step ${activeState.positions.counselor + 1}`}
                  </small>
                </div>
                {activeState.turn === "counselor" && !activeState.winner && (
                  <span className="pill">
                    {role === "counselor" ? "Your turn" : "Their turn"}
                  </span>
                )}
              </div>
              <span className="muted">
                {activeState.completed.length} / {board.questions.length}{" "}
                reflections
              </span>
              <div
                className={`player ${activeState.turn === "client" ? "active" : ""}`}
              >
                <img
                  className="figure-avatar"
                  src={currentClientFigure.src}
                  alt={currentClientFigure.name}
                />
                <div>
                  {session?.client_name ?? "Client"}
                  <small>
                    {activeState.stuck.client
                      ? "Resting next turn"
                      : `Step ${activeState.positions.client + 1}`}
                  </small>
                </div>
                {activeState.turn === "client" && !activeState.winner && (
                  <span className="pill">
                    {role === "client" ? "Your turn" : "Their turn"}
                  </span>
                )}
              </div>
            </div>
            <Board
              board={board}
              state={activeState}
              onAnimation={setAnimating}
            />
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
                  ? "Interactive preview"
                  : "Take your time. There is no rush."}
              </span>
            </div>
            <DiceTray
              face={activeState.lastRoll}
              rollSignal={rollSignal}
              headline={
                activeState.winner
                  ? "A journey worth sharing."
                  : activeState.turn === role
                    ? "Your next step awaits."
                    : "A moment to listen."
              }
              notice={activeState.notice}
              buttonLabel={
                diceRolling
                  ? "Rolling…"
                  : busy || animating
                    ? "Moving…"
                    : activeState.turn === role
                      ? "Roll the dice ↗"
                      : "Waiting for your partner"
              }
              disabled={
                busy ||
                animating ||
                diceRolling ||
                !!popup ||
                !!activeState.winner ||
                activeState.turn !== role
              }
              onRoll={() => act("roll")}
              onRollLanded={handleRollLanded}
            />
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
      {popup && question && !animating && !diceRolling && (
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
      {showFigureModal && (
        <Modal
          label="Choose your companion"
          onClose={
            state?.clientFigure ? () => setPickerOpen(false) : undefined
          }
        >
          <div className="section-line">
            <span className="eyebrow">CHOOSE YOUR COMPANION</span>
            {state?.clientFigure && (
              <button
                type="button"
                className="tool close"
                aria-label="Close companion selection"
                disabled={busy}
                onClick={() => setPickerOpen(false)}
              >
                ×
              </button>
            )}
          </div>
          <h2>Pick a friend for the journey.</h2>
          <p className="muted">
            Your companion walks beside you across the stepping stones. You can
            change it anytime.
          </p>
          <div className="figure-grid" role="radiogroup" aria-label="Companion options">
            {CLIENT_FIGURES.map((fig) => {
              const selected = selectedFigure === fig.id;
              return (
                <button
                  key={fig.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`figure-card ${selected ? "selected" : ""}`}
                  onClick={() => setSelectedFigure(fig.id)}
                >
                  <img src={fig.src} alt={fig.name} />
                  <strong>{fig.name}</strong>
                  <small>{fig.tagline}</small>
                </button>
              );
            })}
          </div>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button
            type="button"
            className="wide"
            disabled={busy}
            onClick={() => chooseFigure(selectedFigure)}
          >
            {busy
              ? "Saving companion…"
              : `Join with ${getClientFigure(selectedFigure).name} ↗`}
          </button>
        </Modal>
      )}
      {activeState?.winner && !animating && !diceRolling && (
        role === "client" ? (
          <FarewellCelebration
            clientName={session?.client_name ?? null}
            clientFigure={activeState.clientFigure}
            demo={demo}
            onDemoRestart={resetPreview}
          />
        ) : (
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
              <button className="secondary" onClick={resetPreview}>
                Explore again
              </button>
            ) : (
              <Link className="button secondary" href="/counselor/dashboard">
                Wrap up ↗
              </Link>
            )}
          </div>
        )
      )}
      {demo && (
        <p className="preview-link">
          <span>
            Local preview · switch between both players to explore the rules.
            Live sessions keep each player in their own view.
          </span>
          <button className="text-link" onClick={resetPreview}>
            Restart preview
          </button>
        </p>
      )}
    </Shell>
  );
}
