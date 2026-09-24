export const WAYPOINTS = [
  [0.082, 0.775],
  [0.16, 0.82],
  [0.275, 0.755],
  [0.245, 0.52],
  [0.38, 0.44],
  [0.42, 0.62],
  [0.545, 0.78],
  [0.625, 0.66],
  [0.54, 0.485],
  [0.585, 0.36],
  [0.735, 0.3],
  [0.855, 0.44],
  [0.76, 0.6],
  [0.865, 0.78],
  [0.795, 0.22],
  [0.92, 0.14],
];
export type Point = { x: number; y: number; angle: number };
export function animatedPoint(
  tiles: Point[],
  sequence: number[],
  progress: number,
): Point {
  const bounded = Math.max(0, Math.min(1, progress));
  const position = bounded * (sequence.length - 1);
  const index = Math.floor(position);
  const a = tiles[sequence[index]],
    b = tiles[sequence[Math.min(sequence.length - 1, index + 1)]];
  return {
    x: a.x + (b.x - a.x) * (position - index),
    y: a.y + (b.y - a.y) * (position - index),
    angle: 0,
  };
}
export function track(count: number, width = 1600, height = 900) {
  const points = WAYPOINTS.map(([x, y]) => ({ x: x * width, y: y * height }));
  const samples: { x: number; y: number; distance: number }[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)],
      p1 = points[i],
      p2 = points[i + 1],
      p3 = points[Math.min(points.length - 1, i + 2)];
    for (let k = 0; k <= 100; k++) {
      const t = k / 100;
      const axis = (a: number, b: number, c: number, d: number) =>
        0.5 *
        (2 * b +
          (-a + c) * t +
          (2 * a - 5 * b + 4 * c - d) * t * t +
          (-a + 3 * b - 3 * c + d) * t * t * t);
      const x = axis(p0.x, p1.x, p2.x, p3.x),
        y = axis(p0.y, p1.y, p2.y, p3.y),
        last = samples.at(-1);
      samples.push({
        x,
        y,
        distance: last ? last.distance + Math.hypot(x - last.x, y - last.y) : 0,
      });
    }
  }
  const length = samples.at(-1)!.distance,
    delta = length / (count - 1);
  let cursor = 1;
  const tiles: Point[] = Array.from({ length: count }, (_, i) => {
    const d = i * delta;
    while (cursor < samples.length - 1 && samples[cursor].distance < d)
      cursor++;
    const a = samples[cursor - 1],
      b = samples[cursor],
      ratio = (d - a.distance) / (b.distance - a.distance || 1);
    return {
      x: a.x + (b.x - a.x) * ratio,
      y: a.y + (b.y - a.y) * ratio,
      angle: Math.atan2(b.y - a.y, b.x - a.x),
    };
  });
  return { tiles, samples, size: delta * 1.08 };
}
