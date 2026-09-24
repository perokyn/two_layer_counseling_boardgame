# Specification Addendum & Implementation Resolutions (`SPEC_CLARIFICATIONS.md`)

This document resolves open architectural questions, race conditions, game balance rules, and geometry constraints for agents implementing the Counseling Board Game Platform.

---

## 1. Session Lifecycle & Readiness States

### State Machine Transition Table
To eliminate conflicts between client arrival and counselor game creation, replace binary status flags with the following explicit session lifecycle:

| Status | Counselor Action | Client View | Transitions To |
| :--- | :--- | :--- | :--- |
| `pending` | Counselor generates code, inputs `client_number`, edits notes/questions. | Cannot connect yet. | `ready_to_join` |
| `ready_to_join` | Counselor attaches questions and sets step count. | Can validate code via `/client/login`. | `client_waiting` |
| `client_waiting` | Client has successfully claimed code; Counselor still on dashboard. | Client sees animated waiting room: *"Waiting for Counselor to launch the game..."* | `in_game` |
| `in_game` | Counselor clicks "Start Game" (generates board & Pusher room). | Both viewports redirect to `/game/[sessionId]` and subscribe to Pusher channel. | `finished` |
| `finished` | Either player crosses the final tile. | Victory / Wrap-up modal displayed. Notes remain editable by Counselor. | N/A |

### Code Validation Expiration Guard
In the SQL stored procedure (`validate_and_claim_session_code`), enforce boundary equality on time validation to prevent claiming expired codes at the exact expiration timestamp:

```sql
-- Updated strict expiration guard:
IF v_session.code_expires_at <= timezone('utc'::text, now()) THEN
    RETURN QUERY SELECT FALSE, 'CODE_EXPIRED'::TEXT, NULL::UUID, NULL::UUID, NULL::TEXT;
    RETURN;
END IF;
```

---

## 2. Client Persistence, Reconnection & Pusher Authorization

### Persistent Client Credential
1. **Minting:** Upon successful code claim via `validate_and_claim_session_code`, the server signs a stateless JWT containing:
   - `sessionId`: Target session UUID.
   - `clientName`: Sanitized display name.
   - `role`: `'client'`.
2. **Storage:** Set in an `HttpOnly`, `SameSite=Lax`, `Secure` cookie named `client_session_token` valid for 6 hours.
3. **Pusher Authentication Endpoint (`/api/pusher/auth`):**
   - Counselor requests verify their Supabase session (`auth.uid() = session.counselor_id`).
   - Client requests verify the `client_session_token` JWT matching `channel_name === presence-session-${payload.sessionId}`.
   - Reconnections read directly from the cookie without prompting for the code again.

---

## 3. Game Mechanics & Rule Definitions

### Turn Order & Overshoot
- **First Player:** The **Counselor** always rolls first to establish clinical control and guide the client.
- **Winning / Overshoot Condition:** Reaching the final tile ($N - 1$) does **not** require an exact roll. Any roll $\ge \text{remaining steps}$ advances the figure directly to the final tile and triggers the conclusion.

### Special Tile Distribution & Ranges
For a board of size $N$ with $Q$ attached questions:
- **Questions ($Q$ tiles):** Placed at random unique indices strictly within the range $[2, N - 3]$.
- **Action Steps (4 tiles total):**
  - **2 Fallback Tiles:** Move player backward by $d \in [1, 3]$ tiles.
  - **2 Fall-forward Tiles:** Move player forward by $d \in [1, 3]$ tiles.
- **Trap Steps (2 tiles total):** Landed player misses their next turn (`stuck = true`).
- **Minimum Buffer:** The first two tiles ($0, 1$) and the last two tiles ($N-2, N-1$) must only be `standard` steps (`steptype1.jpg`).
- **Chained Trigger Rule:** Secondary landings triggered by Fallback or Fall-forward tiles **do not** trigger nested actions or questions; secondary tiles are treated as standard steps.

