// The rose: solid petals that carry the words, and everything else made of dust.

const HEAD = `#version 300 es
precision highp float; precision highp int;
uniform float uTime;
const float PI = 3.14159265;
float ease(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
float hash(vec2 p) {
  uvec2 q = uvec2(ivec2(floor(p))) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u; n ^= n >> 15; n *= 2246822519u; n ^= n >> 13;
  return float(n) / 4294967295.0;
}
`;

// One petal. s = (angle, place from heart 0 to rim 1, seed, opening time).
// across and along run -1..1 and 0..1. The last two results serve the lettering.
const PETAL = `
vec3 petal(vec2 q, vec4 s, out float reach, out float arc) {
  float u = q.x, v = q.y, p = s.y;
  float open = ease((uTime - s.w) / 3.6);
  float breathe = 0.022 * sin(uTime * 0.7 + s.z * 6.3) * p * open;
  float a0 = mix(mix(0.18, 0.60, p), mix(0.30, 1.12, p), open);
  float a1 = mix(mix(-0.26, -0.40, p), mix(-0.44, 1.95, pow(p, 1.45)) + (s.z - 0.5) * 0.30 * p, open) + breathe;
  float L = mix(mix(0.56, 0.84, p), mix(0.98, 1.08, p), open) * (0.96 + 0.08 * fract(s.z * 7.0));
  float wide = mix(mix(1.55, 1.10, p), mix(1.45, 0.76, pow(p, 0.8)), open);
  float len = v * (1.0 - 0.15 * pow(abs(u), 3.0));
  float k = a1 - a0; k = abs(k) < 0.02 ? 0.02 : k;
  float a = a0 + k * len;
  float rho = mix(0.022 + 0.05 * p, 0.022 + 0.10 * p, open) + L * (cos(a0) - cos(a)) / k;
  float h = L * (sin(a) - sin(a0)) / k;
  float lip = smoothstep(0.74, 1.0, len);
  rho += 0.075 * lip * lip * open * (0.35 + p);
  h -= 0.060 * lip * lip * open * (0.2 + p);
  h += (0.10 * u * u * v + 0.020 * sin(u * 5.0 + s.z * 21.0) * lip) * p * open;
  rho *= 1.0 + 0.055 * u;
  float past = max(v - 0.66, 0.0) / 0.34;
  float turn = u * wide * (0.62 + 0.38 * smoothstep(0.0, 0.4, v)) * sqrt(1.0 - 0.42 * past * past);
  float ang = s.x + turn;
  reach = len * L; arc = turn * rho;
  return vec3(sin(ang) * rho, h, cos(ang) * rho);
}
vec3 petal(vec2 q, vec4 s) { float a, b; return petal(q, s, a, b); }
`;

export const PETAL_VS = HEAD + PETAL + `
layout(location = 0) in vec2 aQ;
layout(location = 1) in vec4 iPetal;
uniform mat4 uHead, uSpin, uView, uLight;
out vec3 vW, vN; out vec2 vQ, vText;
flat out vec4 vS; flat out float vFront;
void main() {
  float reach, arc;
  vec3 c = petal(aQ, iPetal, reach, arc);
  vec4 world = uSpin * uHead * vec4(c, 1);
  vW = world.xyz; vQ = aQ; vS = iPetal; vText = vec2(arc, reach);
  // petals that fall towards the viewer are lettered the other way up
  vFront = step(0.25, cos(iPetal.x)) * step(0.45, iPetal.y);
#ifdef SHADOW
  gl_Position = uLight * world;
#else
  vec2 q = vec2(aQ.x, clamp(aQ.y, 0.03, 0.985)); const float e = 0.01;
  vec3 b = petal(q, iPetal);
  vec3 n = cross(petal(q + vec2(e, 0), iPetal) - b, petal(q + vec2(0, e), iPetal) - b);
  float l = length(n);
  vN = mat3(uSpin) * mat3(uHead) * (l > 1e-12 ? n / l : vec3(0, 1, 0));
  gl_Position = uView * world;
#endif
}`;
export const SHADOW_VS = PETAL_VS.replace('precision', '#define SHADOW\nprecision');
export const SHADOW_FS = '#version 300 es\nprecision mediump float;\nvoid main() {}';

