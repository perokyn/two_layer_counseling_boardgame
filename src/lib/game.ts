import type { ClientFigureId } from "./figures";

export type Role = "counselor" | "client";
export type Status =
  "pending" | "ready_to_join" | "client_waiting" | "in_game" | "finished";
export type Question = {
  id: string;
  order: number;
  content: string;
  type?: string;
};
export type Tile = {
  kind: "standard" | "question" | "forward" | "trap";
  questionId?: string;
};
export type Board = { tiles: Tile[]; questions: Question[]; seed?: number };
export type Popup = {
  questionId: string;
  owner: Role;
  openedAt: number;
  finishing: boolean;
};
export type MovementSegment = {
  kind: "walk" | "bird" | "balloon";
  from: number;
  to: number;
  path: number[];
};
export type GameState = {
  turn: Role;
  positions: Record<Role, number>;
  stuck: Record<Role, boolean>;
  completed: string[];
  popup: Popup | null;
  winner: Role | null;
  lastRoll: number | null;
  notice: string;
  startedAt: number;
  movement: {
    role: Role;
    path: number[];
    fallback: number | null;
    segments?: MovementSegment[];
  } | null;
  clientFigure?: ClientFigureId;
};
export type SessionView = {
  id: string;
  status: Status;
  board_config: Board | null;
  game_state: GameState | null;
  version: number;
  client_name: string | null;
  client_number?: string;
  attached_questions?: Question[];
  step_count?: number;
  session_code?: string | null;
  code_expires_at?: string | null;
  is_used?: boolean;
};
const other = (role: Role): Role =>
  role === "counselor" ? "client" : "counselor";

