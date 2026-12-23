// All GLSL. The camera looks straight ahead over the ice with a shifted lens,
// so the horizon is a straight line and reflections are exact mirrors of it.

const HEAD = `#version 300 es
precision highp float;
precision highp int;
uniform float uTime, uT, uAspect, uShift, uCam;
uniform vec2 uRes;
const float H = 1.2;
`;

const NOISE = `
float hash(vec2 p) {
  uvec2 q = uvec2(ivec2(floor(p))) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  n ^= n >> 15; n *= 2246822519u; n ^= n >> 13;
  return float(n) * (1.0 / 4294967295.0);
}
vec2 hash2(vec2 p) { return vec2(hash(p), hash(p + 71.0)); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
const mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * noise(p); p = R * p * 2.03; a *= 0.5; }
  return s;
}
`;

export const QUAD = `#version 300 es
out vec2 vUV;
void main() {
  vUV = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0;
  gl_Position = vec4(vUV * 2.0 - 1.0, 0, 1);
}`;

// ---- Northern lights: a few curtains, each with a crisp hem and tall rays.
export const SKY = HEAD + NOISE + `
in vec2 vUV; out vec4 o;
uniform float uTop;
vec3 curtain(vec2 p, float base, float slope, float tall, float k, float t) {
  float bend = (fbm(vec2(p.x * 1.7 + k * 9.0, t * 0.05 + k)) - 0.5) * 0.42;
  float hem = base + slope * p.x + bend + 0.02 * sin(p.x * 11.0 + t * 0.3 + k * 4.0);
  float y = p.y - hem;
  float lean = p.x + y * 0.10 * sin(k * 5.0) + bend * 0.35;
  float rays = noise(vec2(lean * 26.0 + k * 31.0, t * 0.16));
  rays = 0.6 * rays + 0.4 * noise(vec2(lean * 71.0 - k * 17.0, t * 0.27));
  rays = pow(rays, 1.8) * 1.9;
  float patchy = smoothstep(0.24, 0.72, noise(vec2(p.x * 2.1 - t * 0.04, k * 7.0 + t * 0.03)));
  float body = smoothstep(-0.026, 0.045, y) * exp(-max(y, 0.0) / (tall * (0.45 + 0.8 * rays)));
  float up = clamp(y / (tall * 1.7), 0.0, 1.0);
  vec3 c = mix(vec3(0.10, 0.92, 0.52), vec3(0.05, 0.50, 0.62), smoothstep(0.0, 0.45, up));
  c = mix(c, vec3(0.36, 0.20, 0.66), smoothstep(0.35, 1.0, up));
  return c * body * patchy * (0.18 + rays);
}
void main() {
  vec2 p = vec2((vUV.x * 2.0 - 1.0) * uT * uAspect, vUV.y * uTop);
  float t = uTime;
  vec3 c = mix(vec3(0.018, 0.050, 0.085), vec3(0.012, 0.016, 0.050), smoothstep(0.0, 0.5, p.y));
  c += vec3(0.030, 0.012, 0.045) * fbm(p * 3.0 + 4.0);
  float wake = 0.30 + 0.70 * smoothstep(1.0, 13.0, t);
  vec3 a = curtain(p, 0.21, 0.20, 0.15, 1.0, t) * 0.62
         + curtain(p, 0.17, -0.10, 0.12, 5.2, t) * 0.34
         + curtain(p, 0.33, 0.12, 0.20, 2.3, t) * 0.48
         + curtain(p, 0.50, -0.14, 0.24, 3.7, t) * 0.36;
  o = vec4(c + a * wake * 0.62, 1);
}`;

