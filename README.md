# Along the Way

A two-player counseling board game built with Next.js App Router, TypeScript, Tailwind, Supabase, Pusher, Tiptap, and dnd-kit. Artwork is intentionally deferred; the Canvas board uses drawn placeholders and automatically loads board/tile/pawn images when added.

## Run

Requires Node.js 22+ and pnpm.

```sh
pnpm install
pnpm dev
```

Open http://localhost:3000. `/demo` is a local two-role board preview that does not need credentials. It is clearly separated from live sessions and does not store clinical data.

## Configure live sessions

1. Create a Supabase project with email/password authentication. Apply `supabase/migrations/20260923_init.sql` to a fresh project. This migration replaces the original draft schema; do not apply it on top of an existing draft deployment without an explicit upgrade migration.
2. Copy `.env.example` to `.env.local`. Set the Supabase project URL, anon key, and server-only service-role key.
3. Set `CLIENT_JWT_SECRET` to a cryptographically random secret of at least 32 characters. For example, generate 32 random bytes as hex using Node's crypto module.
4. Create a Pusher Channels app and fill in its app ID, key, secret, and cluster. Client events need not be enabled: dice outcomes are generated and validated by the server.
5. Set Supabase's Site URL to the app origin and configure email confirmation delivery. Confirm the counselor email before signing in if confirmation is enabled.
6. Restart the app. Use HTTPS in production; client cookies are Secure in production and last six hours. Local development allows HTTP cookies.

## Session flow

- `/counselor/register` and `/counselor/login`: counselor accounts.
- `/counselor/dashboard`: enter client number, prepare notes, write/load/reorder questions, set board length, attach, then generate an invitation. The code expires exactly ten minutes after generation. Share it externally; this app does not send email.
- `/client/login`: name plus single-use code. Atomic claim changes `ready_to_join` to `client_waiting` and issues an HttpOnly session credential.
- `/client/game/[sessionId]`: waiting room, then shared game when the counselor launches it.
- `/counselor/game/[sessionId]`: the same game, with private notes and optional time display.

Sessions follow `pending → ready_to_join → client_waiting → in_game → finished`. Question and board setup locks when the client joins. Existing sessions can be restored from the dashboard. Replacing an unclaimed code invalidates the earlier code. Finished sessions remain readable to their participants; notes remain editable by their counselor.

## Current game rules (latest conversation takes precedence over draft amendments)

- Counselor starts; pawns start at index 0. Up to 150 questions, with question count + 10 to 160 board steps.
- Every question is completed once per session when its popup closes. Only the active player may dismiss; counselor override is available after a client prompt has been open for more than 90 seconds.
- Questions are randomly placed on unique interior tiles; the first two and final two tiles start standard. Two forward triggers and two trap tiles occupy other distinct interior tiles. No fixed fallback tiles.
- A neutral landing (including an already completed question) checks all unanswered questions behind the pawn. If any exist, that landing becomes a dynamic fallback to the earliest one along the route. Both players see its question. The fallback marker lasts for that move and is not a permanent board mutation.
- Forward triggers advance 1–3 steps. Secondary landings open questions or resolve neutral fallback but do not chain forward/trap effects. This intentionally gives question handling priority over the amendment's old no-secondary-question rule.
- A trap causes exactly one missed next turn. Movement/skip notices are synchronized, nonblocking text.
- A roll that reaches the finish while questions remain redirects to the earliest unanswered question if its absolute distance from the pawn's pre-roll position is at most six. The displayed die changes to that exact distance, with a notice explaining the adjustment and whether movement is backward or forward.
- If that question is more than six steps away, the pawn reaches the finish but its final question opens before winner status or celebration. All outstanding prompts must close before completion; a defensive queue handles more than one. Dynamic neutral fallback normally resolves skipped prompts earlier, but random special-tile landings cannot mathematically guarantee only one remains.
- A forward-trigger finish also runs the final-question safeguard. Winning never requires an exact roll after all questions are completed.

## Synchronization and security

All participant access is checked server-side. Counselor routes refresh Supabase cookies in Next.js Proxy and also validate access on the server. Client tokens are signed with HS256, scoped to one session, and checked for expiry/issuer/audience. Clinical notes are sanitized and queried by client number within counselor ownership; they never enter game payloads. Questionnaire/notes RLS enforces ownership.

Game mutations use an atomic database compare-and-swap on the session version. A stale click/retry returns 409 instead of advancing twice. The server generates all randomness. Pusher `game-state-sync` events carry accepted game state and revision on authorized `presence-session-[id]` channels. Clients refetch authoritative state, including after reconnect; five-second polling recovers missed/failed broadcasts and launches waiting rooms. Client-controlled `client-roll-dice` outcomes are intentionally not accepted.

Deployment should provide an ingress rate limit for invitation and login attempts. No infrastructure-specific rate limiter is configured in this repository. Session cookies expire after six hours; automatic extension, invitation-based recovery after that expiry, and forced pause on partner disconnection are not implemented. A disconnected participant can reconnect within that window; turns still enforce role ownership.

## Verification

```sh
pnpm test
pnpm typecheck
pnpm build
```

Automated tests cover random board allocation, dynamic fallback, global question completion, forward landing behavior, finishing guards, modal authorization, trap turn skipping, route geometry, animation timestamp boundaries, and 100 simulated complete sessions.

Development and build scripts use Webpack because Turbopack's CSS worker could not launch on the development Windows host. The app does not require Turbopack.

Live integration requires project credentials and an applied migration. Verify in two browser profiles: register counselor, attach questions, generate/share code, join client, start, alternate turns, reload each side, save/load private notes, and verify invalid/expired/reused invitations fail.

Framework references used: [Next.js Proxy](https://nextjs.org/docs/app/getting-started/proxy), [Supabase server-side clients](https://supabase.com/docs/guides/auth/server-side/creating-a-client), [Pusher channel authorization](https://pusher.com/docs/channels/server_api/authorizing-users/).
