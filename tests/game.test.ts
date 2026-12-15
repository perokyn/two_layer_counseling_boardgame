import { test } from "node:test";
import assert from "node:assert/strict";
import {
  generateBoard,
  initialState,
  roll,
  dismiss,
  unanswered,
  type Board,
  type GameState,
  type SessionView,
} from "../src/lib/game";
import { track, gridTrack, animatedPoint } from "../src/lib/geometry";
import {
  DICE_FACES,
  bounceHeight,
  rotateVec3,
  targetQuatForFace,
} from "../src/lib/dice3d";
import {
  buildAnimationTimeline,
  isNewBoardMovement,
  resolveSegments,
  sampleBoardAnimation,
} from "../src/lib/board-animations";
import {
  applyDirectUpdate,
  beginLocalRoll,
  completeLocalRoll,
  createRollSyncState,
  landRoll,
  receiveRefresh,
} from "../src/lib/roll-sync";

const VALID_PIECES = [
  "straight-h",
  "straight-v",
  "turn-left",
  "turn-right",
  "turn-down-left",
  "turn-down-right",
];

function assertGridGeometry(
  count: number,
  seed: number,
  width: number,
  height: number,
) {
  const g = gridTrack(count, seed, width, height);
  assert.equal(g.tiles.length, count, `Expected ${count} tiles (${width}x${height})`);
  assert.ok(g.size > 0);
  const half = g.size / 2;
  for (let i = 0; i < g.tiles.length; i++) {
    const step = g.tiles[i];
    assert.ok(VALID_PIECES.includes(step.pieceType), `Invalid pieceType at ${i}`);
    assert.ok(
      step.x >= half && step.x <= width - half,
      `Tile ${i} x=${step.x} outside safe horizontal margin (${width}x${height})`,
    );
    assert.ok(
      step.y >= half && step.y <= height - half,
      `Tile ${i} y=${step.y} outside safe vertical margin (${width}x${height})`,
    );
    if (i > 0) {
      const prev = g.tiles[i - 1];
      const manhattan = Math.abs(step.col - prev.col) + Math.abs(step.row - prev.row);
      assert.equal(manhattan, 1, `Step ${i - 1}->${i} not orthogonally adjacent (${count})`);
    }
    for (let j = i + 3; j < g.tiles.length; j++) {
      const dist = Math.hypot(step.col - g.tiles[j].col, step.row - g.tiles[j].row);
      assert.ok(dist >= 1.4, `Tiles ${i} and ${j} overlap/touch (${dist}) for count=${count}`);
    }
  }
  const minX = Math.min(...g.tiles.map((t) => t.x));
  const maxX = Math.max(...g.tiles.map((t) => t.x));
  const minY = Math.min(...g.tiles.map((t) => t.y));
  const maxY = Math.max(...g.tiles.map((t) => t.y));
  assert.ok(minX < width * 0.35, `minX=${minX} did not reach left side (count=${count})`);
  assert.ok(maxX > width * 0.65, `maxX=${maxX} did not reach right side (count=${count})`);
  assert.ok(minY < height * 0.45, `minY=${minY} did not reach upper half (count=${count})`);
  assert.ok(maxY > height * 0.55, `maxY=${maxY} did not reach lower half (count=${count})`);
  return g;
}

test("gridTrack is deterministic and scales steps cleanly across full board space", () => {
  const seed = 98765;
  const g1 = assertGridGeometry(30, seed, 1600, 900);
  const g2 = gridTrack(30, seed, 1600, 900);
  assert.deepEqual(g1.tiles, g2.tiles);
  assert.equal(g1.size, g2.size);
  assert.ok(
    gridTrack(25, 42, 1600, 900).size > gridTrack(140, 42, 1600, 900).size,
    "Shorter boards get larger stepping stones",
  );
});

