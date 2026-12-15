"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Pusher from "pusher-js";
import { Shell } from "./shell";
import { Notes } from "./notes";
import { Questions } from "./questions";
import { Modal } from "./modal";
import { Walkthrough, type WalkthroughStep } from "./walkthrough";
import { request } from "@/lib/http";
import type { Question, SessionView } from "@/lib/game";
import { getClientFigure } from "@/lib/figures";
import { formatClientJoinUrl, isLoopbackOrigin } from "@/lib/invite";

const TOUR_STORAGE_KEY = "along-the-way:counselor-tour-v1";

const WALKTHROUGH_STEPS: readonly WalkthroughStep[] = [
  {
    target: "client-notes",
    title: "1. Enter client number & private notes",
    body: "Start by typing a Client number (e.g. CL-1042). You can load past notes or save private clinical notes here—they belong strictly to your counselor account and are never shared with clients.",
  },
  {
    target: "board-setup",
    title: "2. Set board length & attach questions",
    body: "Choose how many steps the path will have (between your question count + 10 and 160), add or load your prompts, and click Attach setup to session. Setup locks automatically once your client joins.",
  },
  {
    target: "invite-code",
    title: "3. Generate & share the invitation code",
    body: "After attaching your setup, click Generate invitation code to create a single-use 10-character code valid for 10 minutes. Copy the code and send it to your client via email, chat, or video call—the app does not send invitations automatically.",
    tip: "Need more time? Generating a replacement code invalidates any unclaimed code and resets the 10-minute timer.",
  },
  {
    target: "client-link",
    title: "4. Copy & send the client game link",
    body: "Use Copy link to share the exact client login URL alongside the code. Once you generate an invitation code, the link automatically includes ?code=… so your client only needs to enter their name and pick a companion.",
  },
  {
    target: "start-journey",
    title: "5. Wait for your client, then start",
    body: "You can only click Start the journey after your client claims the code and enters the waiting room. Watch the checklist—as soon as ✓ Client has joined appears, Start the journey unlocks and launches the shared board for both of you.",
    tip: "While you wait, your client picks their companion animal and sees a calm waiting screen until you start.",
  },
];

