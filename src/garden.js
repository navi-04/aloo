// Where every flower stands, and how every petal of it is shaped.
// Units: 1 = the length of one petal of the big flower.

export const MAIN = { x: 0, z: 4 };
const NEAR = 9.5; // flowers closer than this get the detailed mesh
const TINY = 19;  // flowers beyond this get the simplest one

// Small seeded random generator, so the lake looks the same on each visit.
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Rings of petals, from the ones lying on the ice to the upright heart.
//            count  ring  length width
const LOTUS = [[7, 0.00, 1.00, 0.32],
               [7, 0.19, 0.95, 0.34],
               [6, 0.42, 0.78, 0.32],
               [5, 0.68, 0.58, 0.26],
               [4, 0.92, 0.42, 0.19]];
const SMALL = [[6, 0.03, 1.00, 0.33],
               [5, 0.34, 0.86, 0.34],
               [3, 0.74, 0.56, 0.27]];

export function field() {
  const rnd = random(20261222);
  const flowers = [{ ...MAIN, scale: 1, start: 3.2, seed: 0.37 }];
  for (let i = 0; i < 12000 && flowers.length < 760; i++) {
    const z = 4.6 + 50 * rnd() ** 0.8;
    const x = (rnd() * 2 - 1) * z * 1.25;
    const scale = 0.5 + 0.32 * rnd();
    const gap = Math.hypot(x - MAIN.x, (z - MAIN.z) * 0.8);
    if (gap < 1.75) continue;
    if (Math.abs(x) < 1.5 && z < 7.6) continue; // room to shine
    const crowded = flowers.some(
      (f) => Math.hypot(f.x - x, f.z - z) < (f.scale + scale) * (0.84 + z * 0.012));
    if (crowded) continue;
    // They wake in a wave that rolls outward from the big flower.
    const start = 6 + Math.min(gap * 0.36, 11) + rnd() * 1.6;
    flowers.push({ x, z, scale, start, seed: rnd() });
  }
  return flowers;
}

export function petals(flower) {
  const rnd = random(Math.floor(flower.seed * 1e9));
  const rings = flower.z < NEAR ? LOTUS : SMALL;
  const turn = rnd() * Math.PI * 2;
  const list = [];
  rings.forEach(([count, ring, length, width], k) => {
    for (let i = 0; i < count; i++) {
      const golden = turn + k * 2.39996;
      const angle = golden + ((i + (rnd() - 0.5) * 0.35) / count) * Math.PI * 2;
      const l = length * (0.88 + 0.24 * rnd());
      const w = width * (0.85 + 0.3 * rnd());
      const rise = 0.08 + 1.3 * ring;
      const depth = Math.sin(angle) * l * Math.cos(rise);
      list.push({ angle, ring, l, w, seed: rnd(), tint: rnd(), depth });
    }
  });
  return list.sort((a, b) => b.depth - a.depth);
}

// Pack all visible petals, farthest first, ready for the GPU.
export function pack(flowers, halfWidth) {
  const seen = flowers
    .filter((f) => Math.abs(f.x) < f.z * halfWidth + 1.3)
    .sort((a, b) => b.z - a.z);
  const tiny = [], far = [], near = [], glow = [];
  for (const f of seen) {
    const out = f.z < NEAR ? near : f.z < TINY ? far : tiny;
    for (const p of petals(f)) {
      out.push(f.x, f.z, f.scale, f.start,
               p.angle, p.ring, p.l, p.w, p.seed, p.tint);
    }
    glow.push(f.x, f.z, f.scale, f.start);
  }
  return {
    tiny: new Float32Array(tiny),
    far: new Float32Array(far),
    near: new Float32Array(near),
    glow: new Float32Array(glow),
  };
}