const LETTERING = `
in vec3 vW, vN; in vec2 vQ, vText; flat in vec4 vS; flat in float vFront;
uniform vec3 uEye;
const float SHEET = 1.72; // width of the sheet of words on the petals
vec2 lettering(float outside) {
  // read from either face, never mirrored
  float up = vFront > 0.5 && outside < 0.0 ? -1.0 : 1.0;
  vec2 t = vec2(vText.x * up * outside, vText.y * up) / SHEET;
  t.y += floor(vS.z * 32.0) / 32.0; t.x += fract(vS.z * 13.7);
  return vec2(t.x, 1.0 - t.y);
}
`;
export const PETAL_FS = HEAD.replace('precision highp int;', 'precision highp int; precision highp sampler2DShadow;') + LETTERING + `
uniform sampler2D uWords; uniform sampler2DShadow uShadow; uniform mat4 uLight;
uniform float uZoom; uniform vec4 uPick; // left, top, width of the touched phrase, and its strength
out vec4 o;
void main() {
  float shown = ease((uTime - 4.3 - 0.8 * (1.0 - vQ.y)) / 1.3);
  if (shown < 1.0 && hash(gl_FragCoord.xy) >= shown) discard;
  vec3 V = normalize(uEye - vW), N = normalize(vN);
  float outside = dot(N, V) > 0.0 ? 1.0 : -1.0; N *= outside;
  float u = abs(vQ.x), v = vQ.y, p = vS.y;

  vec3 L = normalize(vec3(-0.42, 0.80, 0.62));
  vec4 s = uLight * vec4(vW + N * 0.016, 1); s.xyz = s.xyz * 0.5 + 0.5; s.z -= 0.002;
  float lit = 0.0;
  for (int i = 0; i < 4; i++) lit += 0.25 * texture(uShadow, s.xyz + vec3(float(i & 1) - 0.5, float(i >> 1) - 0.5, 0) * 0.0050);
  float wrap = clamp((dot(N, L) + 0.35) / 1.35, 0.0, 1.0);
  float light = 0.24 + 0.74 * wrap * mix(0.22, 1.0, lit) + 0.12 * max(dot(N, vec3(0, 0, 1)), 0.0);

  vec3 c = mix(vec3(0.10, 0.0, 0.03), vec3(0.42, 0.015, 0.09), smoothstep(0.15, 0.62, v));
  c = mix(c, vec3(0.82, 0.09, 0.21), smoothstep(0.48, 0.92, v));
  c = mix(c, vec3(1.0, 0.50, 0.58), 0.85 * smoothstep(0.80, 1.0, v));
  c = mix(c, vec3(1.0, 0.42, 0.52), 0.85 * smoothstep(0.75, 0.05, p) * smoothstep(0.35, 0.95, v));
  float heart = smoothstep(0.80, 0.10, p);
  c *= mix(light, 0.62 + 0.62 * wrap, heart * 0.85);
  float back = pow(1.0 - abs(dot(N, V)), 3.0);
  c += vec3(0.55, 0.05, 0.13) * back * 0.28 * v;                    // light through the thin edge
  float rim = max(smoothstep(0.955, 1.0, v), smoothstep(0.965, 1.0, u) * smoothstep(0.2, 0.5, v));
  c = mix(c, vec3(1.0, 0.60, 0.68) * (0.50 + 0.50 * light), rim * 0.70);
  vec3 R = reflect(-V, N);
  c += vec3(1.0, 0.60, 0.65) * pow(max(dot(R, L), 0.0), 22.0) * 0.16 * lit;

  // the words
  vec2 t = lettering(outside);
  float ink = texture(uWords, t).r;
  float ready = ease((uTime - vS.w - 1.2) / 2.4) * smoothstep(0.10, 0.24, v) * smoothstep(1.0, 0.955, v) * smoothstep(1.0, 0.95, u);
  float close = smoothstep(1.2, 3.5, uZoom);
  vec3 word = mix(c * 1.45 + vec3(0.30, 0.08, 0.13), vec3(1.0, 0.84, 0.87), 0.20 + 0.40 * close);
  c = mix(c, word, ink * ready * (0.62 + 0.30 * close));
  vec2 f = fract(t);
  float on = step(uPick.x, f.x) * step(f.x, uPick.x + uPick.z) * step(uPick.y, f.y) * step(f.y, uPick.y + 1.0 / 32.0) * uPick.w * ready;
  c = mix(c, vec3(0.30, 0.0, 0.06), on * 0.45);
  c = mix(c, vec3(1.0, 0.93, 0.72), on * ink);

  // a few grains of dust still glitter on the petals
  vec2 g = vQ * vec2(120.0, 130.0) + vS.z * 90.0;
  float grain = step(0.985, hash(g)) * pow(0.5 + 0.5 * sin(uTime * 1.6 + hash(g + 7.0) * 40.0), 6.0);
  c += vec3(1.0, 0.72, 0.76) * grain * 0.40 * smoothstep(0.35, 0.0, length(fract(g) - 0.5));
  o = vec4(c, 1);
}`;

