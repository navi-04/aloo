import { VS, FS } from './shaders.js?v=1';

const RAMP = ' .:-~=+?*%08#@'; // from dark to light
const canvas = document.querySelector('#tulips');
const title = document.querySelector('#title');
const query = new URLSearchParams(location.search);
const frozen = query.has('t') ? Math.max(0, Number(query.get('t')) || 0) : null; // ?t=9 holds one moment
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = matchMedia('(pointer: coarse)').matches;
const TITLE_ENDS = 5.4, GROWN = 9.5;
// in the photo: its size, the strip a phone shows, the top of her hair and the middle of her face
const PHOTO = { w: 1357, h: 1080, left: 268, wide: 990, top: 290, face: [815, 600] };

const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
const load = (src) => { const i = new Image(); i.src = new URL(src, import.meta.url).href; return i.decode().then(() => i); };
if (!gl) document.body.classList.add('unsupported');
else Promise.all([load('./her.webp?v=1'), load('./tulips.webp?v=1')]).then(run);

function run([herImage, tulipImage]) {
  const prog = program(VS, FS), at = {};
  for (let i = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
    const u = gl.getActiveUniform(prog, i); at[u.name.replace('[0]', '')] = gl.getUniformLocation(prog, u.name);
  }
  gl.useProgram(prog); gl.bindVertexArray(gl.createVertexArray());
  [['uHer', herImage, gl.R8, gl.RED, gl.CLAMP_TO_EDGE], ['uTulips', tulipImage, gl.RGBA8, gl.RGBA, gl.MIRRORED_REPEAT], ['uType', letters(), gl.R8, gl.RED, gl.CLAMP_TO_EDGE]]
    .forEach(([name, image, kind, format, wrap], unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, kind, format, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      gl.uniform1i(at[name], unit);
    });
  gl.uniform1f(at.uGlyphs, RAMP.length); gl.uniform1f(at.uSoft, calm ? 0 : 1);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.clearColor(0.022, 0.012, 0.020, 1);

  function letters() { // all characters side by side, white on black
    const w = 64, h = 108, c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = w * RAMP.length; c.height = h;
    x.fillStyle = '#000'; x.fillRect(0, 0, c.width, h);
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = 'bold 122px Menlo, Consolas, "Roboto Mono", "DejaVu Sans Mono", monospace';
    [...RAMP].forEach((s, i) => {
      const m = x.measureText(s), wide = m.actualBoundingBoxLeft + m.actualBoundingBoxRight || 1;
      x.save(); x.translate(w * (i + 0.5), h * 0.52); x.scale(Math.min(1, (w - 5) / wide), 1); x.fillText(s, 0, 0); x.restore();
    });
    return c;
  }

  // ---- size
  let W = 0, H = 0, cols = 1, count = 0, pixels = 1, quality = 1, face = [0.5, 0.7];
  function resize() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    const ratio = Math.min(Math.max(devicePixelRatio || 1, 1), 3, Math.sqrt((phone ? 3.4e6 : 4.2e6) / (w * h))) * quality;
    if (w === W && h === H && ratio === pixels) return;
    W = w; H = h; pixels = ratio;
    canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
    const cw = Math.min(4.6, Math.max(2.6, Math.min(w, h * 1.1) / 150)), ch = cw * 1.6;
    cols = Math.ceil(w / cw); count = cols * Math.ceil(h / ch);
    // she stands at the bottom, as wide as a phone allows
    const s = Math.min(w / PHOTO.wide, h / (PHOTO.h - PHOTO.top + 50));
    const left = w / 2 - (PHOTO.left + PHOTO.wide / 2) * s, top = h - PHOTO.h * s;
    face = [(left + PHOTO.face[0] * s) / w, (top + PHOTO.face[1] * s) / h];
    // the tulips fill the screen behind her
    const iw = tulipImage.width, ih = tulipImage.height, k = Math.max(w / (iw * 0.87), h / (ih * 1.30)), tall = 1.12 * k;
    const fx = w > iw * k ? (w - iw * k) / 2 : -Math.max(0, iw * k - w) * 0.05, fy = -Math.max(0, ih * tall - h) * 0.24;
    gl.uniform2f(at.uSize, w, h); gl.uniform2f(at.uCell, cw, ch); gl.uniform1f(at.uCols, cols); gl.uniform1f(at.uPixels, ratio);
    gl.uniform4f(at.uPhoto, left, top, 1 / (PHOTO.w * s), 1 / (PHOTO.h * s));
    gl.uniform4f(at.uField, fx, fy, 1 / (iw * k), 1 / (ih * tall));
    gl.uniform1f(at.uHead, top + PHOTO.top * s);
  }

  // ---- time and camera
  let time = frozen ?? (calm ? 60 : 0), last = 0, zoom = 1, center = [0.5, 0.5], goal = null;
  let auto = !calm, since = GROWN, idle = 0;
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * t * (t * (t * 6 - 15) + 10); };
  const mix = (a, b, k) => a + (b - a) * k;
  function hold() { const m = 0.5 / zoom; center = center.map((c) => Math.min(1 - m, Math.max(m, c))); }
  function drift() { // slowly in to her face, stay a while, and back out to the tulips
    const u = Math.max(0, time - since) % 30, k = smooth(0.5, 6.5, u) - smooth(17, 24, u);
    zoom = mix(1, 1.75, k); center = [mix(0.5, face[0], k), mix(0.5, face[1], k)]; hold();
  }

  // ---- touch
  const touch = { x: 0, y: 0, power: 0, on: false }, ripples = [];
  const petals = Array.from({ length: 8 }, (_, i) => ({ seed: i * 0.618 % 1, pace: 0.7 + (i * 0.37 % 1) * 0.6 }));
  const petalData = new Float32Array(32), rippleData = new Float32Array(16);

  function draw() {
    const back = 1 + (zoom - 1) * 0.45;
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(at.uTime, time); gl.uniform1f(at.uZoom, zoom); gl.uniform1f(at.uBack, back);
    gl.uniform2f(at.uCenter, center[0] * W, center[1] * H);
    const lag = (c) => 0.5 + Math.max(-1, Math.min(1, (c - 0.5) / Math.max(1e-4, 0.5 - 0.5 / zoom))) * (0.5 - 0.5 / back) * (zoom > 1.0001 ? 1 : 0);
    gl.uniform2f(at.uDrift, lag(center[0]) * W, lag(center[1]) * H);
    gl.uniform4f(at.uTouch, touch.x, touch.y, touch.power, Math.min(86, W * 0.2));
    rippleData.fill(0);
    ripples.forEach((r, i) => rippleData.set([r.x, r.y, r.age, Math.pow(Math.max(0, 1 - r.age / 2.2), 1.5)], i * 4));
    gl.uniform4fv(at.uRipple, rippleData);
    petals.forEach((p, i) => {
      const u = (time * 0.052 * p.pace + p.seed) % 1, size = (0.028 + 0.018 * p.seed) * Math.min(H, W * 1.9) * (0.6 + 0.4 * zoom);
      petalData.set([((p.seed * 7.3 + u * 0.55 + 0.05 * Math.sin(time * 0.9 + i * 2)) % 1.2 - 0.1) * W, (u * 1.2 - 0.1) * H, time * (0.7 + p.pace * 0.5) * (i % 2 ? 1 : -1) + i, size], i * 4);
    });
    gl.uniform4fv(at.uPetal, petalData);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
  }

  let slow = 0, counted = -30, before = null, settled = false;
  function measure(dt) { // lower the resolution on slow phones, unless that does not help
    if (dt > 0.25 || settled || counted++ < 0) return;
    slow += dt;
    if (counted < 30) return;
    const average = slow / counted; slow = 0; counted = 0;
    if (before && average > before.average * 0.93) { quality = before.quality; settled = true; }
    else if (average > 1 / 46 && quality > 0.5) { before = { average, quality }; quality = Math.max(0.5, quality * 0.8); counted = -4; }
    else before = null;
  }
  let greeted = false;
  function frame(now) {
    const dt = last ? Math.max(0, now - last) / 1000 : 0, step = dt < 0.25 ? dt : 0.04; last = now;
    measure(dt); time += step;
    touch.power += ((touch.on ? 1 : 0) - touch.power) * Math.min(1, step * (touch.on ? 9 : 3.2));
    ripples.forEach((r) => { r.age += step; });
    while (ripples.length && ripples[0].age > 2.2) ripples.shift();
    if (!greeted && time > 7.6) { greeted = true; ripple(face[0] * W, face[1] * H); }
    if (goal) {
      const k = 1 - Math.exp(-step * 6);
      zoom *= Math.pow(goal.zoom / zoom, k); center = center.map((c, i) => c + (goal.center[i] - c) * k); hold();
      if (Math.abs(Math.log(goal.zoom / zoom)) < 0.004) goal = null;
    }
    idle = hands.size || zoom > 1.02 ? 0 : idle + step;
    if (!auto && idle > 9) { auto = true; since = time; }
    title.classList.toggle('on', time > 0.5 && time < TITLE_ENDS);
    resize(); if (auto) drift(); draw();
    requestAnimationFrame(frame);
  }
  const moving = frozen === null && !calm;
  let asked = false;
  function redraw() {
    if (moving || asked) return;
    asked = true;
    requestAnimationFrame(() => {
      asked = false;
      if (goal) { zoom = goal.zoom; center = goal.center; goal = null; hold(); }
      touch.power = touch.on ? 1 : 0;
      resize(); if (auto) drift(); draw();
    });
  }
  function ripple(x, y) { if (ripples.length > 3) ripples.shift(); ripples.push({ x, y, age: 0 }); }

  // one finger moves the characters, two come closer, a double tap does too
  const hands = new Map();
  let grip = null, tapped = { at: 0, x: 0, y: 0 }, travelled = 0;
  const place = (e) => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const under = (s) => [s[0] / W, s[1] / H].map((v, i) => (v - 0.5) / zoom + center[i]);
  const keep = (s, q, z) => q.map((v, i) => v - (s[i] / (i ? H : W) - 0.5) / z);
  function regrip() {
    const p = [...hands.values()];
    if (p.length < 2) { grip = null; return; }
    grip = { apart: Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]), zoom, q: under([(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2]) };
    auto = false; goal = null;
  }
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    const s = place(e); hands.set(e.pointerId, s);
    travelled = hands.size === 1 ? 0 : 99;
    if (touch.power < 0.05) [touch.x, touch.y] = s;
    touch.on = hands.size === 1; regrip(); redraw();
  });
  canvas.addEventListener('pointermove', (e) => {
    const s = place(e), h = hands.get(e.pointerId);
    if (!h) { if (e.pointerType === 'mouse') { [touch.x, touch.y] = s; touch.on = true; redraw(); } return; }
    const dx = s[0] - h[0], dy = s[1] - h[1];
    hands.set(e.pointerId, s); travelled += Math.abs(dx) + Math.abs(dy);
    if (grip) {
      const p = [...hands.values()], apart = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]);
      zoom = Math.min(8, Math.max(1, grip.zoom * apart / Math.max(grip.apart, 1)));
      center = keep([(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2], grip.q, zoom); hold();
    } else {
      [touch.x, touch.y] = s; touch.on = true;
      if (!auto && zoom > 1.05) { goal = null; center = [center[0] - dx / W / zoom, center[1] - dy / H / zoom]; hold(); }
    }
    redraw();
  });
  function release(e) {
    if (!hands.delete(e.pointerId)) return;
    regrip(); if (!hands.size) touch.on = false; redraw();
    if (e.type !== 'pointerup' || travelled > 14 || hands.size) return;
    const now = performance.now(), s = place(e);
    if (now - tapped.at < 320 && Math.hypot(s[0] - tapped.x, s[1] - tapped.y) < 36) {
      tapped.at = 0;
      const z = !auto && zoom > 1.3 ? 1 : 3.2; auto = false;
      goal = { zoom: z, center: z === 1 ? [0.5, 0.5] : keep(s, under(s), z) }; redraw();
    } else { tapped = { at: now, x: s[0], y: s[1] }; if (moving) ripple(...s); }
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointerleave', () => { if (!hands.size) { touch.on = false; redraw(); } });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault(); goal = null; auto = false;
    const s = place(e), q = under(s);
    zoom = Math.min(8, Math.max(1, zoom * Math.exp(-e.deltaY * 0.0016)));
    center = keep(s, q, zoom); hold(); redraw();
  }, { passive: false });

  addEventListener('resize', redraw);
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => location.reload());
  if (moving) requestAnimationFrame(frame);
  else { title.classList.toggle('on', time > 0.5 && time < TITLE_ENDS); redraw(); }
  document.body.classList.add('ready');

  function program(vs, fs) {
    const p = gl.createProgram();
    const shaders = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
      return s;
    });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(gl.getProgramInfoLog(p) + shaders.map((s) => gl.getShaderInfoLog(s)).join('\n'));
    }
    return p;
  }
}
