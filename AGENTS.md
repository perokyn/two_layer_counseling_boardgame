# Agent handoff: Along the Way

Updated 2026-09-23. Workspace: `D:\Ai_built_apps\2player_game`.

## 1. Purpose and instruction precedence

Along the Way is a real-time counseling adventure board game for one counselor and one client. The counselor prepares prompts, participates in play, and records private clinical notes. The client joins using a temporary code. Both see the same board and reflection prompts. The game supports spoken conversation; it does not diagnose, score answers, transcribe conversations, or provide automated clinical assessments.

The application is implemented. Its initial Supabase migration has been applied, local environment settings are populated, and Supabase/Pusher connectivity has been verified. The user has begun live-flow testing and plans to refine behavior next. Final image generation is deliberately deferred.

Follow these sources in order:

1. The user's latest explicit instructions.
2. This current handoff document, with implementation verified against code.
3. `GAME.md` and `AMENDMENT_FOR_GAME.md` for historical rendering/rules context where not superseded below.
4. `docs/ORIGINAL_PROJECT_SPEC.md`, the archived original AGENTS.md, for historical requirements only.

Do not restore obsolete fixed fallback tiles, automatic stopping at every crossed question, old session status names, the old SQL function signature, or a generic `/game/[sessionId]` route. This is an existing Next.js application, not a Sites project. Preserve the implementation and user changes rather than scaffolding a replacement.

## 2. Stack and source map

- Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4 and custom CSS.
- Supabase Auth/PostgreSQL/RLS; `@supabase/ssr` for cookie-aware server clients.
- Pusher Channels for authorized presence subscriptions and state notifications.
- Tiptap StarterKit for notes; sanitize-html for server-side HTML sanitization.
- dnd-kit for pointer/keyboard question reordering; Zod for input validation.
- jose for client JWTs; Canvas for the board; Node test runner through tsx.
- pnpm with `pnpm-lock.yaml`; Prettier for formatting.

| File | Responsibility |
| --- | --- |
| `src/lib/game.ts` | Shared game/session types, board generation, pure roll/dismiss engine |
| `src/lib/geometry.ts` | Waypoints, spline/arc-length sampling, tangent angles, animation interpolation |
| `src/lib/server.ts` | Participant authorization, JWTs, client projection, Pusher broadcast, versioned updates, API wrapper |
| `src/lib/request-origin.ts` | Same-origin validation, including localhost/127.0.0.1 regression fix |
| `src/lib/supabase-server.ts` | Cookie-aware Supabase client and privileged server client |
| `src/lib/validation.ts` | Question/setup schemas and limits |
| `src/lib/http.ts` | Browser JSON request helper |
| `src/proxy.ts` | Supabase cookie refresh and counselor route guard; Next.js Proxy replaces middleware naming |
| `src/components/dashboard.tsx` | Three-panel counselor workspace and session preparation |
| `src/components/questions.tsx` | Sortable editable question cards |
| `src/components/notes.tsx` | Shared counselor note editor with manual load/save |
| `src/components/game-room.tsx` | Role-aware room, waiting state, synchronization, popups, clocks, preview |
| `src/components/board.tsx` | Canvas rendering, image fallback, pawn movement |
| `src/components/auth-form.tsx` | Counselor authentication and client code entry forms |
| `src/components/modal.tsx` | Native dialog with controlled dismissal |
| `src/app/globals.css` | Visual system, responsive layout, board and modal styling |
| `supabase/migrations/20260923_init.sql` | Already-applied initial migration |
| `supabase/MIGRATION_STATUS.md` | Remote migration verification record |
| `tests/game.test.ts` | Engine, geometry, animation, simulated-session tests |
| `tests/request-origin.test.ts` | Origin-validation regression/security tests |
| `public/assets/game/README.md` | Deferred artwork filenames and crop assumptions |

## 3. Pages and access boundaries