export function Dashboard() {
  const router = useRouter();
  const [clientNumber, setClientNumber] = useState("");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [steps, setSteps] = useState(30);
  const [session, setSession] = useState<SessionView | null>(null);
  const [sessions, setSessions] = useState<SessionView[]>([]);
  const [now, setNow] = useState(0);
  const [origin, setOrigin] = useState("");
  const [mounted, setMounted] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [highlightTour, setHighlightTour] = useState(false);
  const tourTriggerRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [modal, setModal] = useState<"save" | "load" | null>(null);
  const [title, setTitle] = useState("");
  const [saved, setSaved] = useState<
    { id: string; title: string; questions: Question[] }[]
  >([]);
  useEffect(() => {
    setMounted(true);
    setNow(Date.now());
    setOrigin(window.location.origin);
    try {
      if (!localStorage.getItem(TOUR_STORAGE_KEY)) {
        setHighlightTour(true);
      }
    } catch {
      /* Ignore storage access restrictions */
    }
    const timer = setInterval(() => setNow(Date.now()), 1000);
    request<SessionView[]>("/api/sessions")
      .then(setSessions)
      .catch((e) => setError(e.message));
    return () => clearInterval(timer);
  }, []);
  const canSubscribe = !!session?.id && session.status !== "pending";
  useEffect(() => {
    if (!session?.id) return;
    let alive = true;
    const refresh = () =>
      request<SessionView>(`/api/sessions/${session.id}?role=counselor`)
        .then((s) => {
          if (!alive) return;
          setSession((old) => (!old || s.version >= old.version ? s : old));
          setError("");
        })
        .catch((e) => {
          if (alive) setError(e.message);
        });
    const timer = setInterval(refresh, 3000);
    const onFocus = () => refresh();
    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    let pusher: Pusher | undefined;
    if (
      canSubscribe &&
      process.env.NEXT_PUBLIC_PUSHER_KEY &&
      process.env.NEXT_PUBLIC_PUSHER_CLUSTER
    ) {
      pusher = new Pusher(process.env.NEXT_PUBLIC_PUSHER_KEY, {
        cluster: process.env.NEXT_PUBLIC_PUSHER_CLUSTER,
        channelAuthorization: {
          endpoint: "/api/pusher/auth?role=counselor",
          transport: "ajax",
        },
      });
      const channel = pusher.subscribe(`presence-session-${session.id}`);
      channel.bind("game-state-sync", refresh);
      channel.bind("pusher:subscription_succeeded", refresh);
    }
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      pusher?.disconnect();
    };
  }, [session?.id, canSubscribe]);
  const locked =
    !!session &&
    ["client_waiting", "in_game", "finished"].includes(session.status);
  const valid =
    clientNumber.trim() &&
    questions.length > 0 &&
    questions.every((q) => q.content.trim()) &&
    steps >= questions.length + 10 &&
    steps <= 160;
  const attached =
    !!session &&
    JSON.stringify(session.attached_questions) === JSON.stringify(questions) &&
    session.client_number === clientNumber &&
    session.step_count === steps;
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function sessionAction(
    action: string,
    target: SessionView | null = session,
  ) {
    if (!target) return;
    const next = await request<SessionView>(`/api/sessions/${target.id}`, {
      action,
      role: "counselor",
      version: target.version,
    });
    setSession(next);
    return next;
  }
  function resume(s: SessionView) {
    setSession(s);
    setClientNumber(s.client_number ?? "");
    setQuestions(s.attached_questions ?? []);
    setSteps(s.step_count ?? 30);
    setMessage("Session restored. Load previous notes when needed.");
  }
  async function attach(): Promise<SessionView> {
    const setup = {
      client_number: clientNumber.trim(),
      questions: questions.map((q, i) => ({ ...q, order: i })),
      step_count: steps,
    };
    setClientNumber(setup.client_number);
    setQuestions(setup.questions);
    const next = await request<SessionView>(
      session ? `/api/sessions/${session.id}` : "/api/sessions",
      session
        ? {
            action: "attach",
            role: "counselor",
            version: session.version,
            setup,
          }
        : setup,
    );
    setSession(next);
    setMessage("Questions attached. Your invitation is ready to generate.");
    return next;
  }
  const remaining = session?.code_expires_at
    ? Math.max(0, Math.ceil((Date.parse(session.code_expires_at) - now) / 1000))
    : 0;
  const clientUrl = origin
    ? formatClientJoinUrl(
        origin,
        session?.session_code,
        Boolean(remaining && !session?.is_used),
      )
    : "/client/login";
  function openTour() {
    setHighlightTour(false);
    setTourOpen(true);
    try {
      localStorage.setItem(TOUR_STORAGE_KEY, "seen");
    } catch {
      /* Ignore storage access restrictions */
    }
  }
  function closeTour() {
    setHighlightTour(false);
    setTourOpen(false);
    try {
      localStorage.setItem(TOUR_STORAGE_KEY, "seen");
    } catch {
      /* Ignore storage access restrictions */
    }
  }
  return (
    <Shell
      tag="Your counselor workspace"
      actions={
        <div className="row">
          <button
            ref={tourTriggerRef}
            type="button"
            className={
              highlightTour ? "secondary small tour-highlight" : "secondary small"
            }
            onClick={openTour}
          >
            {highlightTour && (
              <span className="tour-highlight-dot" aria-hidden="true" />
            )}
            Walkthrough guide
          </button>
          <button
            type="button"
            className="text-link"
            onClick={() =>
              run(async () => {
                await request("/api/auth", { action: "logout" });
                router.push("/counselor/login");
                router.refresh();
              })
            }
          >
            Sign out ↗
          </button>
        </div>
      }
    >
      <div className="page-heading">
        <div>
          <p className="eyebrow">PREPARE · CONNECT · REFLECT</p>
          <h1>A new space to connect.</h1>
          <p className="muted">
            Set the intention. Invite your client. Let the journey unfold.
          </p>
        </div>
        <div className="date-block">
          {now
            ? new Date(now).toLocaleDateString(undefined, {
                weekday: "long",
                month: "long",
                day: "numeric",
              })
            : "Today"}
          <strong>
            {now
              ? new Date(now).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : "—"}
          </strong>
        </div>
      </div>
      {!session && sessions.length > 0 && (
        <div className="resume-bar">
          <label>
            Continue an existing session
            <select
              defaultValue=""
              onChange={(e) => {
                const s = sessions.find((x) => x.id === e.target.value);
                if (s) resume(s);
              }}
            >
              <option value="" disabled>
                Select a session
              </option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.client_number} · {s.status.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {(error || message) && (
        <p
          role={error ? "alert" : "status"}
          className={error ? "error banner" : "notice banner"}
        >
          {error || message}
        </p>
      )}
      {!mounted ? (
        <div className="dashboard-grid">
          <section className="panel">
            <div className="panel-title">
              <span className="number">01</span>
              <div>
                <h2>Your session</h2>
                <p>A private space for your practice</p>
              </div>
            </div>
            <p className="muted tiny">Loading workspace…</p>
          </section>
          <section className="panel questions-panel" data-tour="board-setup">
            <div className="panel-title">
              <span className="number">02</span>
              <div>
                <h2>Board setup & questions</h2>
                <p>Set journey length and conversation prompts</p>
              </div>
            </div>
            <p className="muted tiny">Loading workspace…</p>
          </section>
          <section className="panel game-panel">
            <div className="panel-title">
              <span className="number">03</span>
              <div>
                <h2>The journey</h2>
                <p>Give your conversation room</p>
              </div>
            </div>
            <p className="muted tiny">Loading workspace…</p>
          </section>
        </div>
      ) : (
        <div className="dashboard-grid">
        <section className="panel">
          <div className="panel-title">
            <span className="number">01</span>
            <div>
              <h2>Your session</h2>
              <p>A private space for your practice</p>
            </div>
          </div>
          <div data-tour="client-notes">
            <label>
              Client number
              <input
                autoComplete="off"
                value={clientNumber}
                disabled={locked}
                maxLength={100}
                placeholder="e.g. CL-1042"
                onChange={(e) => setClientNumber(e.target.value)}
              />
            </label>
            <Notes clientNumber={clientNumber} />
          </div>
          <div className="invitation">
            <div data-tour="invite-code">
              <p className="eyebrow">INVITE YOUR CLIENT</p>
              <h3>A small code. A shared journey.</h3>
              <p className="muted">
                Attach your questions first, then generate a code and share it
                with your client.
              </p>
              {session?.session_code && (
                <div className="code-box">
                  <strong>{session.session_code}</strong>
                  <span>
                    {session.is_used
                      ? "Client has joined"
                      : remaining
                        ? `Expires in ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`
                        : "Expired — generate a new code"}
                  </span>
                  <button
                    type="button"
                    className="secondary small"
                    disabled={!remaining || session.is_used}
                    onClick={() =>
                      run(async () => {
                        await navigator.clipboard.writeText(
                          session.session_code!,
                        );
                        setMessage(
                          "Code copied. Share it directly with your client.",
                        );
                      })
                    }
                  >
                    Copy code
                  </button>
                </div>
              )}
              <button
                type="button"
                className="secondary wide"
                disabled={busy || !valid || locked}
                onClick={() =>
                  run(async () => {
                    const current =
                      !attached && valid && !locked ? await attach() : session;
                    await sessionAction("code", current);
                    setMessage(
                      "Code generated. Share the code and link by email or your preferred medium.",
                    );
                  })
                }
              >
                {session?.session_code
                  ? "Replace invitation code"
                  : "Generate invitation code"}{" "}
                ↗
              </button>
            </div>
            <div className="invite-link-box" data-tour="client-link">
              <label htmlFor="client-join-url">Client join link</label>
              <div className="invite-link-row">
                <input
                  id="client-join-url"
                  readOnly
                  value={clientUrl}
                  aria-label="Client join link"
                  onFocus={(e) => e.currentTarget.select()}
                />
                <button
                  type="button"
                  className="secondary small"
                  onClick={() =>
                    run(async () => {
                      await navigator.clipboard.writeText(clientUrl);
                      setMessage(
                        "Client join link copied. Share it along with your invitation code.",
                      );
                    })
                  }
                >
                  Copy link
                </button>
              </div>
              {origin && isLoopbackOrigin(origin) && (
                <p className="muted tiny">
                  Local preview link — works on this computer only. Use your
                  deployed URL for remote clients.
                </p>
              )}
            </div>
          </div>
        </section>
        <section className="panel questions-panel" data-tour="board-setup">
          <div className="panel-title">
            <span className="number">02</span>
            <div>
              <h2>Board setup & questions</h2>
              <p>Set journey length and conversation prompts</p>
            </div>
          </div>
          <div className="steps-control" style={{ marginBottom: "1rem" }}>
            <label style={{ fontWeight: 600 }}>
              Steps on the board
              <input
                type="number"
                autoComplete="off"
                min={Math.max(10, questions.length + 10)}
                max={160}
                value={steps}
                disabled={locked}
                onChange={(e) => setSteps(Number(e.target.value))}
              />
            </label>
            <p
              className={
                steps < questions.length + 10 ? "error tiny" : "muted tiny"
              }
            >
              Board set to <strong>{steps} steps</strong>. Allows up to{" "}
              <strong>{Math.max(0, steps - 10)}</strong> questions (currently {questions.length}).
            </p>
          </div>
          <div className="section-line">
            <span className="pill">
              {questions.length} questions · {steps} steps
            </span>
            <div className="row">
              <button
                type="button"
                className="text-link"
                disabled={busy || locked}
                onClick={() =>
                  run(async () => {
                    setSaved(await request("/api/questionnaires"));
                    setModal("load");
                  })
                }
              >
                Load
              </button>
              <button
                type="button"
                className="text-link"
                disabled={
                  busy ||
                  !questions.length ||
                  !questions.every((q) => q.content.trim())
                }
                onClick={() => setModal("save")}
              >
                Save as…
              </button>
            </div>
          </div>
          <Questions
            questions={questions}
            setQuestions={setQuestions}
            disabled={locked || busy}
          />
          <button
            type="button"
            className="wide"
            style={{ marginTop: "1rem" }}
            disabled={busy || !valid || locked}
            onClick={() => run(attach)}
          >
            {attached
              ? `✓ Setup attached (${steps} steps)`
              : session
                ? `Update session setup (${steps} steps) ↗`
                : `Attach setup to session (${steps} steps) ↗`}
          </button>
          <p className="muted tiny">
            Both questions and board length ({steps} steps) are attached together.
          </p>
        </section>
        <section className="panel game-panel">
          <div className="panel-title">
            <span className="number">03</span>
            <div>
              <h2>The journey</h2>
              <p>Give your conversation room</p>
            </div>
          </div>
          <div className="mini-landscape" aria-hidden="true">
            <span>↝</span>
            <small>ONE PATH. TWO TRAVELERS.</small>
          </div>
          <div className="attached-summary" style={{ marginBottom: "1rem" }}>
            <span className="pill">
              {session?.step_count
                ? `${session.step_count} steps · ${session.attached_questions?.length ?? 0} questions attached`
                : "Setup not attached yet"}
            </span>
          </div>
          <div data-tour="start-journey">
            <div className="checklist">
              <p>{attached ? "✓" : "○"} Setup attached</p>
              <p>{session?.session_code ? "✓" : "○"} Invitation generated</p>
              <p>
                {session?.is_used ? "✓" : "○"} Client has joined
                {session?.client_name ? ` · ${session.client_name}` : ""}
              </p>
              {session?.is_used && (
                <p>
                  {session.game_state?.clientFigure ? "✓" : "○"} Companion chosen
                  {session.game_state?.clientFigure
                    ? ` · ${getClientFigure(session.game_state.clientFigure).name}`
                    : ""}
                </p>
              )}
            </div>
            <button
              type="button"
              className="wide"
              disabled={
                busy ||
                (!["in_game", "finished"].includes(session?.status ?? "") &&
                  session?.status !== "client_waiting")
              }
              onClick={() =>
                run(async () => {
                  if (session?.status === "client_waiting")
                    await sessionAction("start");
                  router.push(`/counselor/game/${session!.id}`);
                })
              }
            >
              {session?.status === "in_game"
                ? "Return to game"
                : "Start the journey"}{" "}
              ↗
            </button>
          </div>
          <p className="muted tiny">
            The counselor rolls first. There is always time to pause.
          </p>
          {session && (
            <button
              type="button"
              className="text-link"
              onClick={() => {
                setSession(null);
                setClientNumber("");
                setQuestions([]);
                setSteps(30);
                setMessage(
                  "Preparing a new session. Existing sessions remain available after reload.",
                );
              }}
            >
              Prepare another session
            </button>
          )}
        </section>
      </div>
      )}
      {modal && (
        <Modal
          label={modal === "save" ? "Save questionnaire" : "Load questionnaire"}
          onClose={() => setModal(null)}
        >
          <div className="section-line">
            <h2>
              {modal === "save"
                ? "Save these questions"
                : "Your questionnaires"}
            </h2>
            <button
              type="button"
              className="tool"
              aria-label="Close"
              onClick={() => setModal(null)}
            >
              ×
            </button>
          </div>
          {modal === "save" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(async () => {
                  await request("/api/questionnaires", { title, questions });
                  setModal(null);
                  setTitle("");
                  setMessage("Questionnaire saved.");
                });
              }}
            >
              <label>
                Questionnaire title
                <input
                  autoFocus
                  value={title}
                  maxLength={150}
                  required
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <button className="wide" disabled={busy}>
                Save questionnaire
              </button>
            </form>
          ) : (
            <div className="saved-list">
              {saved.length ? (
                saved.map((q) => (
                  <button
                    type="button"
                    className="secondary"
                    key={q.id}
                    onClick={() => {
                      setQuestions(q.questions);
                      setModal(null);
                    }}
                  >
                    {q.title}
                    <span>{q.questions.length} questions</span>
                  </button>
                ))
              ) : (
                <p className="muted">No saved questionnaires yet.</p>
              )}
            </div>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </Modal>
      )}
      <Walkthrough
        open={tourOpen}
        steps={WALKTHROUGH_STEPS}
        onClose={closeTour}
        returnFocusTo={tourTriggerRef}
      />
    </Shell>
  );
}