test("gridTrack distributes every count 11..160 across desktop and compact mobile boards", () => {
  for (let count = 11; count <= 160; count++) {
    assertGridGeometry(count, 42 + count, 1600, 900);
  }
  for (const count of [11, 20, 30, 50, 90, 120, 160]) {
    assertGridGeometry(count, 100 + count, 900, 1000);
  }
});
function board(indices = [3, 8], count = 20): Board {
  return {
    tiles: Array.from({ length: count }, (_, i) =>
      indices.includes(i)
        ? { kind: "question", questionId: `q${i}` }
        : { kind: "standard" },
    ),
    questions: indices.map((i, order) => ({
      id: `q${i}`,
      order,
      content: `Question ${i}`,
    })),
  };
}
test("generation reserves endpoints, places every question, two forward and two traps, without fixed fallbacks", () => {
  for (let q = 1; q < 25; q++) {
    const b = generateBoard(
      Array.from({ length: q }, (_, i) => ({
        id: `q${i}`,
        order: i,
        content: "Prompt",
      })),
      q + 10,
      () => 0,
    );
    assert.equal(b.tiles.filter((t) => t.kind === "question").length, q);
    assert.equal(b.tiles.filter((t) => t.kind === "forward").length, 2);
    assert.equal(b.tiles.filter((t) => t.kind === "trap").length, 2);
    for (const i of [0, 1, b.tiles.length - 2, b.tiles.length - 1])
      assert.equal(b.tiles[i].kind, "standard");
  }
});
test("invalid short board rejected", () =>
  assert.throws(() =>
    generateBoard([{ id: "1", order: 0, content: "Hi" }], 10, () => 0),
  ));