// ---- Mountains, pines and the cabin. Drawn once per window size.
export const LAND = HEAD + NOISE + `
in vec2 vUV; out vec4 o;
uniform float uLandTop;
float height(vec2 p, int octaves) {
  vec2 q = p * vec2(0.30, 0.26) + vec2(3.7, 1.9);
  float s = 0.0, a = 0.56, w = 1.0;
  for (int i = 0; i < octaves; i++) {
    float n = 1.0 - abs(noise(q) * 2.0 - 1.0);
    n *= n * w; s += a * n; w = clamp(n * 1.7, 0.0, 1.0);
    q = R * q * 2.07 + 1.3; a *= 0.47;
  }
  float x = p.x / p.y;
  float valley = 0.62 + 0.50 * smoothstep(0.02, 0.42, abs(x + 0.02));
  return s * 2.9 * valley * smoothstep(9.0, 15.0, p.y) - 0.10;
}
float pines(vec2 p, float cell, float tall, float seed, float px) {
  float id = floor(p.x / cell), best = 0.0;
  for (float k = -1.0; k <= 1.0; k++) {
    float r = hash(vec2(id + k, seed));
    float grove = smoothstep(0.25, 0.7, noise(vec2((id + k) * cell * 9.0, seed)));
    float h = tall * (0.40 + 0.75 * r) * (0.45 + 0.75 * grove);
    float cx = (id + k + 0.5 + (hash(vec2(id + k, seed + 9.0)) - 0.5) * 0.7) * cell;
    float y = p.y / h;
    float skirt = 1.0 - 0.55 * fract(y * 6.0 + r);
    float w = h * 0.25 * (1.0 - y) * skirt + h * 0.012;
    best = max(best, smoothstep(px, -px, abs(p.x - cx) - w) * step(y, 1.0));
  }
  return best;
}
void main() {
  vec2 p = vec2((vUV.x * 2.0 - 1.0) * uT * uAspect, vUV.y * uLandTop);
  float px = 1.2 * uT / uRes.y;
  vec4 c = vec4(0);
  float z = 9.0, last = 9.0; bool hit = false;
  for (int i = 0; i < 110; i++) {
    last = z; z += 0.13;
    if (p.y * z < height(vec2(p.x * z, z), 6)) { hit = true; break; }
  }
  if (hit) {
    for (int i = 0; i < 6; i++) {
      float m = 0.5 * (last + z);
      if (p.y * m < height(vec2(p.x * m, m), 6)) z = m; else last = m;
    }
    vec2 g = vec2(p.x * z, z); float e = 0.018;
    float h0 = height(g, 9);
    vec3 n = normalize(vec3(h0 - height(g + vec2(e, 0), 9), e, h0 - height(g + vec2(0, e), 9)));
    float lit = max(dot(n, normalize(vec3(-0.62, 0.55, -0.42))), 0.0);
    float snow = smoothstep(0.34, 0.62, n.y + 0.22 * (noise(g * 9.0) - 0.5));
    vec3 k = mix(vec3(0.020, 0.032, 0.055), vec3(0.17, 0.29, 0.42), snow) * (0.20 + 1.15 * lit);
    k += vec3(0.0, 0.045, 0.040) * n.y * snow;
    float haze = 0.22 + 0.50 * smoothstep(12.0, 23.0, z) + 0.45 * exp(-p.y * 38.0);
    c = vec4(mix(k, vec3(0.030, 0.066, 0.098), clamp(haze, 0.0, 0.92)), 1);
  }
  float a = pines(p, 0.0085, 0.036, 3.0, px);
  c = mix(c, vec4(0.016, 0.036, 0.054, 1), a * 0.92);
  a = pines(p + 0.5, 0.016, 0.052, 8.0, px) * smoothstep(0.045, 0.085, abs(p.x - 0.035));
  c = mix(c, vec4(0.007, 0.018, 0.030, 1), a);
  // cabin
  vec2 q = p - vec2(0.035, 0.0);
  float wall = smoothstep(px, -px, max(abs(q.x) - 0.022, q.y - 0.016));
  c = mix(c, vec4(0.050, 0.024, 0.018, 1), wall);
  float roof = max(q.y - 0.034 + abs(q.x) * 0.72, 0.012 - q.y + abs(q.x) * 0.0);
  float chimney = max(abs(q.x + 0.012) - 0.0028, abs(q.y - 0.029) - 0.007);
  c = mix(c, vec4(0.045, 0.040, 0.050, 1), smoothstep(px, -px, chimney));
  c = mix(c, vec4(0.085, 0.120, 0.170, 1), smoothstep(px, -px, roof));
  float eave = max(roof, -(roof + 0.0035));
  c = mix(c, vec4(0.24, 0.33, 0.43, 1), smoothstep(px, -px, eave) * step(0.0125, q.y) * 0.8);
  // snowy bank
  a = smoothstep(px * 2.0, -px, p.y - 0.0022 - 0.003 * noise(vec2(p.x * 30.0, 2.0)));
  c = mix(c, vec4(0.055, 0.110, 0.155, 1), a);
  o = c;
}`;

