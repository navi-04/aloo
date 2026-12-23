// The bouquet: what stands where. Every part is packed as 16 numbers for the GPU.
// Directions are given as two angles in degrees: around the bouquet (0 = front) and up.

const LILIES = [ // around, up, size, tilt towards the viewer
  [2, 44, 1.06], [-34, 6, 1.02], [43, 3, 1.0],
  [-82, 24, 0.9], [84, 22, 0.9], [-42, 74, 0.82], [48, 66, 0.8],
  [128, 12, 0.95], [-130, 14, 0.95], [180, 34, 1.0], [-172, -4, 0.9],
];
const CREAM = [0.98, 0.88, 0.66], BLUSH = [0.93, 0.56, 0.52], PEACH = [0.96, 0.70, 0.56];
const ROSES = [ // the first one opens the show
  [2, 11, 0.94, CREAM], [-31, 37, 0.96, CREAM], [-15, 27, 0.72, BLUSH], [25, 26, 0.92, BLUSH],
  [46, 38, 0.92, PEACH], [22, 0, 0.68, PEACH], [-17, -1, 0.68, BLUSH], [-62, 4, 0.86, BLUSH], [70, -4, 0.84, CREAM],
  [-62, 48, 0.8, PEACH], [18, 70, 0.8, BLUSH], [-14, 72, 0.78, CREAM], [72, 46, 0.8, CREAM],
  [104, 30, 0.9, BLUSH], [106, -6, 0.86, PEACH], [-106, 36, 0.9, CREAM], [-104, -4, 0.86, BLUSH],
  [152, 26, 0.9, CREAM], [154, -8, 0.88, BLUSH], [-154, 34, 0.9, PEACH], [-150, -10, 0.86, CREAM],
  [150, 62, 0.86, PEACH], [-140, 62, 0.86, BLUSH],
];
//            count radius height span
const ROSE = [[3, 0.040, 0.275, 1.55],
              [3, 0.082, 0.280, 1.35],
              [4, 0.126, 0.266, 1.08],
              [5, 0.170, 0.240, 0.92],
              [5, 0.208, 0.190, 0.88]];

export const HEART = [0, -0.15, 0]; // middle of the dome of flowers
const DOME = [0.96, 0.80, 0.82];

function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