test("animation clamps early frame timestamps, delayed final frames, and invalid sequence arrays", () => {
  const tiles = track(30).tiles;
  const path = [0, 1, 2, 3];
  assert.equal(animatedPoint(tiles, path, -0.01).x, tiles[0].x);
  assert.equal(animatedPoint(tiles, path, 1.1).x, tiles[3].x);
  assert.ok(Number.isFinite(animatedPoint(tiles, path, 0.5).y));
  assert.ok(Number.isFinite(animatedPoint(tiles, [undefined as unknown as number, 1, 2], 0.5).x));
  assert.ok(Number.isFinite(animatedPoint(tiles, [], 0.5).x));
  assert.ok(Number.isFinite(animatedPoint([], [0, 1], 0.5).x));
});
test("neutral landing after overshooting dynamically falls back to exact earliest unanswered question", () => {
  const s = roll(board(), initialState(0), "counselor", 6, 1, 100);
  assert.equal(s.positions.counselor, 3);
  assert.equal(s.movement?.fallback, 6);
  assert.equal(s.popup?.questionId, "q3");
  assert.deepEqual(s.movement?.path, [1, 2, 3, 4, 5, 6, 5, 4, 3]);
});
test("question completion is global and a repeated landing does not reopen it", () => {
  const b = board();
  let s = roll(b, initialState(0), "counselor", 3, 1, 100);
  s = dismiss(b, s, "counselor", 200);
  s = roll(b, s, "client", 3, 1, 300);
  assert.equal(s.popup, null);
  assert.deepEqual(s.completed, ["q3"]);
  assert.equal(s.turn, "counselor");
});
test("modal rejects opponent dismissal and rolls while open; override requires strictly more than 90 seconds", () => {
  const b = board();
  let s = initialState(0);
  s.turn = "client";
  s = roll(b, s, "client", 3, 1, 100);
  assert.throws(() => dismiss(b, s, "counselor", 200));
  assert.throws(() => roll(b, s, "client", 1, 1, 200));
  assert.throws(() => dismiss(b, s, "counselor", 90_100, true));
  assert.equal(dismiss(b, s, "counselor", 90_101, true).popup, null);
});
test("finish attempt within six steps of unanswered question redirects exactly to it", () => {
  const b = board([14]);
  const s = initialState(0);
  s.positions.counselor = 17;
  const next = roll(b, s, "counselor", 6, 1, 100);
  assert.equal(next.positions.counselor, 14);
  assert.equal(next.lastRoll, 3);
  assert.equal(next.popup?.finishing, false);
  assert.equal(next.winner, null);
});
test("distant finish prompt delays completion and animation until dismissal", () => {
  const b = board([3]);
  const s = initialState(0);
  s.positions.counselor = 18;
  const next = roll(b, s, "counselor", 3, 1, 100);
  assert.equal(next.positions.counselor, 19);
  assert.equal(next.winner, null);
  assert.equal(next.popup?.finishing, true);
  assert.equal(dismiss(b, next, "counselor", 200).winner, "counselor");
});
test("defensive finish safeguard cannot leave multiple questions unanswered", () => {
  const b = board([2, 5]);
  const s = initialState(0);
  s.positions.counselor = 18;
  let next = roll(b, s, "counselor", 3, 1, 100);
  next = dismiss(b, next, "counselor", 200);
  assert.equal(next.winner, null);
  assert.equal(next.popup?.questionId, "q5");
  next = dismiss(b, next, "counselor", 300);
  assert.equal(next.winner, "counselor");
  assert.equal(unanswered(b, next).length, 0);
});
test("forward landing on neutral also checks for missed questions", () => {
  const b = board([3]);
  b.tiles[5] = { kind: "forward" };
  const s = roll(b, initialState(0), "counselor", 5, 3, 100);
  assert.equal(s.positions.counselor, 3);
  assert.equal(s.movement?.fallback, 8);
  assert.equal(s.popup?.questionId, "q3");
});
test("forward landing opens question but does not chain forward effects", () => {
  const b = board([8]);
  b.tiles[5] = { kind: "forward" };
  assert.equal(
    roll(b, initialState(0), "counselor", 5, 3, 100).popup?.questionId,
    "q8",
  );
  b.tiles[8] = { kind: "forward" };
  assert.equal(
    roll(b, initialState(0), "counselor", 5, 3, 100).positions.counselor,
    8,
  );
});
test("trap skips precisely one next turn", () => {
  const b = board([10]);
  b.tiles[2] = { kind: "trap" };
  let s = roll(b, initialState(0), "counselor", 2, 1, 10);
  assert.equal(s.stuck.counselor, true);
  assert.equal(s.turn, "client");
  s = roll(b, s, "client", 1, 1, 20);
  assert.equal(s.turn, "client");
  assert.equal(s.stuck.counselor, false);
  s = roll(b, s, "client", 3, 1, 30);
  assert.equal(s.turn, "counselor");
});
test("wrong player and invalid dice are rejected", () => {
  assert.throws(() => roll(board(), initialState(0), "client", 1, 1, 10));
  assert.throws(() => roll(board(), initialState(0), "counselor", 7, 1, 10));
});
test("arc-length geometry has exact endpoints and finite tangent-aligned coordinates", () => {
  for (const n of [11, 30, 160]) {
    const g = track(n);
    assert.equal(g.tiles.length, n);
    assert.ok(
      g.tiles.every(
        (p) =>
          Number.isFinite(p.x) &&
          Number.isFinite(p.y) &&
          Number.isFinite(p.angle),
      ),
    );
    assert.ok(Math.abs(g.tiles[0].x - 1600 * 0.082) < 0.01);
    assert.ok(Math.abs(g.tiles.at(-1)!.y - 900 * 0.14) < 0.01);
    assert.ok(g.size > 0);
  }
});
test("simulated complete sessions never finish before every prompt is completed", () => {
  let seed = 120;
  const random = (max: number) => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed % max;
  };
  for (let run = 0; run < 100; run++) {
    const b = generateBoard(
      Array.from({ length: 8 }, (_, i) => ({
        id: `q${i}`,
        order: i,
        content: "Reflect",
      })),
      30,
      random,
    );
    let s: GameState = initialState(0);
    for (let turn = 0; turn < 1500 && !s.winner; turn++) {
      s = s.popup
        ? dismiss(b, s, s.popup.owner, turn * 1000)
        : roll(b, s, s.turn, random(6) + 1, random(3) + 1, turn * 1000);
      assert.ok(Object.values(s.positions).every((p) => p >= 0 && p < 30));
      if (s.winner) assert.equal(s.completed.length, 8);
    }
    assert.ok(s.winner, "game terminates");
  }
});
test("clientFigure persists from initialState through roll and dismiss", () => {
  const b = board([4]);
  const s0 = initialState(0, "otter");
  assert.equal(s0.clientFigure, "otter");
  const s1 = roll(b, s0, "counselor", 4, 1, 100);
  assert.equal(s1.clientFigure, "otter");
  const s2 = dismiss(b, s1, "counselor", 200);
  assert.equal(s2.clientFigure, "otter");
});
test("dice3d opposite faces sum to 7 and targetQuatForFace brings each face forward", () => {
  for (const f of DICE_FACES) {
    const opp = DICE_FACES.find((o) => o.value === 7 - f.value);
    assert.ok(opp);
    assert.equal(
      f.normal.x * opp.normal.x +
        f.normal.y * opp.normal.y +
        f.normal.z * opp.normal.z,
      -1,
    );
  }
  for (const face of [1, 2, 3, 4, 5, 6] as const) {
    for (const yaw of [-0.3, 0, 0.25]) {
      const q = targetQuatForFace(face, yaw);
      const zByFace = DICE_FACES.map((f) => ({
        value: f.value,
        z: rotateVec3(f.normal, q).z,
      }));
      const target = zByFace.find((x) => x.value === face)!;
      assert.ok(target.z > 0.9, `Face ${face} z=${target.z} should be > 0.9`);
      for (const other of zByFace) {
        if (other.value !== face) {
          assert.ok(
            target.z > other.z,
            `Face ${face} (${target.z}) should exceed face ${other.value} (${other.z})`,
          );
        }
      }
    }
  }
});
test("dice3d bounceHeight starts and ends at 0 and peaks mid-flight", () => {
  assert.equal(bounceHeight(0), 0);
  assert.equal(bounceHeight(1), 0);
  let peak = 0;
  for (let i = 0; i <= 100; i++) {
    const h = bounceHeight(i / 100);
    assert.ok(h >= 0);
    if (h > peak) peak = h;
  }
  assert.ok(peak > 0.8);
});
test("roll records bird, balloon, and combined movement segments accurately", () => {
  // Forward landing -> walk + bird
  const bForward = board([12]);
  bForward.tiles[4] = { kind: "forward" };
  const sForward = roll(bForward, initialState(0), "counselor", 4, 3, 100);
  assert.deepEqual(
    sForward.movement?.segments?.map((s) => [s.kind, s.from, s.to]),
    [
      ["walk", 0, 4],
      ["bird", 4, 7],
    ],
  );

  // Neutral landing after skipped question -> walk + balloon
  const bReturn = board([3]);
  const sReturn = roll(bReturn, initialState(0), "counselor", 6, 1, 100);
  assert.deepEqual(
    sReturn.movement?.segments?.map((s) => [s.kind, s.from, s.to]),
    [
      ["walk", 0, 6],
      ["balloon", 6, 3],
    ],
  );

  // Forward landing onto neutral past missed question -> walk + bird + balloon
  const bCombo = board([3]);
  bCombo.tiles[5] = { kind: "forward" };
  const sCombo = roll(bCombo, initialState(0), "counselor", 5, 3, 100);
  assert.deepEqual(
    sCombo.movement?.segments?.map((s) => [s.kind, s.from, s.to]),
    [
      ["walk", 0, 5],
      ["bird", 5, 8],
      ["balloon", 8, 3],
    ],
  );

  // Backward finish redirect -> balloon
  const bFinishBack = board([14]);
  const sPre = initialState(0);
  sPre.positions.counselor = 17;
  const sFinishBack = roll(bFinishBack, sPre, "counselor", 5, 1, 100);
  assert.deepEqual(
    sFinishBack.movement?.segments?.map((s) => [s.kind, s.from, s.to]),
    [["balloon", 17, 14]],
  );
});
test("board animation timeline samples bird, balloon, and out-of-range timestamps safely", () => {
  const g = gridTrack(20, 42);
  const segs = resolveSegments(
    {
      role: "counselor",
      path: [1, 2, 3, 4, 5, 6, 3],
      fallback: 6,
      segments: [
        { kind: "walk", from: 0, to: 3, path: [1, 2, 3] },
        { kind: "bird", from: 3, to: 6, path: [4, 5, 6] },
        { kind: "balloon", from: 6, to: 3, path: [5, 4, 3] },
      ],
    },
    0,
    20,
  );
  const timeline = buildAnimationTimeline(segs);
  assert.equal(timeline.items.length, 3);
  assert.ok(timeline.totalMs > 0);

  const atStart = sampleBoardAnimation(g.tiles, timeline, -100, g.size);
  assert.equal(atStart.kind, "walk");
  assert.equal(atStart.figureX, g.tiles[0].x);
  assert.equal(atStart.figureY, g.tiles[0].y);

  const midBird = sampleBoardAnimation(
    g.tiles,
    timeline,
    (timeline.items[1].startMs + timeline.items[1].endMs) / 2,
    g.size,
  );
  assert.equal(midBird.kind, "bird");
  assert.ok(midBird.bird && midBird.bird.carrying);

  const midBalloon = sampleBoardAnimation(
    g.tiles,
    timeline,
    (timeline.items[2].startMs + timeline.items[2].endMs) / 2,
    g.size,
  );
  assert.equal(midBalloon.kind, "balloon");
  assert.ok(midBalloon.balloon && midBalloon.balloon.inBasket);

  const atEnd = sampleBoardAnimation(
    g.tiles,
    timeline,
    timeline.totalMs + 500,
    g.size,
  );
  assert.equal(atEnd.figureX, g.tiles[3].x);
  assert.equal(atEnd.figureY, g.tiles[3].y);
});