| Route | Purpose |
| --- | --- |
| `/` | Public introduction with counselor/client entry links |
| `/counselor/register` | Public email/password registration; confirmation depends on Supabase settings |
| `/counselor/login` | Public counselor login (includes forgot-password link) |
| `/counselor/forgot-password` | Public password reset request form |
| `/counselor/reset-password` | Set a new password after following the emailed recovery link |
| `/auth/callback` | Exchanges Supabase PKCE `code` or `token_hash` into a cookie session and redirects |
| `/counselor/dashboard` | Authenticated counselor preparation workspace |
| `/counselor/game/[sessionId]` | Session owner only; shared board plus private notes and time controls |
| `/client/login` | Public display-name and invitation-code entry; no password |
| `/client/game/[sessionId]` | Matching client JWT required; waiting room and active board share this page |
| `/demo` | Disposable local preview with role switching; no database/Pusher or clinical data |

There is no client dashboard. Keep separate counselor/client game routes. Counselor authentication persists with Supabase cookies and logout calls Supabase sign-out. Protected pages also check access server-side. Merely knowing a session UUID must never grant access. Live roles cannot be switched through UI like the demo roles.

## 4. Session lifecycle and preparation

Required flow:

1. Counselor enters a client number and optionally loads/writes notes.
2. Counselor writes or loads questions, orders them, chooses board length, and attaches the setup to a session.
3. Only after questions are attached does the counselor generate a code.
4. Counselor shares the code externally by email or another medium. The app does not send it.
5. Client claims the code using their display name and enters the waiting room.
6. Counselor starts after the client has joined; both view the same persisted board.

| Status | Meaning and transition |
| --- | --- |
| `pending` | Session created with attached setup; generating a code makes it `ready_to_join` |
| `ready_to_join` | Code can be claimed; setup may still be updated or unclaimed code replaced |
| `client_waiting` | Code successfully claimed; setup locked; counselor can start |
| `in_game` | Board generated once and authoritative turns enabled |
| `finished` | All questions completed and a pawn finished; no more gameplay mutations; notes remain editable |

Codes are ten cryptographically random alphanumeric characters, valid for ten minutes from generation. Replacing an unclaimed code invalidates the old one. The database claim function locks the session row and rejects expiry at equality (`<= clock_timestamp()`). It sets `is_used`, `used_at`, display name, `client_waiting`, and increments version atomically.

A successful claim creates `client_session_token`: HttpOnly, SameSite=Lax, Secure in production, six-hour expiry. It is an HS256 JWT scoped to a session/client role, with verified algorithm, issuer, audience, and expiration. Refresh/reconnect within this window does not consume another invitation. Only one client-session cookie is stored per browser profile.

## 5. Counselor workspace

### Session panel and notes

Live date/time, client number, rich text notes, explicit Load Previous/Save Notes, invitation countdown, and copy control.

Notes use `client_number` within the authenticated counselor's ownership. Never interpret the original "client number exclusively" wording as allowing access across counselors. The unique database key is `(counselor_id, client_number)`. Save upserts one current document; versioned note history is not implemented. Stored HTML is sanitized on the server. Notes never appear in client projections or Pusher payloads.

The game sidebar reuses this editor. Current limitations: saving is manual; changing client number clears the editor, and hiding the sidebar can unmount it. There is no autosave or unsaved-change navigation guard. A pending load response can also race a client-number change. Preserve awareness of these gaps when refining the flow.

### Questions panel

Cards support add/remove, inline editing, optional category, and pointer/keyboard drag ordering. `order` is zero-based. Each question has a UUID, trimmed required content up to 2,000 characters, optional type up to 80 characters. Setup allows 1–150 questions.

Save prompts for a title (maximum 150 characters) and upserts by counselor/title. The storage key is exactly `questionaries/{TITLE}`; the historical spelling is intentional and denotes a database field, not a Storage bucket. Load restores the ordered array.

Attach snapshots current questions/settings onto the session; saving a named questionnaire first is not mandatory. Later edits to a saved questionnaire do not mutate an active board.

### Games panel

Board length must be an integer between question count + 10 and 160. Start requires `client_waiting`. Setup locks after client joins. The dashboard can restore the ten most recent unfinished sessions and polls a selected session every three seconds.

## 6. Current gameplay contract

### Allocation and basic turns

- Board indices are `0..N-1`; visible labels are `1..N`.
- Both pawns start at index 0; counselor always rolls first.
- Live dice and action distances are generated on the server with `crypto.randomInt`.
- Questions occupy unique random interior indices `[2, N-3]`.
- First two and last two tiles start as standard tiles.
- The user permits at most two forward triggers. Current implementation places exactly two, plus two traps, on distinct remaining interior tiles.
- There are NO fixed fallback tiles.
- Rolls are rejected for the wrong participant, while a question is open, or after a winner exists.

