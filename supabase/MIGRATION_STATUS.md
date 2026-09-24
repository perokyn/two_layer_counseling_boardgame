# Remote migration status

- Project: `ukubbujyvhbrgahvbwhu` (`counseling`)
- Applied: `20260923_init.sql` on 2026-09-23 through the authenticated Supabase SQL Editor.
- Preflight: no tables existed in `public` or `supabase_migrations`.
- Application schema was applied in a single transaction.
- Migration history records version `20260923`, name `init`, and the executed SQL in `supabase_migrations.schema_migrations`. The history table also has RLS enabled and no anon/authenticated table privileges.

Verified against the remote database:

1. All three application tables exist with row-level security enabled.
2. All four ownership policies exist.
3. Neither anon nor authenticated roles can directly update game sessions.
4. Only the service role among the app roles can execute the session-code claim function.
5. An invalid session code returns `INVALID_CODE`, false, and a null session ID.

No application or client records were created by verification. Subsequent setup populated the local runtime environment variables. Supabase database access, the public auth settings endpoint, and Pusher credentials passed connection checks. Full multiplayer acceptance testing remains separate; see the root AGENTS.md for the current handoff.
