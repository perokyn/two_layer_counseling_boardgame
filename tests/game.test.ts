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
} from "../src/lib/game";
import { track, gridTrack, animatedPoint } from "../src/lib/geometry";

test("gridTrack generates deterministic 50px tile grid layout with valid piece types", () => {
  const seed = 98765;
  const g1 = gridTrack(30, seed);
  const g2 = gridTrack(30, seed);
  assert.equal(g1.tiles.length, 30);
  assert.deepEqual(g1.tiles, g2.tiles);
  for (const step of g1.tiles) {
    assert.ok(step.col >= 0 && step.col < 32);
    assert.ok(step.row >= 0 && step.row < 18);
    assert.equal(step.x, step.col * 50 + 25);
    assert.equal(step.y, step.row * 50 + 25);
    assert.ok(
      [
        "straight-h",
        "straight-v",
        "turn-left",
        "turn-right",
        "turn-down-left",
        "turn-down-right",
      ].includes(step.pieceType),
    );
  }
  for (let i = 0; i < g1.tiles.length; i++) {
    for (let j = i + 3; j < g1.tiles.length; j++) {
      const dist = Math.hypot(g1.tiles[i].col - g1.tiles[j].col, g1.tiles[i].row - g1.tiles[j].row);
      assert.ok(dist >= 1.4, `Tiles ${i} and ${j} maintain spacious track gaps`);
    }
  }
});

test("gridTrack guarantees full requested tile count for large step counts up to 160", () => {
  for (const count of [50, 90, 120, 150, 160]) {
    const g = gridTrack(count, 42);
    assert.equal(g.tiles.length, count, `Expected ${count} tiles, got ${g.tiles.length}`);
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