// ---- The ice itself. It never changes, so it is drawn once per window size
// into two pictures laid out like the screen: sideways angle by depth.
export const ICE = HEAD + NOISE + `
in vec2 vUV; out vec4 o;
uniform float uWide, uDeep, uPart;
// Distance to the nearest edge between Voronoi cells: the ice plates.
float plates(vec2 p) {
  vec2 i = floor(p), f = fract(p), near = vec2(0), cell = vec2(0);
  float best = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), r = g + 0.1 + 0.8 * hash2(i + g) - f;
    float d = dot(r, r);
    if (d < best) { best = d; near = r; cell = g; }
  }
  best = 9.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 g = cell + vec2(x, y), r = g + 0.1 + 0.8 * hash2(i + g) - f;
    vec2 e = r - near;
    if (dot(e, e) > 1e-5) best = min(best, dot(0.5 * (near + r), normalize(e)));
  }
  return best;
}
void main() {
  float down = max(vUV.y * uDeep, 0.0005), z = H / down;
  vec2 w = vec2((vUV.x * 2.0 - 1.0) * uWide * z, z);
  if (uPart > 0.5) {
    float frost = smoothstep(0.50, 0.80, fbm(w * vec2(0.7, 1.4) + 3.0));
    o = vec4(fbm(w * vec2(2.6, 1.5)), fbm(w * vec2(2.2, 1.7) + 19.0),
             frost * (0.35 + 0.65 * noise(w * 24.0)), 1);
    return;
  }
  vec2 q = w + (vec2(fbm(w * 2.3), fbm(w * 2.3 + 31.0)) - 0.47) * 0.42
         + (vec2(noise(w * 9.0), noise(w * 9.0 + 5.0)) - 0.5) * 0.018;
  float d1 = plates(q * 0.85) / 0.85, d2 = plates(q * 2.1 + 7.0) / 2.1;
  float soft = z * z / H * 1.3 * uT / uRes.y;
  float w1 = 0.0024, k1 = smoothstep(w1 + soft * 1.6, 0.0, d1) * w1 / (w1 + soft * 0.35);
  float k2 = smoothstep(0.002 + soft * 1.6, 0.0, d2) * 0.002 / (0.002 + soft * 0.35);
  float some = smoothstep(0.42, 0.62, noise(w * 1.3 + 8.0));
  float lines = k1 * (0.35 + 0.65 * noise(w * 1.7 + 4.0)) + k2 * some * 0.5;
  float halo = exp(-d1 * 16.0) * 0.050 + exp(-d2 * 26.0) * some * 0.026;
  o = vec4(sqrt(lines / 1.5), halo / 0.08, noise(w * 2.0), noise(w * 3.0));
}`;