export function generateBoard(
  questions: Question[],
  count: number,
  random: (max: number) => number,
): Board {
  if (
    !questions.length ||
    count < questions.length + 10 ||
    count > 160 ||
    !Number.isInteger(count)
  )
    throw new Error(
      "Choose 1–150 questions and a board of question count + 10 to 160 steps.",
    );
  if (new Set(questions.map((q) => q.id)).size !== questions.length)
    throw new Error("Question identifiers must be unique.");
  const tiles: Tile[] = Array.from({ length: count }, () => ({
    kind: "standard",
  }));
  const slots = Array.from({ length: count - 4 }, (_, i) => i + 2);
  for (let i = slots.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  questions.forEach((q) => {
    tiles[slots.pop()!] = { kind: "question", questionId: q.id };
  });
  for (let i = 0; i < 2; i++) tiles[slots.pop()!] = { kind: "forward" };
  for (let i = 0; i < 2; i++) tiles[slots.pop()!] = { kind: "trap" };
  const seed = random(1_000_000_000) || 42;
  return { tiles, questions: structuredClone(questions), seed };
}
export function initialState(
  now: number,
  clientFigure?: ClientFigureId,
): GameState {
  return {
    turn: "counselor",
    positions: { counselor: 0, client: 0 },
    stuck: { counselor: false, client: false },
    completed: [],
    popup: null,
    winner: null,
    lastRoll: null,
    notice: "The counselor rolls first. Take your time together.",
    startedAt: now,
    movement: null,
    ...(clientFigure ? { clientFigure } : {}),
  };
}
export function unanswered(board: Board, state: GameState) {
  return board.tiles.flatMap((tile, index) =>
    tile.questionId && !state.completed.includes(tile.questionId)
      ? [{ index, id: tile.questionId }]
      : [],
  );
}
function endTurn(state: GameState) {
  const next = other(state.turn);
  if (state.stuck[next]) {
    state.stuck[next] = false;
    state.notice += ` ${next === "client" ? "Client" : "Counselor"} rests this turn. Roll again.`;
  } else state.turn = next;
}
function walk(
  state: GameState,
  destination: number,
  kind: MovementSegment["kind"] = "walk",
) {
  const from = state.positions[state.turn];
  if (destination === from) return;
  const direction = Math.sign(destination - from);
  const segPath: number[] = [];
  for (let i = from; i !== destination;) {
    i += direction;
    state.movement!.path.push(i);
    segPath.push(i);
  }
  state.movement!.segments ??= [];
  state.movement!.segments.push({
    kind,
    from,
    to: destination,
    path: segPath,
  });
  state.positions[state.turn] = destination;
}
function showQuestion(
  state: GameState,
  id: string,
  now: number,
  finishing = false,
) {
  state.popup = { questionId: id, owner: state.turn, openedAt: now, finishing };
}
export function roll(
  board: Board,
  previous: GameState,
  role: Role,
  dice: number,
  forward: number,
  now: number,
): GameState {
  if (previous.winner || previous.popup || previous.turn !== role)
    throw new Error("Wait for your turn and close the current question first.");
  if (
    !Number.isInteger(dice) ||
    dice < 1 ||
    dice > 6 ||
    !Number.isInteger(forward) ||
    forward < 1 ||
    forward > 3
  )
    throw new Error("Invalid dice or movement.");
  const state = structuredClone(previous);
  state.lastRoll = dice;
  state.movement = { role, path: [], fallback: null, segments: [] };
  state.notice = `${role === "client" ? "Client" : "Counselor"} rolled ${dice}.`;
  const finish = board.tiles.length - 1;
  const pending = unanswered(board, state);
  const startPos = state.positions[role];
  let target = Math.min(finish, startPos + dice);
  let redirectedBack = false;
  // A finish attempt within six steps of the earliest outstanding prompt redirects to it.
  if (
    target === finish &&
    pending.length &&
    Math.abs(pending[0].index - startPos) <= 6
  ) {
    target = pending[0].index;
    redirectedBack = target < startPos;
    state.movement.fallback = target;
    const distance = Math.abs(target - startPos);
    state.lastRoll = distance || dice;
    state.notice = `Finish check: move ${redirectedBack ? "back" : "forward"} ${distance} steps to the remaining question. The roll is adjusted to land exactly on it.`;
  }
  walk(state, target, redirectedBack ? "balloon" : "walk");
  const tile = board.tiles[target];
  if (tile.kind === "forward") {
    walk(state, Math.min(finish, target + forward), "bird");
    state.notice += ` A tailwind carries you forward ${state.positions[role] - target} steps.`;
    target = state.positions[role];
    // Forward landings resolve questions and neutral fallback, but never chain action/trap effects.
  }
  if (target === finish) {
    if (pending.length) {
      showQuestion(state, pending[0].id, now, true);
      state.notice += " One last reflection before the celebration.";
    } else {
      state.winner = role;
      state.notice = "The journey is complete. Thank you for sharing.";
    }
    return state;
  }
  const landed = board.tiles[target];
  if (landed.questionId && !state.completed.includes(landed.questionId)) {
    showQuestion(state, landed.questionId, now);
    return state;
  }
  const neutral =
    landed.kind === "standard" ||
    (landed.kind === "question" &&
      state.completed.includes(landed.questionId!));
  const skipped = pending.find((q) => q.index < target);
  if (neutral && skipped) {
    state.movement.fallback = target;
    walk(state, skipped.index, "balloon");
    state.notice += ` This square becomes a reflection return. Move back to step ${skipped.index + 1}.`;
    showQuestion(state, skipped.id, now);
    return state;
  }
  if (tile.kind === "trap") {
    state.stuck[role] = true;
    state.notice += " Pause here: you will rest on your next turn.";
  }
  endTurn(state);
  return state;
}
export function dismiss(
  board: Board,
  previous: GameState,
  role: Role,
  now: number,
  override = false,
): GameState {
  const popup = previous.popup;
  if (!popup || previous.winner)
    throw new Error("There is no question to close.");
  if (
    override
      ? role !== "counselor" ||
        popup.owner !== "client" ||
        now - popup.openedAt <= 90_000
      : role !== popup.owner
  )
    throw new Error(
      "Only the active player can close this question. Counselor override unlocks after 90 seconds.",
    );
  const state = structuredClone(previous);
  state.completed = [...new Set([...state.completed, popup.questionId])];
  state.popup = null;
  state.movement = null;
  if (popup.finishing) {
    const remaining = unanswered(board, state);
    // Defensive invariant: never finish with unanswered prompts, even if several were bypassed.
    if (remaining.length) showQuestion(state, remaining[0].id, now, true);
    else {
      state.winner = popup.owner;
      state.notice = "Every reflection is complete. Your journey is finished.";
    }
  } else {
    state.notice = "Reflection complete. Continue when you are ready.";
    endTurn(state);
  }
  return state;
}
