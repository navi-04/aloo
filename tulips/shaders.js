// Every character on the screen is one small square. The vertex shader decides
// where it is and which character it shows, the fragment shader colours it.

const HEAD = `#version 300 es
precision highp float; precision highp int;
uniform float uTime;
float ease(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
float hash(vec2 p) {
  uvec2 q = uvec2(ivec2(floor(p)) + 4096) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u; n ^= n >> 15; n *= 2246822519u; n ^= n >> 13;
  return float(n) / 4294967295.0;
}
`;

export const VS = HEAD + `
uniform sampler2D uHer, uTulips;
uniform vec2 uSize, uCell, uCenter, uDrift;   // screen, one character, camera, how far the tulips lag behind it
uniform vec4 uPhoto, uField;                  // where the two pictures lie: offset, scale
uniform vec4 uTouch, uRipple[4], uPetal[8];
uniform float uCols, uZoom, uBack, uHead, uGlyphs, uSoft;
out vec2 vAt, vPhoto, vField;
flat out float vGlyph; flat out vec3 vShow; flat out vec4 vTint;

void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 cell = vec2(float(gl_InstanceID % int(uCols)), float(gl_InstanceID / int(uCols)));
  vec2 c = (cell + 0.5) * uCell, half_ = 0.5 * uSize;
  float r1 = hash(cell), r2 = hash(cell + 311.0), r3 = hash(cell + 733.0);

  // her picture moves with the camera, the tulips a little less, so there is depth
  vec2 screen = (c - uCenter) * uZoom + half_;
  vec2 far = uDrift + (screen - half_) / uBack;
  float wind = sin(far.x * 0.011 + uTime * 0.55) + 0.6 * sin(far.y * 0.017 - uTime * 0.8 + far.x * 0.006);
  far.x += wind * 2.6 * uSoft * smoothstep(1.0, 0.1, far.y / uSize.y);
  vec2 photo = (c - uPhoto.xy) * uPhoto.zw, field = (far - uField.xy) * uField.zw;
  vec2 photoStep = uCell * uPhoto.zw, fieldStep = uCell * uZoom / uBack * uField.zw;

  float inside = step(0.002, photo.x) * step(photo.x, 0.998) * step(0.0, photo.y);
  vec2 q = vec2(clamp(photo.x, 0.004, 0.996) * 0.5, min(photo.y, 0.998));
  float tone = textureLod(uHer, q, 1.0).r, her = textureLod(uHer, q + vec2(0.5, 0), 1.0).r * inside;
  vec3 tulip = textureLod(uTulips, field, 1.0).rgb;
  float light = dot(tulip, vec3(0.40, 0.45, 0.15));

  // she arrives from the top down, then the tulips open outwards from her
  float hers = (uTime - 0.7 - 3.7 * clamp((c.y - uHead) / (uSize.y - uHead), 0.0, 1.0) - 0.75 * r1) / 0.55;
  vec2 away = (c - vec2(0.5 * uSize.x, uSize.y)) / max(uSize.x * 0.9, uSize.y);
  float theirs = (uTime - 4.6 - 2.5 * length(away) - 0.55 * r1) / 0.75;
  float e = clamp(her > 0.5 ? hers : theirs, 0.0, 1.0);
  float showHer = ease(hers), showTulip = ease(theirs);

  // loose petals blowing past behind her
  float petal = 0.0, fold = 0.0;
  for (int i = 0; i < 8; i++) {
    vec2 d = screen - uPetal[i].xy; float a = uPetal[i].z, s = uPetal[i].w;
    d = vec2(d.x * cos(a) + d.y * sin(a), d.y * cos(a) - d.x * sin(a)) / s;
    float w = 0.66 * sqrt(max(1.0 - d.y * d.y, 0.0)) * (0.75 + 0.35 * d.y) * (0.70 + 0.30 * abs(sin(a * 1.7)));
    if (abs(d.x) < w) { petal = 1.0; fold = 0.55 + 0.45 * d.x / w - 0.25 * d.y; }
  }
  petal *= step(her, 0.35) * showTulip;
  vTint = vec4(mix(vec3(0.62, 0.02, 0.10), vec3(1.0, 0.30, 0.38), clamp(fold, 0.0, 1.0)), petal);

  // which character: the lighter the picture, the fuller the character
  float gust = 1.0 + 0.10 * wind * uSoft;
  float level = mix(mix(pow(light, 0.62) * 1.12 * gust, 0.45 + 0.5 * fold, petal) * showTulip, pow(tone, 0.85) * showHer, her);
  float glyph = level * (uGlyphs - 1.0) + (r2 - 0.5) * 0.9;
  float beat = floor(uTime * 1.6 + r3 * 9.0);
  if (hash(cell + beat * 17.0) > 0.965) glyph += (hash(cell + beat * 5.0) - 0.5) * 5.0;  // now and then one changes its mind
  float raw = 1.0 - smoothstep(0.55, 1.0, e);
  glyph = mix(glyph, hash(cell + floor(uTime * 16.0)) * uGlyphs, raw * step(0.03, level + raw * 0.25));
  vGlyph = clamp(floor(glyph + 0.5), level > 0.03 ? 1.0 : 0.0, uGlyphs - 1.0);

  // falling into place
  float fall = 1.0 - e;
  screen.y -= fall * fall * (26.0 + 120.0 * r2 * r2) * uZoom;
  screen.x += fall * (r3 - 0.5) * 16.0;

  // a finger pushes the characters aside, a tap sends a wave through them
  float grow = 1.0, spark = 0.0;
  vec2 d = screen - uTouch.xy; float r = length(d) + 0.001, f = exp(-r * r / (uTouch.w * uTouch.w)) * uTouch.z;
  vec2 n = d / r;
  screen += (n * 0.17 + vec2(-n.y, n.x) * 0.07) * f * uTouch.w * smoothstep(0.0, 0.35, r / uTouch.w);
  grow += 0.22 * f; spark += 0.22 * f;
  for (int i = 0; i < 4; i++) {
    d = screen - uRipple[i].xy; r = length(d) + 0.001;
    float ring = (r - uRipple[i].z * 330.0) / 34.0, w = exp(-ring * ring) * uRipple[i].w;
    screen += d / r * w * 11.0; grow += 0.35 * w; spark += 0.55 * w;
  }
  vShow = vec3(showHer, showTulip * gust, spark + 0.9 * sin(3.14159 * e) * raw);

  vAt = corner; vPhoto = photo + (corner - 0.5) * photoStep; vField = field + (corner - 0.5) * fieldStep;
  vec2 at = screen + (corner - 0.5) * uCell * uZoom * grow;
  gl_Position = vec4(at / uSize * vec2(2, -2) + vec2(-1, 1), 0, 1);
  if (e <= 0.0) gl_Position = vec4(2, 2, 2, 1);
}`;