// ---- Sky and frozen lake, put together.
export const SCENE = HEAD + NOISE + `
in vec2 vUV; out vec4 o;
uniform sampler2D uSky, uLand, uCrack, uSkin;
uniform float uTop, uLandTop, uWide, uDeep;
uniform vec3 uTap;
const vec2 MAIN = vec2(0.0, 4.0);

float stars(vec2 p) {
  float s = 0.0;
  for (float k = 0.0; k < 2.0; k++) {
    float size = k == 0.0 ? 0.017 : 0.041;
    vec2 g = p / size + k * 40.0, id = floor(g);
    vec2 r = hash2(id + k * 13.0);
    if (r.x > (k == 0.0 ? 0.34 : 0.50)) continue;
    vec2 at = 0.2 + 0.6 * hash2(id + 5.0);
    float px = 2.0 * uT / uRes.y / size;
    float d = length(fract(g) - at);
    float rad = max(px * (k == 0.0 ? 0.75 : 1.15), 0.03);
    float tw = 0.65 + 0.35 * sin(uTime * (0.6 + 2.0 * r.y) + r.y * 40.0);
    s += exp(-d * d / (rad * rad)) * tw * (0.12 + 0.88 * r.y * r.y * r.y) * (0.6 + k * 0.5);
  }
  return s;
}
vec3 above(vec2 p, float starry) {
  vec2 uv = vec2(p.x / (uT * uAspect) * 0.5 + 0.5, 0.0);
  vec3 c = texture(uSky, vec2(uv.x, p.y / uTop)).rgb;
  c += vec3(0.75, 0.88, 1.0) * stars(p) * starry * smoothstep(0.02, 0.2, p.y);
  vec4 l = texture(uLand, vec2(uv.x, p.y / uLandTop));
  c = mix(c, l.rgb / max(l.a, 0.001), l.a * step(p.y, uLandTop * 0.995));
  vec2 q = p - vec2(0.040, 0.0085);
  float flick = 0.92 + 0.08 * noise(vec2(uTime * 3.0, 1.0));
  float px = 1.5 * uT / uRes.y;
  float win = smoothstep(px, -px, max(abs(q.x) - 0.0058, abs(q.y) - 0.0042));
  win *= 1.0 - 0.6 * smoothstep(px, 0.0, min(abs(q.x), abs(q.y)) - 0.0002);
  c += vec3(1.9, 0.95, 0.30) * win * flick;
  c += vec3(0.85, 0.32, 0.08) * flick * (0.34 * exp(-length(q) * 48.0) + 0.09 * exp(-length(q) * 14.0));
  return c;
}
void main() {
  vec2 ndc = vUV * 2.0 - 1.0;
  float sx = ndc.x * uT * uAspect, sy = (ndc.y - uShift) * uT;
  if (sy >= 0.0) { o = vec4(above(vec2(sx, sy), 1.0), 1); return; }

  float down = -sy, z = H / down;
  vec2 w = vec2(uCam + sx * z, z);
  float far = exp(-max(z - 3.0, 0.0) * 0.13);
  vec2 at = vec2((sx + uCam / z) / uWide * 0.5 + 0.5, down / uDeep);
  vec4 crack = texture(uCrack, at), skin = texture(uSkin, at);
  float bump = skin.x;
  vec2 wob = (skin.xy - 0.47) * vec2(0.05, 0.11) * min(1.0, down * 3.0);
  vec3 mirror = above(vec2(sx + wob.x, max(down * 1.02 + wob.y, 0.001)), 0.25);
  float graze = pow(1.0 - down / sqrt(1.0 + down * down), 3.0);
  vec3 c = vec3(0.004, 0.009, 0.022) + vec3(0.006, 0.018, 0.032) * bump;
  c += mirror * mix(0.10, 0.62, graze);
  c += vec3(0.030, 0.062, 0.088) * skin.z * far; // frost

  // cracks: they run outward from the flower, brightest at the moving tip
  vec2 m = w - MAIN; float r = length(m);
  float run = r + (crack.z - 0.5) * 1.1;
  float tip = (uTime - 0.8) * 1.25;
  float open = smoothstep(tip, tip - 0.8, run);
  float spark = exp(-abs(run - tip + 0.35) * 3.0) * smoothstep(14.0, 6.0, tip);
  float age = uTime - uTap.z, ring = 0.0;
  if (age > 0.0 && age < 5.0) {
    float tr = length(w - uTap.xy) + (crack.w - 0.5) * 0.4;
    ring = exp(-abs(tr - age * 1.1) * 5.0) * exp(-age * 0.9);
  }
  float lines = crack.x * crack.x * 1.5, halo = crack.y * 0.08;
  float power = open * (0.55 + 0.75 * exp(-r * 0.55) + 2.6 * spark) + ring * 3.0;
  c += vec3(0.20, 0.62, 0.86) * (lines + halo) * power * far;

  // light of the big flower lying on the ice
  float lit = smoothstep(4.0, 10.0, uTime);
  c += (vec3(0.30, 0.13, 0.13) * exp(-r * 3.4) * 0.7 + vec3(0.018, 0.070, 0.105) * exp(-r * 1.0)) * lit;
  c = mix(c, vec3(0.024, 0.056, 0.084), 0.55 * smoothstep(14.0, 60.0, z));
  o = vec4(c, 1);
}`;