### Questions are completed once per session

A question opens for both players when encountered. Only the active player owning the popup can close it with X. Dismissal records the question globally as completed and normally ends the move. It never reopens for the other player. Completed question tiles behave as neutral squares.

No written response is stored: "answered" currently means the reflection popup was dismissed after conversation. Counselor override is available only for a client-owned popup open for more than 90 seconds, checked with server time. It is not a general skip-turn action.

### Dynamic fallback: main recovery mechanism

Normal dice movement can pass over unanswered questions. Do NOT restore the amendment's automatic snapping to every question crossed.

After landing on a neutral tile (including a completed question), the engine checks for unanswered questions behind the pawn. If one exists, that landing dynamically triggers a fallback to its exact index and opens the shared prompt. No random backward distance is used.

Current selection is the earliest unanswered question along the board, not the nearest behind the pawn. This is an implementation default, not a separately confirmed user preference; discuss changes when refining logic.

Example: unanswered question at index 3, neutral landing at 6. Movement advances to 6, returns through 5 and 4 to 3, then shows the question. `movement.fallback` marks the triggering neutral square for that move, not a permanent board mutation.

### Forward and trap effects

Forward triggers advance 1–3 additional steps, clamped to the finish. Secondary landings may open questions or trigger neutral fallback, but do not chain forward or trap effects. This intentionally prioritizes question handling over the old amendment's blanket ban on secondary questions.

Direct trap landings set the player's stuck flag. Their next turn is skipped exactly once; the flag clears and the other player rolls again. Action/skip explanations are synchronized notices, not additional acknowledgment modals.

### Finishing

Never declare a winner, set `finished`, or show the finish celebration with unanswered questions remaining.

When a dice roll would reach or exceed the end:

1. With no questions remaining, clamp to the final tile and finish; exact roll is unnecessary.
2. Otherwise select the earliest unanswered question.
3. If its absolute distance from the pawn's pre-roll index is at most six, redirect exactly there, change the displayed die to that distance, and explain the forward/backward correction.
4. If farther than six, allow the pawn to reach the end but show the outstanding question before winner status or celebration. Dismissal completes it, then finishes only if all prompts are complete.

A forward-trigger finish also invokes the final-question popup safeguard; it currently does not repeat the pre-roll six-step redirect.

The user's intention is that dynamic fallback leaves at most one question unanswered near the finish. The current neutral-landing-only checks do not mathematically guarantee this, because special-tile landings can bypass several. Preserve the defensive sequential popup queue at the finish until a stronger invariant is explicitly designed and tested. Never silently omit extra unanswered questions or claim this guarantee already exists.

## 7. State, concurrency, and synchronization

`Board` stores tiles and the question snapshot. `GameState` stores turn, both positions/stuck flags, completed IDs, popup (question, owner, opening timestamp, finishing flag), winner, displayed last roll, notice, start time, and the ordered movement path/fallback marker.

The pure engine copies previous state. APIs authenticate participants, generate randomness, calculate results, and persist them. Browsers submit action intent and expected version; they never supply trusted dice outcomes or positions.

Session updates use compare-and-swap: update only the matching ID/version, increment version, and return the stored result. Conflicts return 409 rather than advancing twice. Preserve this for attachment, invitations, starting, rolls, and dismissal.

Pusher presence channel: `presence-session-[sessionId]`.

- `/api/pusher/auth?role=...` verifies owner or matching client JWT before signing the exact channel subscription.
- Presence identity is role plus session ID, without clinical notes.
- `game-state-sync` sends accepted version, status, and game state. Clients refetch authoritative projections and ignore older versions.
- Waiting clients subscribe before launch; reconnect/subscription success also triggers refetch.
- Five-second polling recovers missed notifications and Pusher failures.
- A broadcast failure does not roll back an already saved move.
- The original client-controlled `client-roll-dice` event is intentionally not accepted.

No forced pause on disconnection or persisted presence heartbeat exists yet. A connection indicator is not proof both participants are present.