function makeSession(
  boardConfig: Board,
  gameState: GameState,
  version: number,
): SessionView {
  return {
    id: "sess-1",
    status: gameState.winner ? "finished" : "in_game",
    board_config: boardConfig,
    game_state: gameState,
    version,
    client_name: "Alex",
  };
}

test("rollSync prevents Pusher self-echo after POST from cutting off bird/balloon animation", () => {
  const b = board([14]);
  b.tiles[4] = { kind: "forward" };
  let s0 = initialState(0, "fox");
  s0.turn = "client";
  const initialSession = makeSession(b, s0, 1);

  const s1 = roll(b, s0, "client", 4, 3, 100);
  const postResp = makeSession(b, s1, 2);
  const echoGet = structuredClone(postResp);

  let sync = createRollSyncState(initialSession);
  const started = beginLocalRoll(sync, false);
  sync = started.sync;
  assert.equal(started.diceRolling, true);
  assert.ok(started.signal);

  const completed = completeLocalRoll(sync, postResp, false);
  sync = completed.sync;
  assert.equal(completed.commitSession, null);
  assert.deepEqual(completed.signal, { id: started.signal!.id, targetFace: 4 });

  const echoed = receiveRefresh(sync, echoGet, false);
  sync = echoed.sync;
  assert.equal(echoed.commitSession, null);
  assert.equal(echoed.signal, null);
  assert.equal(echoed.diceRolling, null);

  const landed = landRoll(sync, started.signal!.id);
  sync = landed.sync;
  assert.equal(landed.handled, true);
  assert.ok(landed.commitSession);
  assert.equal(landed.commitSession!.version, 2);
  assert.deepEqual(
    landed.commitSession!.game_state!.movement?.segments?.map((seg) => seg.kind),
    ["walk", "bird"],
  );

  // Stale/duplicate landing event cannot replay or clear newer state
  const duplicateLand = landRoll(sync, started.signal!.id);
  assert.equal(duplicateLand.handled, false);
  assert.equal(duplicateLand.commitSession, null);
});