// ---- One petal, bent and opened on the GPU.
export const PETAL_VS = HEAD + `
layout(location = 0) in vec2 aUV;
layout(location = 1) in vec4 iFlower;   // x, z, scale, start
layout(location = 2) in vec4 iPetal;    // angle, ring, length, width
layout(location = 3) in vec2 iSeed;
uniform float uMirror;
out vec3 vN, vV; out vec2 vUV, vSeed; out float vAxis, vRing, vOpen, vFog, vUp;
void main() {
  float u = aUV.x, v = aUV.y, ring = iPetal.y;
  float age = uTime - iFlower.w - iSeed.x * 0.5 - ring * 0.9;
  float grow = smoothstep(0.0, 2.6, age);
  float open = smoothstep(0.5, 6.0, age); open = 1.0 - pow(1.0 - open, 1.6);
  float breathe = sin(uTime * 0.55 + iSeed.x * 6.3 + iFlower.x * 2.0) * 0.022;

  // the petal's spine is an arc: its slope turns from a0 to a0 + k
  float a0 = mix(1.38, 0.08 + 1.3 * ring + (iSeed.x - 0.5) * 0.20, open) + breathe;
  float k = mix(0.42, 0.42 - 0.30 * ring + (iSeed.y - 0.5) * 0.45, open);
  k = abs(k) < 0.02 ? 0.02 : k;
  float L = iPetal.z * mix(0.10, 1.0, grow), a = a0 + k * v;
  float along = L * (sin(a) - sin(a0)) / k + 0.035;
  float up = L * (cos(a0) - cos(a)) / k + 0.015 + 0.05 * ring;
  vec2 n = vec2(-sin(a), cos(a));

  float shape = 1.42 * pow(v, 0.62) * pow(max(1.0 - pow(v, 2.3), 0.0), 0.88);
  float wide = iPetal.w * shape * mix(0.25, 1.0, grow) * mix(0.62, 1.0, open);
  float cup = mix(0.95, 0.42, open);
  float wave = 0.055 * sin(v * 9.0 + iSeed.x * 20.0) * u * v;
  float lift = cup * u * u * wide + wave * iPetal.w;
  along += n.x * lift; up += n.y * lift;

  vec2 out2 = vec2(cos(iPetal.x), sin(iPetal.x)), side = vec2(-out2.y, out2.x);
  vec2 flat2 = out2 * along + side * u * wide;
  vec3 N = vec3(out2 * n.x - side * 2.0 * cup * u, n.y).xzy;
  float s = iFlower.z;
  vec3 p = vec3(iFlower.x + flat2.x * s, up * s, iFlower.y + flat2.y * s);
  vN = N; vV = vec3(uCam, H * uMirror, 0.0) - p;
  vUV = aUV; vSeed = iSeed; vRing = ring; vOpen = open * grow;
  vAxis = length(vec3(flat2, up * 0.75)); vUp = up;
  vFog = 1.0 - exp(-max(iFlower.y - 4.0, 0.0) * 0.052);
  p.y *= uMirror;
  if (uMirror < 0.0) p.x += 0.006 * sin(p.y * 34.0 + uTime * 0.4 + iFlower.x * 9.0) * s;
  float show = step(0.0, age);
  gl_Position = vec4((p.x - uCam) / (uT * uAspect), uShift * p.z + (p.y - H) / uT, 0.0, p.z) * show;
  if (show < 0.5) gl_Position = vec4(2, 2, 2, 1);
}`;