// Which phrase is under the finger? The answer is a place on the sheet of words.
export const PICK_FS = HEAD + LETTERING + `
out vec4 o;
void main() {
  vec2 f = fract(lettering(dot(normalize(vN), uEye - vW) > 0.0 ? 1.0 : -1.0)) * 255.0;
  o = vec4(floor(f.x) / 255.0, fract(f.x), floor(f.y) / 255.0, fract(f.y));
}`;

// ---- dust. Every grain is a point with four random numbers.
const POINTS = `
uniform mat4 uSpin, uView; uniform float uScale; // screen pixels per unit
out vec4 vC;
void put(vec3 p, float size) {
  gl_Position = uView * uSpin * vec4(p, 1);
  float px = size * uScale / gl_Position.w;
  vC *= min(px, 1.0); // smaller than a pixel: dimmer instead
  gl_PointSize = clamp(px, 1.0, 40.0);
}
`;
export const DUST_FS = `#version 300 es
precision mediump float;
in vec4 vC; out vec4 o;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0; float f = smoothstep(1.0, 0.25, length(p));
  if (f <= 0.0) discard;
  o = vC * f;
}`;

// The crimson cloud that becomes the petals.
export const CLOUD_VS = HEAD + PETAL + POINTS + `
layout(location = 0) in vec4 iPetal; layout(location = 1) in vec4 r; layout(location = 2) in vec2 aQ;
uniform mat4 uHead;
void main() {
  vec3 goal = (uHead * vec4(petal(aQ, iPetal), 1)).xyz;
  float a = r.x * 2.0 * PI + uTime * (0.10 + 0.22 * r.w), rad = 0.16 + 1.05 * sqrt(r.y);
  float y = (r.z - 0.5) * 1.7 * (1.0 - 0.45 * r.y);
  vec3 cloud = vec3(cos(a) * rad, 0.22 + y + 0.10 * sin(a * 2.0 + uTime * 0.5), sin(a) * rad * 0.8);
  cloud += 0.06 * vec3(sin(uTime * 0.6 + r.z * 40.0), cos(uTime * 0.5 + r.x * 50.0), 0);
  float k = ease((uTime - 2.3 - 1.5 * r.w) / 1.9);
  vec3 p = mix(cloud, goal, k) + vec3(cos(a * 2.0), sin(a * 3.0), sin(a * 2.0)) * 0.22 * k * (1.0 - k);
  float born = ease((uTime - 0.2 - r.y) / 1.6), gone = ease((uTime - 5.0 - 0.8 * r.x) / 1.4);
  float glint = pow(0.5 + 0.5 * sin(uTime * (1.0 + 2.0 * r.x) + r.z * 60.0), 5.0);
  vec3 c = mix(vec3(0.66, 0.04, 0.13), vec3(1.0, 0.32, 0.38), r.w * r.w) * (0.42 + 0.9 * glint + 0.35 * k);
  float al = born * (1.0 - gone);
  vC = vec4(c * al, al * 0.75 * k);
  put(p, 0.0072 + 0.006 * r.x * r.x);
}`;

// Stem and leaves. aP = place and moment of arrival, aM = random, shade, size, leaf or stem.
export const LEAF_VS = HEAD + POINTS + `
layout(location = 0) in vec4 aP; layout(location = 1) in vec4 aM;
void main() {
  float k = ease((uTime - aP.w - 0.5 * aM.x) / 1.3);
  float a = aM.x * 40.0;
  vec3 p = aP.xyz + vec3(cos(a), -0.6 + sin(a * 1.7), sin(a)) * 0.40 * (1.0 - k) * (1.0 - k);
  float sway = 0.010 * sin(uTime * 0.8 + aP.y * 1.2) * smoothstep(-2.4, -0.5, p.y) * aM.w;
  p.z += sway * 2.0; p.x += sway;
  float glint = pow(0.5 + 0.5 * sin(uTime * (0.8 + 2.2 * fract(aM.x * 7.0)) + aM.x * 90.0), 14.0);
  vec3 c = mix(vec3(0.06, 0.20, 0.18), vec3(0.42, 0.78, 0.68), aM.y * (0.45 + 0.75 * fract(aM.x * 31.0)));
  c += vec3(0.75, 1.0, 0.94) * (glint * 0.75 + 0.55 * step(0.93, fract(aM.x * 53.0)));
  float al = k * 0.92;
  vC = vec4(c * al, al);
  put(p, 0.0058 + 0.0050 * aM.z);
}`;