### Question Encounter Guarantee
To ensure therapeutic questions are not skipped entirely by random dice rolls:
- If a player passes over a Question tile without landing on it, the question is **not** discarded; it remains active on the board.
- When an active player rolls a number that passes the nearest upcoming Question tile, their movement **snaps to that Question tile**, terminating the turn there to guarantee that clinical inquiry takes precedence over racing to the finish.

### Synchronized Modal Dismissal
- When a Question modal appears, both players see the popup simultaneously.
- **Dismissal Authority:** Only the **active player** who landed on the tile can dismiss the modal by clicking the **"X"** button, unpausing the turn and ending their move.
- **Counselor Override:** The Counselor has an administrative "Advance Turn" override in their sidebar if a client remains idle or disconnected on a question prompt for $> 90$ seconds.

---

## 4. Board Waypoints, Geometry & Continuous Tile Alignment

### Normalized Spline Anchors (`public/assets/game/baseboard.jpg`)
Use the following 16 normalized coordinate waypoints $(x, y) \in [0, 1]$ mapped across the 16:9 illustration canvas:

```typescript
export const BOARD_WAYPOINTS = [
  { x: 0.082, y: 0.775 }, // 0: Start portal
  { x: 0.160, y: 0.820 }, // 1: Lower clearing
  { x: 0.275, y: 0.755 }, // 2: Forest path
  { x: 0.245, y: 0.520 }, // 3: River bend
  { x: 0.380, y: 0.440 }, // 4: Village approach
  { x: 0.420, y: 0.620 }, // 5: Village stream
  { x: 0.545, y: 0.780 }, // 6: Bridge base
  { x: 0.625, y: 0.660 }, // 7: Stone bridge crest
  { x: 0.540, y: 0.485 }, // 8: Mountain entrance
  { x: 0.585, y: 0.360 }, // 9: Mountain switchback
  { x: 0.735, y: 0.300 }, // 10: Mountain overlook
  { x: 0.855, y: 0.440 }, // 11: High dune curve
  { x: 0.760, y: 0.600 }, // 12: Desert ruins
  { x: 0.865, y: 0.780 }, // 13: Oasis bend
  { x: 0.795, y: 0.220 }, // 14: Coastal stair
  { x: 0.920, y: 0.140 }, // 15: Celestial temple end
];
```

### Edge-to-Edge Continuity & Corner Gap Elimination
Square tiles rotated around high-curvature segments (e.g., the bridge crest or mountain switchback) create visible wedge-shaped gaps or overlaps. To achieve a smooth road appearance:
1. **Dynamic Tile Size:** Set tile dimension $S$ directly proportional to the arc-length step delta:
   $$S = \Delta s \times 1.08$$
   The $8\%$ dimensional scale factor provides a slight overlap between consecutive squares, sealing boundary seams without hiding tile content.
2. **Underlay Stroke:** Before rendering image tiles, render an underlying dark path strip (color `#2D251E`, width $S \times 1.15$) directly along the spline path using `ctx.stroke()`. This ensures no background pixels show through sharp corner turns.

---

## 5. Sprite Sheet Sub-Rectangles (`public/assets/game/`)

### Controls Sheet (`controls.jpg`)
Assumed $1024 \times 512$ sprite layout:
- **Dice Face 1–6:** $X \in [0, 768]$, $Y \in [0, 128]$, six $128 \times 128$ squares.
- **Roll Button (Normal):** $X: 0, Y: 128, W: 240, H: 80$.
- **Roll Button (Pressed / Disabled):** $X: 240, Y: 128, W: 240, H: 80$.
- **Dice Cup / Shaker Icon:** $X: 480, Y: 128, W: 128, H: 128$.

### Figures Sheet (`figures.jpg`)
Assumed $512 \times 256$ avatar layout:
- **Counselor Pawn (Blue/Silver Guardian):** $X: 0, Y: 0, W: 128, H: 128$.
- **Client Pawn (Gold/Amber Adventurer):** $X: 128, Y: 0, W: 128, H: 128$.
- **Pawn Shadow:** $X: 256, Y: 0, W: 128, H: 64$.