export const PETAL_FS = HEAD + NOISE + `
in vec3 vN, vV; in vec2 vUV, vSeed; in float vAxis, vRing, vOpen, vFog, vUp;
uniform float uMirror;
out vec4 o;
void main() {
  float u = vUV.x, v = vUV.y, au = abs(u);
  vec3 V = normalize(vV), N = normalize(vN);
  // cut-crystal facets: each little cell leans its own way
  vec2 cell = floor(vec2(u * 1.6 + v * 2.2, v * 4.2 - u * 1.3) + vSeed * 50.0);
  N = normalize(N + (vec3(hash(cell), hash(cell + 3.0), hash(cell + 7.0)) - 0.5) * 0.75);
  float nv = abs(dot(N, V)), fres = pow(1.0 - nv, 2.4);

  float fw = max(fwidth(u), 1e-4);
  float edge = smoothstep(1.0 - 0.055 - 1.5 * fw, 1.0 - 0.01, au);
  float soft = 1.0 - smoothstep(1.0 - fw * 1.8, 1.0, au);
  float vein = abs(fract(u * 4.5 + 0.12 * sin(v * 14.0 + vSeed.x * 30.0)) - 0.5) * 2.0;
  float vw = fwidth(u) * 9.0;
  vein = smoothstep(0.90 - vw, 1.0, vein) * smoothstep(1.0, 0.3, v) * smoothstep(0.9, 0.0, vw);
  float mid = smoothstep(0.035 + fw, 0.0, au) * (1.0 - v);

  vec3 ice = mix(vec3(0.10, 0.30, 0.52), vec3(0.50, 0.82, 1.0), 0.30 * v + 0.75 * fres);
  vec3 rainbow = 0.5 + 0.5 * cos(6.283 * (nv * 0.9 + vSeed.y + vec3(0.0, 0.30, 0.62)));
  ice = mix(ice, ice * 0.6 + rainbow * vec3(0.55, 0.42, 0.62), 0.16 + 0.20 * smoothstep(0.7, 1.0, vSeed.y));
  ice = mix(ice, vec3(0.80, 0.80, 0.98), 0.45 * smoothstep(0.55, 1.0, vRing));

  vec3 L = normalize(vec3(-0.35, 0.75, 0.45));
  float spec = pow(max(dot(reflect(-V, N), L), 0.0), 26.0);
  float light = 0.42 + 0.58 * abs(dot(N, L));
  float heart = exp(-vAxis * 5.2) * vOpen;
  vec3 warm = vec3(1.0, 0.50, 0.42) * heart;

  float a = 0.34 + 0.38 * fres + 0.14 * light;
  vec3 c = ice * (0.25 + 0.75 * light * light) * a * 0.74;
  c += vec3(0.62, 0.90, 1.0) * (edge * 0.38 + vein * 0.07 + mid * 0.07) * (0.45 + 0.55 * light);
  c += vec3(0.80, 0.94, 1.0) * spec * 0.60 + warm * 0.60;
  a = clamp(a + edge * 0.25 + heart * 0.35, 0.0, 0.92);

  float hero = 1.0 - smoothstep(0.0, 0.10, vFog);
  c *= 1.0 + 0.38 * hero; a = min(a * (1.0 + 0.22 * hero), 0.95);
  c = mix(c, vec3(0.045, 0.100, 0.145) * a, vFog * 0.78);
  float dim = uMirror < 0.0 ? 0.50 * exp(-vUp * 0.55) : 1.0;
  o = vec4(c, a) * soft * dim;
}`;

// ---- Soft light in the heart of every flower.
export const GLOW_VS = HEAD + `
layout(location = 1) in vec4 iFlower;
uniform float uMirror;
out vec2 vP; out float vI;
void main() {
  vP = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float b = smoothstep(1.2, 6.5, uTime - iFlower.w);
  float s = iFlower.z, z = iFlower.y;
  vec3 p = vec3(iFlower.x + vP.x * 1.15 * s, (0.20 + vP.y * 0.95) * s, z);
  p.y = p.y * uMirror;
  vI = b * (0.90 + 0.10 * sin(uTime * 0.8 + iFlower.x * 7.0)) * exp(-(z - 4.0) * 0.030) * (uMirror < 0.0 ? 0.55 : 1.0);
  gl_Position = vec4((p.x - uCam) / (uT * uAspect), uShift * z + (p.y - H) / uT, 0.0, z);
}`;
export const GLOW_FS = HEAD + `
in vec2 vP; in float vI; out vec4 o;
void main() {
  float r = length(vP), f = smoothstep(1.0, 0.2, r);
  vec3 c = vec3(1.0, 0.46, 0.38) * exp(-r * r * 30.0) * 0.26
         + vec3(0.72, 0.36, 0.52) * exp(-r * 5.0) * 0.14
         + vec3(0.10, 0.34, 0.52) * exp(-r * 2.6) * 0.09;
  o = vec4(c * f * vI, 0);
}`;