// Gold dust, drifting down a spiral around the flower.
export const GOLD_VS = HEAD + POINTS + `
layout(location = 0) in vec4 r; layout(location = 1) in vec4 g;
void main() {
  float s = fract(r.x + uTime * 0.012), a = 1.15 + s * 2.0 * PI * 2.35 + uTime * 0.05;
  float rad = mix(1.18, 0.86, s) + 0.10 * sin(s * 9.0 + uTime * 0.2);
  float spread = 0.028 + 0.050 * r.y;
  vec3 p = vec3(cos(a) * rad, mix(0.80, -2.55, s) + 0.10 * sin(a), sin(a) * rad * 0.85);
  p += (g.xyz + 0.4 * vec3(sin(uTime * 0.5 + r.z * 30.0), cos(uTime * 0.4 + r.w * 30.0), 0)) * spread;
  float glint = pow(0.5 + 0.5 * sin(uTime * (0.7 + 2.5 * r.z) + r.w * 70.0), 6.0);
  float ends = smoothstep(0.0, 0.07, s) * smoothstep(1.0, 0.90, s);
  float born = ease((uTime - 0.4 - s * 2.2) / 1.8);
  vC = vec4(mix(vec3(0.78, 0.36, 0.14), vec3(1.0, 0.74, 0.46), r.w) * (0.40 + 1.0 * glint) * ends * born, 0.0);
  put(p, 0.0070 + 0.0065 * r.y * r.z);
}`;

export const STAR_VS = HEAD + `
layout(location = 0) in vec4 r;
uniform vec2 uCenter, uRes; uniform float uZoom, uYaw;
out vec4 vC; out float vBig;
void main() {
  float big = step(0.70, r.z), depth = 0.25 + 0.35 * r.w;
  vec2 at = vec2(fract(r.x + uYaw * 0.03 * depth), r.y);
  at = (at - 0.5 - (uCenter - 0.5) * depth) * mix(1.0, uZoom, depth * 0.6) * 1.04;
  gl_Position = vec4(at * 2.0, 0, 1);
  float tw = 0.62 + 0.38 * sin(uTime * (0.5 + 1.7 * r.w) + r.z * 80.0);
  vec3 c = r.w < 0.16 ? vec3(1.0, 0.68, 0.45) : mix(vec3(0.62, 0.78, 1.0), vec3(1.0), r.w);
  vC = vec4(c * tw * mix(0.45, 1.0, big) * ease((uTime - r.x * 1.5) / 1.5), 0.0);
  vBig = big;
  float unit = min(uRes.x, uRes.y * 0.6) / 640.0;
  gl_PointSize = mix(3.2 + 2.2 * r.w, 18.0 + 20.0 * pow(fract(r.z * 17.0), 3.0), big) * max(unit, 0.75);
}`;
export const STAR_FS = `#version 300 es
precision mediump float;
in vec4 vC; in float vBig; out vec4 o;
void main() {
  vec2 p = abs(gl_PointCoord * 2.0 - 1.0); float r = length(p);
  float spike = exp(-p.x * 22.0) * exp(-p.y * 3.6) + exp(-p.y * 22.0) * exp(-p.x * 3.6);
  float f = mix(exp(-r * r * 5.0), exp(-r * r * 60.0) + 0.75 * spike + 0.10 * exp(-r * 5.0), vBig);
  o = vC * f * smoothstep(1.0, 0.7, r);
}`;

// ---- lens glow and last touches
export const QUAD = `#version 300 es
out vec2 vUV;
void main() { vUV = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0; gl_Position = vec4(vUV * 2.0 - 1.0, 0, 1); }`;
export const BLUR = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 o; uniform sampler2D uTex; uniform vec2 uStep; uniform float uCut;
void main() {
  vec3 s = vec3(0); float t = 0.0;
  for (float i = -5.0; i <= 5.0; i++) { float w = exp(-i * i / 11.0); s += max(texture(uTex, vUV + uStep * i).rgb - uCut, 0.0) * w; t += w; }
  o = vec4(s / t / (1.0 - uCut), 1);
}`;
export const FINAL = HEAD + `
in vec2 vUV; out vec4 o; uniform sampler2D uTex, uGlowA, uGlowB;
void main() {
  vec3 c = texture(uTex, vUV).rgb;
  c += texture(uGlowA, vUV).rgb * 0.34 + texture(uGlowB, vUV).rgb * 0.36;
  c = c * (1.0 + c * 0.10) / (1.0 + c * 0.16);
  vec2 q = vUV - 0.5; c *= 1.0 - 0.35 * dot(q, q);
  c += (hash(gl_FragCoord.xy) - 0.5) * 0.012;
  o = vec4(c, 1);
}`;