## 8. API contracts and authorization

| Endpoint | Behavior |
| --- | --- |
| `/api/auth` POST | `login`, `register`, `logout`, `forgot`, `reset` through Supabase |
| `/api/notes` GET/POST | Load by client number; sanitized owner-scoped upsert |
| `/api/questionnaires` GET/POST | List own questionnaires; save title/ordered items |
| `/api/sessions` GET/POST | Own recent unfinished sessions; create validated pending setup |
| `/api/sessions/[id]` GET/POST | Role-scoped read; actions `attach`, `code`, `start`, `roll`, `dismiss`, `override`, with expected version |
| `/api/join` POST | Name/code claim and client cookie |
| `/api/pusher/auth` POST | Socket/channel subscription authorization |

`publicSession()` is an explicit allowlist: ID, status, board, game state, version, client name. Never expose raw session rows or private notes to clients. Role parameters do not establish identity; server credentials/session ownership do.

### Registration origin fix — preserve it

Next.js reconstructed the URL using internal `localhost` while the browser used `127.0.0.1`, causing valid registration to fail with "Cross-origin request rejected."

`hasValidRequestOrigin()` compares Origin against the validated HTTP Host plus request URL protocol, falling back to URL host only if Host is absent. It rejects unrelated origins, malformed hosts, different ports/schemes, and literal `null`. It does not trust arbitrary forwarded-host/protocol headers. Requests without Origin retain the prior allowed behavior. Preserve tests and assess deployment proxy handling deliberately; do not disable protection as a workaround.

## 9. Database and migration history

Supabase project `counseling`, reference `ukubbujyvhbrgahvbwhu`, URL `https://ukubbujyvhbrgahvbwhu.supabase.co`.

`20260923_init.sql` was applied in a transaction to the initially empty application schema on 2026-09-23 through the authenticated dashboard. `supabase_migrations.schema_migrations` records version `20260923`, name `init`, and the executed SQL. The history table has RLS and no anon/authenticated table privileges.

Do not rerun the initial CREATE TABLE migration on this remote project. Inspect current state and add new versioned migrations for future changes. Do not reset or drop active user data.

- `questionnaires`: owner FK, title, storage key, JSON items, timestamps; unique owner/title.
- `client_notes`: owner FK, client number, HTML, timestamps; unique owner/client number.
- `game_sessions`: owner/client identifiers, nullable code/expiry, claim flags, five-state lifecycle, attached questions, step count, board/state JSON, version, timestamps, optional questionnaire FK.

All three have RLS enabled. Questionnaires/notes are owner-only. Authenticated counselors may read their own sessions and create constrained pending sessions. Direct session UPDATE/DELETE is not granted to ordinary app roles; validated server operations use service_role. The claim RPC is SECURITY DEFINER with fixed search path, and callable only by service_role among app roles.

Remote verification passed: three RLS tables, four ownership policies, no direct client session updates, restricted RPC execution, invalid-code rejection. No actual client records were created for these checks.

Supabase MCP is globally configured and OAuth login succeeded, but the current task did not expose its tools. Browser dashboard access was the successful fallback. Discover actual tool availability; do not assume a CLI OAuth success exposes tools to an existing task. Never dump credential stores to work around missing tools.

## 10. Environment and running the app

All required local `.env` values are populated. Supabase database/public-auth and Pusher API credential checks succeeded. The app loaded them. This verifies connectivity, not complete multiplayer acceptance.

Required names (never document actual secret values):

```dotenv
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
CLIENT_JWT_SECRET=
PUSHER_APP_ID=
PUSHER_SECRET=
NEXT_PUBLIC_PUSHER_KEY=
NEXT_PUBLIC_PUSHER_CLUSTER=
```

Service-role key, JWT secret, and Pusher secret are server-only. Never place them in NEXT_PUBLIC variables, documentation, test fixtures, screenshots, or tool output. `.env*` is ignored except the blank `.env.example` template. Print only set/missing status when checking settings. Preserve the existing JWT secret; rotating it invalidates client cookies.

```sh
pnpm install
pnpm dev
pnpm test
pnpm typecheck
pnpm build
pnpm format
```

