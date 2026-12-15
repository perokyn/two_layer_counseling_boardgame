export type Vec3 = { x: number; y: number; z: number };
export type Quat = { x: number; y: number; z: number; w: number };

export type DiceFaceDef = {
  value: 1 | 2 | 3 | 4 | 5 | 6;
  normal: Vec3;
  u: Vec3;
  v: Vec3;
  corners: [Vec3, Vec3, Vec3, Vec3];
  pips: readonly [number, number][];
};

const PIP_LAYOUTS: Record<1 | 2 | 3 | 4 | 5 | 6, readonly [number, number][]> = {
  1: [[0, 0]],
  2: [
    [-0.5, -0.5],
    [0.5, 0.5],
  ],
  3: [
    [-0.5, -0.5],
    [0, 0],
    [0.5, 0.5],
  ],
  4: [
    [-0.5, -0.5],
    [0.5, -0.5],
    [-0.5, 0.5],
    [0.5, 0.5],
  ],
  5: [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0, 0],
    [-0.5, 0.5],
    [0.5, 0.5],
  ],
  6: [
    [-0.5, -0.54],
    [0.5, -0.54],
    [-0.5, 0],
    [0.5, 0],
    [-0.5, 0.54],
    [0.5, 0.54],
  ],
};

function makeFace(
  value: 1 | 2 | 3 | 4 | 5 | 6,
  normal: Vec3,
  u: Vec3,
  v: Vec3,
): DiceFaceDef {
  // Outward-facing CCW corners: (-u - v), (+u - v), (+u + v), (-u + v)
  const corner = (su: number, sv: number): Vec3 => ({
    x: normal.x + su * u.x + sv * v.x,
    y: normal.y + su * u.y + sv * v.y,
    z: normal.z + su * u.z + sv * v.z,
  });
  return {
    value,
    normal,
    u,
    v,
    corners: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)],
    pips: PIP_LAYOUTS[value],
  };
}

// Standard die layout where opposite faces sum to 7: 1<->6, 2<->5, 3<->4
export const DICE_FACES: readonly DiceFaceDef[] = [
  makeFace(1, { x: 0, y: 0, z: 1 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }),
  makeFace(6, { x: 0, y: 0, z: -1 }, { x: -1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }),
  makeFace(2, { x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }),
  makeFace(5, { x: 0, y: -1, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }),
  makeFace(3, { x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 1, z: 0 }),
  makeFace(4, { x: -1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 1, z: 0 }),
];

export function quatNormalize(q: Quat): Quat {
  const len = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  return { x: q.x / len, y: q.y / len, z: q.z / len, w: q.w / len };
}

export function quatMultiply(a: Quat, b: Quat): Quat {
  return quatNormalize({
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  });
}

export function quatFromAxisAngle(axis: Vec3, angle: number): Quat {
  const len = Math.hypot(axis.x, axis.y, axis.z) || 1;
  const half = angle / 2;
  const s = Math.sin(half) / len;
  return quatNormalize({
    x: axis.x * s,
    y: axis.y * s,
    z: axis.z * s,
    w: Math.cos(half),
  });
}

export function quatFromEuler(rx: number, ry: number, rz: number): Quat {
  const qx = quatFromAxisAngle({ x: 1, y: 0, z: 0 }, rx);
  const qy = quatFromAxisAngle({ x: 0, y: 1, z: 0 }, ry);
  const qz = quatFromAxisAngle({ x: 0, y: 0, z: 1 }, rz);
  return quatMultiply(qz, quatMultiply(qy, qx));
}

export function quatSlerp(a: Quat, b: Quat, t: number): Quat {
  const u = Math.max(0, Math.min(1, t));
  let bx = b.x,
    by = b.y,
    bz = b.z,
    bw = b.w;
  let dot = a.x * bx + a.y * by + a.z * bz + a.w * bw;
  if (dot < 0) {
    dot = -dot;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  if (dot > 0.9995) {
    return quatNormalize({
      x: a.x + (bx - a.x) * u,
      y: a.y + (by - a.y) * u,
      z: a.z + (bz - a.z) * u,
      w: a.w + (bw - a.w) * u,
    });
  }
  const theta0 = Math.acos(Math.min(1, Math.max(-1, dot)));
  const sin0 = Math.sin(theta0);
  const theta = theta0 * u;
  const s0 = Math.cos(theta) - (dot * Math.sin(theta)) / sin0;
  const s1 = Math.sin(theta) / sin0;
  return quatNormalize({
    x: a.x * s0 + bx * s1,
    y: a.y * s0 + by * s1,
    z: a.z * s0 + bz * s1,
    w: a.w * s0 + bw * s1,
  });
}

export function rotateVec3(v: Vec3, q: Quat): Vec3 {
  const ux = q.y * v.z - q.z * v.y;
  const uy = q.z * v.x - q.x * v.z;
  const uz = q.x * v.y - q.y * v.x;
  const uux = q.y * uz - q.z * uy;
  const uuy = q.z * ux - q.x * uz;
  const uuz = q.x * uy - q.y * ux;
  return {
    x: v.x + 2 * (q.w * ux + uux),
    y: v.y + 2 * (q.w * uy + uuy),
    z: v.z + 2 * (q.w * uz + uuz),
  };
}

/**
 * Returns a unit quaternion orienting `face` toward the viewer (+Z)
 * with a natural subtle tabletop 3D viewing tilt so two side faces remain visible.
 */
export function targetQuatForFace(face: number, yawOffset = 0): Quat {
  const baseByFace: Record<number, Quat> = {
    1: { x: 0, y: 0, z: 0, w: 1 },
    6: quatFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI),
    2: quatFromAxisAngle({ x: 1, y: 0, z: 0 }, Math.PI / 2),
    5: quatFromAxisAngle({ x: 1, y: 0, z: 0 }, -Math.PI / 2),
    3: quatFromAxisAngle({ x: 0, y: 1, z: 0 }, -Math.PI / 2),
    4: quatFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 2),
  };
  const align = baseByFace[face] ?? baseByFace[1];
  const spinZ = quatFromAxisAngle({ x: 0, y: 0, z: 1 }, yawOffset);
  const tabletopTilt = quatFromEuler(0.2, -0.22, 0);
  return quatMultiply(tabletopTilt, quatMultiply(spinZ, align));
}

/**
 * Multi-bounce damped trajectory for normalized time t in [0, 1].
 * Returns normalized height in [0, 1], guaranteed 0 at t=0 and t=1.
 */
export function bounceHeight(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  if (u <= 0 || u >= 1) return 0;
  if (u < 0.48) {
    const k = u / 0.48;
    return 4 * k * (1 - k);
  }
  if (u < 0.78) {
    const k = (u - 0.48) / 0.3;
    return 0.42 * 4 * k * (1 - k);
  }
  if (u < 0.94) {
    const k = (u - 0.78) / 0.16;
    return 0.14 * 4 * k * (1 - k);
  }
  return 0;
}