function direction(around, up) {
  const a = (around * Math.PI) / 180, u = (up * Math.PI) / 180;
  return [Math.sin(a) * Math.cos(u), Math.sin(u), Math.cos(a) * Math.cos(u)];
}
function place([around, up], depth = 1) {
  const d = direction(around, up);
  return { at: d.map((v, i) => HEART[i] + v * DOME[i] * depth), axis: unit([d[0], d[1] + 0.10, d[2]]) };
}
// The same sideways directions the shaders use.
export function basis(n) {
  const a = unit(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  return [a, cross(n, a)];
}

export const FIRST = place(ROSES[0]).at;

export function bouquet() {
  const rnd = random(1216);
  const tepals = [], roses = [], strands = [], paper = [], wings = [];
  const when = (at, wait) => wait + far(at, FIRST) * 1.15 + rnd() * 0.25;

  ROSES.forEach((r, n) => {
    const { at, axis } = place(r, 0.93);
    const start = n ? when(at, 1.5) : 0.1;
    ROSE.forEach(([count, radius, height, span], ring) => {
      for (let i = 0; i < count; i++) {
        const angle = ring * 1.1 + n + ((i + rnd() * 0.25) / count) * Math.PI * 2;
        roses.push(...at, r[2], ...axis, start, angle, height, span, ring / 4,
                   ...r[3].map((c) => c * (0.95 + rnd() * 0.08)), radius);
      }
    });
  });

  for (const l of LILIES) {
    const { at, axis } = place(l, 1.04);
    const start = when(at, 2.0), size = l[2], turn = rnd() * 6.28;
    const [a, b] = basis(axis);
    for (let i = 0; i < 6; i++) {
      const outer = i % 2;
      tepals.push(...at, size, ...axis, start + outer * 0.1,
                  turn + (i / 6) * Math.PI * 2 + (rnd() - 0.5) * 0.12,
                  0.62 + rnd() * 0.05, outer ? 0.120 : 0.165, outer, rnd(), 0, 0, 0);
    }
    // six stamens with rust-coloured tips, and one pistil
    const local = (angle, out, up) => {
      const side = add(a.map((v) => v * Math.cos(angle)), b, Math.sin(angle));
      return add(add(at, side, out * size), axis, (up - 0.22) * size);
    };
    for (let i = 0; i < 6; i++) {
      const g = turn + ((i + 0.5) / 6) * Math.PI * 2 + (rnd() - 0.5) * 0.3, up = 0.36 + rnd() * 0.06;
      const tip = local(g, 0.20, up + 0.03);
      strand(local(g, 0.01, 0), local(g, 0.03, 0.2), local(g, 0.09, up), tip, 0.0115, start + 1.0, 1, 0);
      const s = add(local(g + 0.24, 0.20, up + 0.035), local(g - 0.24, 0.20, up + 0.035), -1).map((v) => v * 0.5);
      strand(add(tip, s, -1.05), add(tip, s, -0.35), add(tip, s, 0.35), add(tip, s, 1.05), 0.026, start + 1.7, 2, 1);
    }
    strand(local(0, 0, 0), local(turn, 0.01, 0.2), local(turn, 0.03, 0.36), local(turn, 0.07, 0.50), 0.013, start + 1.0, 1, 0);
    const end = local(turn, 0.07, 0.50);
    strand(add(end, axis, -0.022), end, end, add(end, axis, 0.022), 0.024, start + 1.8, 2, 2);
  }

  const heads = LILIES.map((l) => place(l).axis), blooms = ROSES.map((r) => place(r).axis);
  const crowded = (n, list, limit) => list.some((h) => h[0] * n[0] + h[1] * n[1] + h[2] * n[2] > limit);
  for (let i = 0; i < 150; i++) { // leaves fill the gaps between the flowers
    const { at, axis } = place([i * 137.5, -8 + 80 * Math.pow(rnd(), 1.2)], 0.72);
    if (crowded(axis, heads, 0.90) || crowded(axis, blooms, 0.975)) continue;
    tepals.push(...at, 1, ...axis, 1.3 + rnd() * 1.6, rnd() * 6.28, 0.38 + rnd() * 0.16, 0.085, 0, rnd(), 1, 0, 0);
  }
  const [x, y, z] = HEART; // dark greenery inside, so nothing shows through
  strand([x, y - 0.62, z], [x, y - 0.2, z], [x, y + 0.2, z], [x, y + 0.56, z], 0.66, 2.1, 2, 3);

  //          kind  turn  wider  higher
  for (const [kind, turn, wider, higher, start] of [
    [0, 2.1, 1.05, 0.10, 2.3], [0, 0.0, 1.0, 0.0, 2.7], [1, 0.0, 1.0, 0, 3.6], [1, 2.4, 0.86, 0.05, 3.7]]) {
    paper.push(kind, turn, wider, higher, 0, 0, 0, start, 0, 0, 0, 0, 0, 0, 0, 0);
  }

  // white ribbon: a band, a knot, two loops and two tails
  const k = [0.03, -1.27, 0.215], t0 = 4.7;
  paper.push(2, 0, 1, 0, 0, 0, 0, t0 - 0.3, 0, 0, 0, 0, 0, 0, 0, 0);
  strand(k, add(k, [0.10, 0.20, 0.08]), add(k, [0.42, 0.24, 0.05]), add(k, [0.30, -0.02, 0.0]), 0.066, t0, 0, 4);
  strand(add(k, [0.30, -0.02, 0.0]), add(k, [0.22, -0.13, 0.04]), add(k, [0.08, -0.06, 0.05]), k, 0.046, t0 + 0.3, 0, 4);
  strand(k, add(k, [-0.10, 0.20, 0.08]), add(k, [-0.42, 0.22, 0.05]), add(k, [-0.30, -0.03, 0.0]), 0.066, t0, 0, 4);
  strand(add(k, [-0.30, -0.03, 0.0]), add(k, [-0.22, -0.13, 0.04]), add(k, [-0.08, -0.06, 0.05]), k, 0.046, t0 + 0.3, 0, 4);
  strand(k, add(k, [0.12, -0.12, 0.12]), add(k, [0.10, -0.34, 0.22]), add(k, [0.27, -0.62, 0.20]), 0.050, t0 + 0.2, 0, 4);
  strand(k, add(k, [-0.08, -0.12, 0.12]), add(k, [-0.12, -0.28, 0.22]), add(k, [-0.17, -0.50, 0.22]), 0.048, t0 + 0.2, 0, 4);
  strand(add(k, [-0.055, 0, 0.03]), add(k, [-0.02, 0, 0.05]), add(k, [0.02, 0, 0.05]), add(k, [0.055, 0, 0.03]), 0.052, t0, 2, 4);

  for (const side of [-1, 1]) for (const part of [0, 1]) wings.push(0, 0, 0, 0, 0, 0, 0, 0, side, part, 0, 0, 0, 0, 0, 0);
  wings.push(0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 0, 0, 0, 0, 0, 0); // body

  // kind 0 = flat ribbon, 1 = round stem, 2 = bead
  function strand(p0, p1, p2, p3, width, start, kind, paint) {
    strands.push(...p0, width, ...p1, start, ...p2, kind, ...p3, paint);
  }
  return { tepals, roses, strands, paper, wings };
}
