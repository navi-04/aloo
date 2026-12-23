// The bouquet is modelled in 3D, drawn small, and then every little square of
// that picture becomes one letter. Each material is written with its own word.

const VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aQ;      // across -1..1, along 0..1
layout(location = 1) in vec4 i0;
layout(location = 2) in vec4 i1;
layout(location = 3) in vec4 i2;
layout(location = 4) in vec4 i3;
uniform mat4 uCamera, uModel, uLight;
uniform mat3 uFlyTurn;
uniform vec3 uFly;
uniform float uTime, uFlap;
out vec3 vW, vN, vM; out vec2 vQ; out vec2 vS;
flat out vec4 vA, vB;
out float vOpen;
const float PI = 3.14159265;
float ease(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
void frame(vec3 n, out vec3 a, out vec3 b) {
  a = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0)));
  b = cross(n, a);
}
`;
const VS_MAIN = `
vec3 sway(vec3 p) {
  float k = max(p.y + 1.3, 0.0);
  p.x += 0.010 * k * sin(uTime * 0.9 + p.z * 1.3);
  p.z += 0.008 * k * sin(uTime * 0.7 + p.x * 1.7 + 1.0);
  return p;
}
void main() {
  vec3 p = sway(surf(aQ));
  vM = p; vQ = aQ; vA = i2; vB = i3; vS = vec2(i0.x, i0.w);
  vW = (uModel * vec4(p, 1)).xyz;
#ifdef SHADOW
  gl_Position = uLight * vec4(vW, 1);
#else
  vec2 q = vec2(aQ.x, clamp(aQ.y, 0.02, 0.97)); float e = 0.012;
  vec3 c = surf(q), n = cross(surf(q + vec2(e, 0)) - c, surf(q + vec2(0, e)) - c);
  float l = length(n);
  vN = mat3(uModel) * (l > 1e-12 ? n / l : vec3(0, 0, 1));
  gl_Position = uCamera * vec4(vW, 1);
#endif
}`;

const FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vW, vN, vM; in vec2 vQ; in vec2 vS;
flat in vec4 vA, vB;
in float vOpen;
uniform sampler2DShadow uShadow;
uniform mat4 uLight;
uniform vec3 uEye;
uniform float uTime;
out vec4 o;
vec3 N, V; float word, gloss, deep, soak; // soak: light that shines through
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
`;
const FS_MAIN = `
void main() {
  V = normalize(uEye - vW); N = normalize(vN);
  if (dot(N, V) < 0.0) N = -N;
  gloss = 0.0; deep = 1.0; soak = 0.0;
  vec3 c = paint();
  vec3 L = normalize(vec3(-0.50, 0.78, 0.72));
  vec4 s = uLight * vec4(vW + N * 0.022, 1);
  s.xyz = s.xyz * 0.5 + 0.5; s.z -= 0.0035;
  float lit = 0.0;
  for (int i = 0; i < 4; i++) lit += texture(uShadow, s.xyz + vec3(float(i & 1) - 0.5, float(i >> 1) - 0.5, 0) * 0.0022);
  lit *= 0.25;
  float d = dot(N, L), wrap = clamp((d + 0.30) / 1.30, 0.0, 1.0);
  float front = max(dot(N, normalize(vec3(0.35, 0.15, 1.0))), 0.0);
  vec3 light = vec3(0.16, 0.14, 0.17) * (0.7 + 0.5 * N.y) + vec3(1.0, 0.95, 0.90) * wrap * mix(0.16, 1.0, lit) * 1.02
             + vec3(0.40, 0.37, 0.39) * front;
  light += soak * vec3(1.0, 0.90, 0.80);
  float spec = pow(max(dot(reflect(-V, N), L), 0.0), 18.0) * lit * gloss;
  c = c * light * deep + spec;
  o = vec4(sqrt(clamp(c, 0.0, 1.0)), word / 15.0);
}`;

const DOME = `
float inside(float dark) { // deeper between the flowers is darker
  vec3 d = (vM - vec3(0, -0.15, 0)) / vec3(0.96, 0.80, 0.82);
  return mix(dark, 1.0, smoothstep(0.56, 1.02, length(d)));
}
`;