export const FS = HEAD + `
uniform sampler2D uHer, uTulips, uType;
uniform vec2 uSize; uniform float uGlyphs, uPixels;
in vec2 vAt, vPhoto, vField;
flat in float vGlyph; flat in vec3 vShow; flat in vec4 vTint;
out vec4 o;
void main() {
  float ink = texture(uType, vec2((vGlyph + vAt.x) / uGlyphs, vAt.y)).r;
  vec2 q = vec2(clamp(vPhoto.x, 0.004, 0.996) * 0.5, min(vPhoto.y, 0.998));
  float inside = step(0.002, vPhoto.x) * step(vPhoto.x, 0.998) * step(0.0, vPhoto.y);
  float tone = texture(uHer, q).r, her = smoothstep(0.25, 0.75, texture(uHer, q + vec2(0.5, 0)).r) * inside;

  vec3 tulip = texture(uTulips, vField).rgb;
  tulip = mix(vec3(dot(tulip, vec3(0.3, 0.5, 0.2))), tulip, 1.18);              // a little richer
  tulip = pow(max(tulip, 0.0), vec3(0.80));
  tulip = mix(tulip, vTint.rgb, vTint.a);
  vec3 flowers = tulip * (ink * 1.60 + 0.26) * vShow.y;
  vec3 lady = vec3(1.0, 0.99, 0.97) * (ink * (0.30 + 1.05 * tone) + 0.36 * tone * tone) * vShow.x;  // only black and white
  vec3 c = mix(flowers, lady, her);
  c += ink * vShow.z * mix(tulip, vec3(1), max(her, 0.35));
  vec2 v = gl_FragCoord.xy / (uSize * uPixels) - 0.5;
  o = vec4(c * (1.0 - 0.55 * dot(v, v)), 1);
}`;