// ---- Snow. Far flakes are soft dots, near ones show six arms.
export const SNOW_VS = HEAD + `
layout(location = 0) in vec4 aSeed;
out float vA, vTurn, vNear;
void main() {
  float z = 1.5 + 11.0 * aSeed.z, speed = 0.16 + 0.20 * aSeed.w;
  float tall = 1.3 + z * uT * 1.1;
  float y = tall * fract(aSeed.y - uTime * speed / tall);
  float x = (aSeed.x * 2.0 - 1.0) * z * uT * uAspect * 1.15;
  x += 0.14 * sin(uTime * 0.5 + aSeed.w * 40.0) + 0.05 * sin(uTime * 1.3 + aSeed.x * 60.0);
  float size = (0.007 + 0.017 * pow(aSeed.w, 5.0)) / (z * uT) * uRes.y;
  vNear = smoothstep(9.0, 16.0, size); vTurn = uTime * (aSeed.x - 0.5) * 1.6 + aSeed.w * 9.0;
  vA = mix(0.55, 0.42, vNear) * smoothstep(0.0, 0.12, y) * smoothstep(12.0, 5.0, z) * min(size, 1.0);
  gl_PointSize = clamp(size, 1.5, 46.0);
  gl_Position = vec4((x - uCam * 0.0) / (uT * uAspect), uShift * z + (y - H) / uT, 0.0, z);
}`;
export const SNOW_FS = HEAD + `
in float vA, vTurn, vNear; out vec4 o;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0; float r = length(p);
  float dot_ = exp(-r * r * 4.5);
  float a = atan(p.y, p.x) + vTurn, k = 1.0471976;
  a = abs(mod(a, k) - 0.5 * k); a = 0.5 * k - a;
  vec2 q = r * vec2(cos(a), sin(a));
  float arm = smoothstep(0.075, 0.02, q.y) * step(q.x, 0.92);
  for (float i = 0.35; i < 0.8; i += 0.22) {
    vec2 b = q - vec2(i, 0.0); float t = clamp(dot(b, vec2(0.6, 0.8)), 0.0, 0.26);
    arm = max(arm, smoothstep(0.07, 0.02, length(b - t * vec2(0.6, 0.8))));
  }
  float f = mix(dot_, arm + 0.12 * dot_, vNear) * vA * smoothstep(1.0, 0.85, r);
  o = vec4(vec3(0.72, 0.88, 1.0) * f, f * 0.4);
}`;

// ---- Lens glow and final grade.
export const BLUR = HEAD + `
in vec2 vUV; out vec4 o;
uniform sampler2D uTex; uniform vec2 uStep; uniform float uCut;
void main() {
  vec3 s = vec3(0); float t = 0.0;
  for (float i = -5.0; i <= 5.0; i++) {
    float w = exp(-i * i / 11.0);
    vec3 c = texture(uTex, vUV + uStep * i).rgb;
    s += min(max(c - uCut, 0.0), 2.0) * w; t += w;
  }
  o = vec4(s / t, 1);
}`;
export const FINAL = HEAD + NOISE + `
in vec2 vUV; out vec4 o;
uniform sampler2D uTex, uGlowA, uGlowB;
void main() {
  vec3 c = texture(uTex, vUV).rgb;
  c += texture(uGlowA, vUV).rgb * 0.50 + texture(uGlowB, vUV).rgb * 0.60;
  c *= 1.34;
  c = c * (1.0 + c * 0.16) / (1.0 + c * 0.62);
  vec2 q = vUV - vec2(0.5, 0.55);
  c *= 1.0 - 0.75 * dot(q, q);
  c *= mix(0.72, 1.0, smoothstep(0.0, 0.25, vUV.y));
  c = pow(max(c, 0.0), vec3(0.80, 0.79, 0.77));
  c *= smoothstep(0.0, 1.6, uTime);
  c += (hash(gl_FragCoord.xy + fract(uTime) * 313.0) - 0.5) * 0.014;
  o = vec4(c, 1);
}`;