const SURFACES = {
  tepals: [`
vec3 surf(vec2 q) {
  float u = q.x, v = q.y, age = uTime - i1.w, leaf = i3.y;
  float grow = ease(age / 1.5), open = ease((age - 0.4) / 2.3);
  vOpen = open;
  float breathe = 0.03 * sin(uTime * 0.8 + i3.x * 6.3);
  float a0 = mix(0.03, mix(0.40 + 0.07 * i2.w, 0.35, leaf), open);
  float k = mix(0.12, mix(1.18 + 0.42 * i2.w + (i3.x - 0.5) * 0.35, 0.75, leaf) + breathe, open);
  float L = i2.y * mix(0.02, 1.0, grow), a = a0 + k * v;
  float rho = L * (cos(a0) - cos(a)) / k + 0.018, h = L * (sin(a) - sin(a0)) / k;
  float w = i2.z * 1.45 * pow(v + 0.015, 0.58) * pow(max(1.0 - pow(v, 2.7), 0.0), 0.80) * mix(0.30, 1.0, open) * grow;
  float lift = u * u * w * 0.42 + 0.13 * w * u * u * sin(v * 17.0 + i3.x * 30.0) * (1.0 - leaf);
  rho -= cos(a) * lift; h += sin(a) * lift;
  vec3 A, B; frame(i1.xyz, A, B);
  vec3 dir = cos(i2.x) * A + sin(i2.x) * B, side = cos(i2.x) * B - sin(i2.x) * A;
  return i0.xyz + i0.w * (dir * rho + side * u * w + i1.xyz * (h - 0.22 * (1.0 - leaf)));
}`, DOME + `
vec3 paint() {
  float u = abs(vQ.x), v = vQ.y;
  if (vB.y > 0.5) {
    word = 5.0; deep = inside(0.25); gloss = 0.10;
    return mix(vec3(0.03, 0.12, 0.04), vec3(0.07, 0.26, 0.09), v) * (1.0 + 0.5 * smoothstep(0.10, 0.0, u));
  }
  word = 1.0; gloss = 0.16; deep = inside(0.45) * mix(0.62, 1.0, smoothstep(0.0, 0.35, v));
  vec3 c = mix(vec3(0.90, 0.10, 0.36), vec3(0.98, 0.34, 0.56), smoothstep(0.1, 0.75, u + 0.25 * v));
  c = mix(c, vec3(0.70, 0.01, 0.20), smoothstep(0.20, 0.02, u) * smoothstep(0.98, 0.5, v) * 0.85);
  float rim = u + 0.10 * noise(vec2(v * 11.0, vB.x * 40.0)) + 0.22 * smoothstep(0.70, 1.0, v);
  c = mix(c, vec3(1.0, 0.93, 0.95), smoothstep(0.66, 0.90, rim));
  c = mix(c, vec3(0.80, 0.86, 0.52), smoothstep(0.20, 0.02, v));
  vec2 g = vec2(vQ.x * 4.5, v * 15.0) + vB.x * 60.0, f = fract(g) - 0.5;
  float dot_ = step(length(f - (hash(floor(g)) - 0.5) * 0.4), 0.27) * step(0.35, hash(floor(g) + 9.0));
  return mix(c, vec3(0.45, 0.0, 0.10), dot_ * smoothstep(0.72, 0.5, v) * smoothstep(0.62, 0.45, u) * step(0.12, v) * 0.8);
}`],

  roses: [`
vec3 surf(vec2 q) {
  float u = q.x, v = q.y, age = uTime - i1.w, ring = i2.w;
  float grow = ease(age / 1.2), open = ease((age - 0.2 - 0.25 * (1.0 - ring)) / 1.9);
  vOpen = open;
  float curl = 0.108 * ring * ring - 0.040 * pow(1.0 - ring, 3.0); // the heart leans in, the rim rolls out
  float r = i3.w * mix(0.42, 1.0, open), H = i2.y;
  float lip = max(v - 0.60, 0.0) / 0.40;
  float rho = r * (0.28 + 0.72 * sin(min(v * 1.9, 1.5708))) * (1.0 + 0.11 * u);
  rho += curl * lip * lip * open * (1.0 + 0.25 * sin(u * 4.0 + i2.x * 9.0));
  float h = H * v - curl * 0.62 * lip * lip * lip * open - H * 0.17 * pow(abs(u), 3.5) * v;
  h += 0.010 * sin(u * 5.0 + i2.x * 7.0) * lip;
  float past = max(v - 0.55, 0.0) / 0.45;
  float ang = i2.x + u * i2.z * (0.60 + 0.40 * sin(v * 2.1)) * sqrt(1.0 - 0.50 * past * past);
  vec3 A, B; frame(i1.xyz, A, B);
  return i0.xyz + i0.w * mix(0.02, 1.0, grow) * ((cos(ang) * A + sin(ang) * B) * rho + i1.xyz * (h - 0.06));
}`, DOME + `
vec3 paint() {
  float v = vQ.y, ring = vA.w;
  word = 2.0; gloss = 0.05; deep = inside(0.70); soak = mix(0.34, 0.08, ring);
  vec3 c = vB.rgb, dark = c * c * vec3(0.96, 0.74, 0.60);
  c = mix(dark, c, smoothstep(0.22, 0.88, v + 0.14 * ring));
  c = mix(c, min(c * 1.18 + 0.05, 1.0), smoothstep(0.86, 1.0, v));
  return mix(c * vec3(1.0, 0.86, 0.78), c, smoothstep(0.0, 0.7, ring));
}`],

  paper: [`
vec3 surf(vec2 q) {
  float p = PI * q.x, grow = ease((uTime - i1.w) / 2.0), t = q.y * grow;
  vOpen = grow;
  float s = sin(p), c = cos(p), side = s * s;
  if (i0.x > 1.5) { // ribbon band
    float r = 0.185 + 0.012 * sin(q.y * PI);
    return vec3(s * r, -1.27 + (q.y - 0.5) * 0.13 * grow, c * r * 0.95);
  }
  if (i0.x > 0.5) { // the skirt under the ribbon
    float fold = sin(p * 6.0 + i0.y * 3.0);
    float r = mix(0.15, 0.47 * i0.z, pow(t, 0.75)) * (1.0 + 0.17 * t * fold);
    return vec3(s * r, -1.29 - t * (0.52 + 0.06 * sin(p * 3.0 + i0.y) + i0.w), c * r * 0.72);
  }
  float corner = pow(side, 2.5), back = max(-c, 0.0);
  float tri = abs(fract(p * 0.9 + i0.y) - 0.5) * 2.0;
  float top = mix(-0.40, 0.16, corner) + 0.30 * back * back + i0.w + 0.10 * (tri - 0.5);
  float r = mix(0.98, 1.38, corner) * i0.z;
  r = mix(0.145, r, pow(t, 0.86));
  r *= 1.0 + t * (0.040 * sin(p * 8.0 + i0.y * 5.0) + 0.045 * abs(sin(p * 4.0 + i0.y * 2.0)) - 0.02);
  return vec3(s * r, mix(-1.29, top, t), c * r * 0.86);
}`, `
vec3 paint() {
  if (vOpen < 0.01) discard;
  if (vS.x > 1.5) { word = 6.0; gloss = 0.2; return vec3(0.95, 0.93, 0.92); }
  word = 3.0; gloss = 0.04;
  vec3 c = vec3(0.92, 0.40, 0.50) * (0.93 + 0.14 * noise(vQ * vec2(60.0, 14.0)));
  c = mix(c, vec3(1.0, 0.88, 0.91), smoothstep(0.955, 0.985, vQ.y) * 0.9);
  deep = vS.x > 0.5 ? 0.80 : mix(0.75, 1.08, smoothstep(0.0, 0.3, vQ.y));
  return c;
}`],

  strands: [`
vec3 path(float t) { float s = 1.0 - t; return s*s*s*i0.xyz + 3.0*s*s*t*i1.xyz + 3.0*s*t*t*i2.xyz + t*t*t*i3.xyz; }
vec3 surf(vec2 q) {
  float grow = ease((uTime - i1.w) / 0.9), t = q.y * grow; vOpen = grow;
  vec3 p = path(t), T = path(t + 0.01) - path(t - 0.01);
  T = length(T) > 1e-6 ? normalize(T) : vec3(0, 1, 0);
  if (i2.w < 0.5) {
    vec3 side = normalize(cross(T, vec3(0.25, 0.15, 1.0)) + vec3(0, 0, 0.55));
    return p + side * q.x * i0.w * smoothstep(0.0, 0.15, t + 0.05) + vec3(0, 0, 0.012 * sin(t * 9.0));
  }
  vec3 a = normalize(cross(T, vec3(0.31, 0.22, 0.92))), b = cross(T, a);
  float r = i0.w * grow * (i2.w > 1.5 ? sqrt(max(1.0 - pow(q.y * 2.0 - 1.0, 2.0), 0.0)) : 1.0);
  return p + (cos(PI * q.x) * a + sin(PI * q.x) * b) * r;
}`, `
vec3 paint() {
  if (vOpen < 0.01) discard;
  float k = vB.w; word = 1.0; gloss = 0.1;
  if (k < 0.5) return vec3(0.78, 0.88, 0.50);
  if (k < 1.5) return vec3(0.88, 0.34, 0.05);
  if (k < 2.5) return vec3(0.55, 0.20, 0.35);
  if (k < 3.5) { word = 5.0; gloss = 0.0; return vec3(0.030, 0.085, 0.035) * (0.5 + noise(vM.xy * 14.0 + vM.z * 9.0)); }
  word = 6.0; gloss = 0.2;
  return vec3(0.96, 0.94, 0.93) * (0.86 + 0.14 * smoothstep(1.0, 0.8, abs(vQ.x)));
}`],

  wings: [`
vec3 surf(vec2 q) {
  float k = q.x * 0.5 + 0.5; vec3 p; vOpen = 1.0;
  if (i2.y > 1.5) {
    float r = 0.055 * sqrt(max(1.0 - pow(q.y * 2.0 - 1.0, 2.0), 0.0));
    p = vec3(cos(PI * q.x) * r, (q.y - 0.55) * 0.75, sin(PI * q.x) * r);
  } else {
    float a, R;
    if (i2.y < 0.5) { a = mix(-0.05, 1.18, k); R = 0.78 + 0.26 * cos((a - 0.72) * 2.4); }
    else { a = mix(-1.32, 0.10, k); R = 0.60 + 0.17 * cos((a + 0.55) * 2.6) + 0.02 * sin(a * 16.0); }
    vec2 w = vec2(cos(a), sin(a)) * R * q.y;
    p = vec3(w.x * cos(uFlap) * i2.x, w.y, w.x * sin(uFlap) - 0.02 * i2.y);
  }
  return uFly + uFlyTurn * p * 0.32;
}`, `
vec3 paint() {
  word = 4.0; gloss = 0.10;
  if (vA.y > 1.5) return vec3(0.05, 0.05, 0.08);
  float v = vQ.y, side = abs(vQ.x);
  vec3 c = mix(vec3(0.03, 0.22, 0.95), vec3(0.06, 0.50, 1.0), 0.8 * smoothstep(0.75, 0.10, v) + 0.2 * dot(N, V));
  float vein = smoothstep(0.86, 1.0, abs(fract(vQ.x * 2.5) - 0.5) * 2.0);
  c = mix(c, vec3(0.02, 0.09, 0.40), vein * 0.5);
  c = mix(c, vec3(0.012, 0.015, 0.045), smoothstep(0.70, 0.80, v + 0.06 * side));
  float spot = length(vec2(fract(vQ.x * 3.5) - 0.5, (v - 0.915) * 9.0));
  return mix(c, vec3(0.92, 0.96, 1.0), smoothstep(0.30, 0.18, spot));
}`],
};