test("rollSync handles Pusher echo arriving before POST resolves during balloon roll", () => {
  const b = board([3]);
  let s0 = initialState(0, "fox");
  s0.turn = "client";
  const initialSession = makeSession(b, s0, 1);

  const s1 = roll(b, s0, "client", 6, 1, 100);
  const echoGet = makeSession(b, s1, 2);
  const postResp = structuredClone(echoGet);

  let sync = createRollSyncState(initialSession);
  const started = beginLocalRoll(sync, false);
  sync = started.sync;
  const rollId = started.signal!.id;

  // Pusher echo returns before POST finishes: supplies targetFace without early Board commit
  const echoed = receiveRefresh(sync, echoGet, false);
  sync = echoed.sync;
  assert.equal(echoed.commitSession, null);
  assert.deepEqual(echoed.signal, { id: rollId, targetFace: 6 });

  // POST resolves afterwards: stays buffered without resetting DiceTray signal
  const completed = completeLocalRoll(sync, postResp, false);
  sync = completed.sync;
  assert.equal(completed.commitSession, null);
  assert.equal(completed.signal, null);

  // Dice finishes bouncing -> commits once with balloon segment preserved
  const landed = landRoll(sync, rollId);
  assert.equal(landed.handled, true);
  assert.deepEqual(
    landed.commitSession!.game_state!.movement?.segments?.map((seg) => seg.kind),
    ["walk", "balloon"],
  );
});