Dev/build intentionally use Webpack: Turbopack's CSS worker could not launch on this Windows host. `next.config.ts` sets `agentRules: false` to prevent Next.js rewriting AGENTS.md.

Node 22+ expected; bundled Node 24 was used. `npm` may not be on PATH. Discover installed tools. Previously available pnpm path:

```text
C:\Users\perokyn2\.cache\codex-runtimes\codex-primary-runtime\dependencies\bin\fallback\pnpm.cmd
```

PowerShell uses `&` to invoke a quoted executable path. Registry/network requests and tsx OS-user lookup may require the normal sandbox escalation mechanism; do not bypass permission checks.

Local base URL is usually `http://127.0.0.1:3000`. Loopback links only work on the same machine. A remote client needs a reachable host/deployment and appropriate HTTPS/auth configuration; do not present localhost as a remote invitation link.

## 11. Graphics and animation

Logical Canvas size is 1600×900, responsive with horizontal scrolling on small screens. The sixteen amendment waypoints are implemented in `geometry.ts`. Catmull–Rom sampling followed by cumulative arc-length interpolation spaces tile centers and determines tangent angles.

Square tiles rotate with the path. Size is step arc-length spacing × 1.08; dark underlay width is tile size × 1.15. Labels render after tiles, pawns above them. Tight bends/intersections and very small board sizes still warrant visual refinement against the eventual artwork.

Future assets in `public/assets/game/`:

- `baseboard.jpg`: 16:9 terrain.
- `steptype1.jpg`: neutral tile.
- `steptype2.jpg`: question tile.
- `steptype3.jpg`: forward/dynamic fallback action visual.
- `steptype4.jpg`: trap tile.
- `figures.jpg`: pawn sheet; assumed counselor crop (0,0,128,128), client (128,0,128,128).
- `controls.jpg`: planned control artwork, not integrated yet; current controls use accessible HTML/Unicode dice.

Board/tile/pawn images load automatically when present; missing files use drawn placeholders. Sprite assumptions must be verified when assets arrive. JPEG cannot provide transparency; adapt formats deliberately if needed.

Pawns animate through the movement path, including fallback, respect reduced-motion preference, and cap duration. Keep progress clamped to [0,1]: a browser bug occurred when requestAnimationFrame time preceded the recorded start and produced a negative path index. `animatedPoint()` and its regression test cover this. Question/finish UI is delayed until movement animation finishes locally.

## 12. Verification and next work

Latest checks: 19 tests passed and TypeScript passed. Webpack production build passed before the later origin fix; that fix passed tests/typecheck and live HTTP probes. Preview browser checks exercised dismissal and movement for both roles. Do not claim exhaustive live two-browser testing has been completed.

For rules changes, add meaningful deterministic engine tests and run tests/typecheck. For route/framework changes, also build. Tests inject randomness/clock inputs and include 100 simulated full sessions asserting no unanswered questions at victory.

Live acceptance checklist (prefer separate browser profiles):

1. Register/confirm/sign in counselor; do not collect or expose their password.
2. Create/load/reorder/save questionnaires; attach valid setup before generating an invitation.
3. Reject invalid, expired, and reused codes; client joins waiting room.
4. Counselor launches; both views receive identical board and initial turn.
5. Check direct prompts, neutral fallback, forward moves, traps, owner-only dismissal, and timed override.
6. Refresh/reconnect, double-click, and submit stale versions without duplicate turns.
7. Verify finish correction and delayed celebration, with global completion.
8. Save/load private notes by client number and confirm counselor isolation.

Known gaps to refine when requested:

- Final artwork/control integration and route readability.
- Stronger invariant limiting outstanding finish questions to one; retain defensive queue meanwhile.
- Note draft retention/autosave/history and unsaved-change protection.
- Disconnect pausing and client access recovery after six-hour expiry.
- Session cancellation/restart and completed-session navigation workflows.
- Deployment-level authentication/invitation rate limiting.
- Automated live RLS/concurrency/two-browser tests.
- Email confirmation onboarding/redirect polish and remote deployment.

Before each change, inspect current files and relevant remote state. Do not repeat completed migrations, reset user sessions, overwrite credentials, or introduce unrelated refactors. Keep rules in the engine, authorization on the server, presentation in components, and update this handoff when behavior changes.