export const PARTS = Object.fromEntries(Object.entries(SURFACES).map(([name, [surf, paint]]) => [name, {
  shadow: [VS.replace('precision', '#define SHADOW\nprecision') + surf + VS_MAIN,
    '#version 300 es\nprecision mediump float;\nvoid main() {}'],
  color: [VS + surf + VS_MAIN, FS + paint + FS_MAIN],
}]));

export const QUAD = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0, 1); }`;

// Average each block of the small picture into one letter's worth of colour.
export const CELLS = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform ivec2 uBlock; out vec4 o;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy) * uBlock;
  vec3 sum = vec3(0); float n = 0.0, id = 0.0;
  for (int y = 0; y < uBlock.y; y++) for (int x = 0; x < uBlock.x; x++) {
    vec4 t = texelFetch(uTex, at + ivec2(x, y), 0);
    if (t.a > 0.0) { sum += t.rgb * t.rgb; n += 1.0; if (id == 0.0 || (x == uBlock.x / 2 && y == uBlock.y / 2)) id = t.a; }
  }
  o = n < 0.34 * float(uBlock.x * uBlock.y) ? vec4(0) : vec4(sqrt(sum / n), id);
}`;

// Write the letters.
export const LETTERS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
uniform sampler2D uCells, uWords; uniform sampler2DArray uFont;
uniform vec2 uSize, uGrid, uCenter; uniform float uZoom, uFade;
uniform float uCount[16];
out vec4 o;
void main() {
  vec2 q = (gl_FragCoord.xy / uSize - 0.5) / uZoom + uCenter;
  vec2 g = q * uGrid; ivec2 c = ivec2(floor(g));
  vec3 glow = textureLod(uCells, q, 3.0).rgb * 0.5 + textureLod(uCells, q, 4.5).rgb * 0.5;
  vec3 col = glow * glow * 0.10;
  if (c.x >= 0 && c.y >= 0 && c.x < int(uGrid.x) && c.y < int(uGrid.y)) {
    vec4 cell = texelFetch(uCells, c, 0);
    int id = int(cell.a * 15.0 + 0.5);
    if (id > 0) {
      int row = int(uGrid.y) - 1 - c.y, n = int(uCount[id]);
      float letter = texelFetch(uWords, ivec2((c.x + row * 3) % n, id), 0).r * 255.0;
      vec2 f = fract(g), d = uGrid / (uSize * uZoom);
      float ink = textureGrad(uFont, vec3(f.x, 1.0 - f.y, letter), vec2(d.x, 0), vec2(0, d.y)).r;
      float near = smoothstep(1.0, 4.0, uZoom);
      vec3 k = cell.rgb * cell.rgb;
      k = mix(vec3(dot(k, vec3(0.3, 0.6, 0.1))), k, 1.12);
      col += k * mix(0.55 + 0.95 * ink, 0.15 + 1.20 * ink, near);
    }
  }
  col = max(col, 0.0);
  col = col * (1.0 + col * 0.12) / (1.0 + col * 0.22);
  o = vec4(pow(col, vec3(0.4545)) * uFade, 1);
}`;