test("rollSync buffers observer roll until dice lands and ignores duplicate poll", () => {
  const b = board([3]);
  const s0 = initialState(0, "bunny");
  const initialSession = makeSession(b, s0, 5);
  const s1 = roll(b, s0, "counselor", 6, 1, 100);
  const remoteRoll = makeSession(b, s1, 6);

  let sync = createRollSyncState(initialSession);
  const refreshed = receiveRefresh(sync, remoteRoll, false);
  sync = refreshed.sync;
  assert.equal(refreshed.commitSession, null);
  assert.equal(refreshed.diceRolling, true);
  assert.equal(refreshed.signal?.targetFace, 6);

  // 5s poll of same version does nothing
  const repolled = receiveRefresh(sync, structuredClone(remoteRoll), false);
  assert.equal(repolled.commitSession, null);
  assert.equal(repolled.signal, null);

  const landed = landRoll(sync, refreshed.signal!.id);
  assert.equal(landed.handled, true);
  assert.equal(landed.commitSession?.version, 6);
  assert.deepEqual(
    landed.commitSession?.game_state?.movement?.segments?.map((s) => s.kind),
    ["walk", "balloon"],
  );
});

test("rollSync commits immediately when waiting room enters active board or figure changes", () => {
  const b = board([3]);
  const waitingSession: SessionView = {
    id: "sess-1",
    status: "client_waiting",
    board_config: null,
    game_state: { clientFigure: "fox" } as unknown as GameState,
    version: 3,
    client_name: "Alex",
  };
  let sync = createRollSyncState(waitingSession);

  const startedGame = makeSession(b, initialState(100, "fox"), 4);
  const firstActive = receiveRefresh(sync, startedGame, false);
  sync = firstActive.sync;
  assert.ok(firstActive.commitSession);
  assert.equal(firstActive.signal, null);
  assert.equal(sync.hasActiveBoard, true);

  // Simulate counselor roll then client figure change on top of existing movement
  const rolledState = roll(b, startedGame.game_state!, "counselor", 6, 1, 200);
  sync = applyDirectUpdate(sync, makeSession(b, rolledState, 5));

  const figureUpdatedState: GameState = { ...rolledState, clientFigure: "otter" };
  const figureRefresh = receiveRefresh(
    sync,
    makeSession(b, figureUpdatedState, 6),
    false,
  );
  assert.ok(figureRefresh.commitSession);
  assert.equal(figureRefresh.signal, null);
  assert.equal(isNewBoardMovement(rolledState, figureUpdatedState), false);
});

test("isNewBoardMovement distinguishes real rolls from mount, figure updates, and dismiss", () => {
  const b = board([3]);
  const s0 = initialState(0, "fox");
  const s1 = roll(b, s0, "counselor", 6, 1, 100);
  const s1Figure: GameState = { ...s1, clientFigure: "bear" };
  const s2 = dismiss(b, s1Figure, "counselor", 200);

  assert.equal(isNewBoardMovement(null, s1), false);
  assert.equal(isNewBoardMovement(s0, s1), true);
  assert.equal(isNewBoardMovement(s1, s1Figure), false);
  assert.equal(isNewBoardMovement(s1Figure, s2), false);
});
