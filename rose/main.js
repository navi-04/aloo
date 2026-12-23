import * as GLSL from './shaders.js?v=1';
import { PHRASES } from './phrases.js?v=1';
import { PLACES, LINES } from './words.js?v=1';

const canvas = document.querySelector('#rose');
const title = document.querySelector('#title');
const label = document.querySelector('#label');
const query = new URLSearchParams(location.search);
const frozen = query.has('t') ? Math.max(0, Number(query.get('t')) || 0) : null; // ?t=16 holds one moment
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = matchMedia('(pointer: coarse)').matches;
const TITLE_ENDS = 6.2, DONE = 40, HINT = 12.5;
document.querySelector('#count').textContent = PHRASES.length;

const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });

function random(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- what the picture is made of
function petals(rnd) {
  const list = [], count = 30;
  for (let i = 0; i < count; i++) {
    const p = i / (count - 1);
    // each petal turns by the golden angle, and the outer ones open first
    list.push([(i * 2.39996 + 0.5) % (Math.PI * 2), p, rnd(), 5.0 + (1 - p) * 3.4 + rnd() * 0.3]);
  }
  return list;
}
function cloud(list, count, rnd) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const p = list[Math.floor(Math.pow(rnd(), 0.6) * list.length)];
    out.push(...p, rnd(), rnd(), rnd(), rnd(), rnd() * 2 - 1, Math.sqrt(rnd()));
  }
  return out;
}
const STEM = [[-0.03, -0.37, -0.10], [0.0, -1.20, -0.02], [0.27, -1.72, 0.02], [0.09, -2.50, 0.0]];
//               base on stem   tip              bow            half width
const LEAVES = [[[0.05, -1.30], [-0.52, -0.86], [0.10, 0.16], 0.155, 0.20],
                [[0.03, -1.10], [0.99, -0.64], [0.02, -0.22], 0.185, 0.16],
                [[0.11, -1.52], [-0.70, -1.44], [0.02, 0.20], 0.150, -0.10],
                [[0.15, -1.98], [0.74, -1.30], [-0.04, 0.02], 0.165, 0.24]];
function greens(count, rnd) {
  const out = [], bezier = (t) => STEM[0].map((_, i) =>
    (1 - t) ** 3 * STEM[0][i] + 3 * (1 - t) ** 2 * t * STEM[1][i] + 3 * (1 - t) * t * t * STEM[2][i] + t ** 3 * STEM[3][i]);
  for (let i = 0; i < count * 0.13; i++) {
    const t = rnd(), a = rnd() * Math.PI * 2, r = 0.013 + 0.005 * t, [x, y, z] = bezier(t);
    out.push(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 2.2 + (1 - t) * 1.6, rnd(), 0.45 + 0.55 * Math.max(0, Math.sin(a) * 0.6 - Math.cos(a) * 0.5), rnd(), 0);
  }
  while (out.length < count * 8) {
    const n = Math.floor(rnd() * 4), [base, tip, bow, half, lean] = LEAVES[n];
    const s = rnd(), side = rnd() * 2 - 1, full = Math.pow(Math.sin(Math.PI * Math.pow(s, 1.05)), 0.95) * half;
    if (rnd() > (full / half) * 0.9 + 0.1) continue;
    const dx = tip[0] - base[0], dy = tip[1] - base[1], l = Math.hypot(dx, dy), arch = 4 * s * (1 - s);
    const x = base[0] + dx * s + bow[0] * arch - (dy / l) * side * full;
    const y = base[1] + dy * s + bow[1] * arch * 0.5 + (dx / l) * side * full;
    const z = lean * s + 0.10 * Math.abs(side) * (full / half);
    const vein = Math.abs(((s * 7 - Math.abs(side) * 1.6) % 1 + 1) % 1 - 0.5) < 0.06 || Math.abs(side) < 0.035;
    const shade = (side * dx > 0 ? 1.0 : 0.58) * (vein ? 0.45 : 1) * (0.82 + 0.35 * Math.abs(side));
    out.push(x, y, z, 3.1 + n * 0.22 + s * 1.2, rnd(), shade, rnd(), 1);
  }
  return out;
}

function run() {
  const rnd = random(143), list = petals(rnd);
  const petal = petalMesh(26, 26, list.flat());
  const crimson = dust(cloud(list, phone ? 17000 : 24000, rnd), [4, 4, 2]);
  const green = dust(greens(phone ? 30000 : 40000, rnd), [4, 4]);
  const bell = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.6;
  const gold = dust(Array.from({ length: phone ? 10000 : 14000 }, () => [rnd(), rnd(), rnd(), rnd(), bell(), bell(), bell(), 0]).flat(), [4, 4]);
  const stars = dust(Array.from({ length: 230 * 4 }, rnd), [4]);

  const programs = {
    petal: program(GLSL.PETAL_VS, GLSL.PETAL_FS), pick: program(GLSL.PETAL_VS, GLSL.PICK_FS),
    shadow: program(GLSL.SHADOW_VS, GLSL.SHADOW_FS), cloud: program(GLSL.CLOUD_VS, GLSL.DUST_FS),
    leaf: program(GLSL.LEAF_VS, GLSL.DUST_FS), gold: program(GLSL.GOLD_VS, GLSL.DUST_FS),
    star: program(GLSL.STAR_VS, GLSL.STAR_FS), blur: program(GLSL.QUAD, GLSL.BLUR), final: program(GLSL.QUAD, GLSL.FINAL),
  };
  Object.values(programs).forEach(finish);
  const empty = gl.createVertexArray();
  const shadow = shadowMap(1024), picked = target(1, 1, true), words = sheetOfWords();
  const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));

  // ---- size
  let screen = null, small = null, shownW = 0, shownH = 0, quality = 1, tall = 1, aspect = 1;
  const FAR = 9, MIDDLE = -0.62;
  const eye = [0, MIDDLE, FAR];
  let camera;
  function resize() {
    const w0 = canvas.clientWidth || 1, h0 = canvas.clientHeight || 1;
    const ratio = Math.min(Math.max(devicePixelRatio || 1, 1.25), 2.5, Math.sqrt((phone ? 2.4e6 : 3.2e6) / (w0 * h0))) * quality;
    const w = Math.max(2, Math.round(w0 * ratio)), h = Math.max(2, Math.round(h0 * ratio));
    if (w === shownW && h === shownH) return;
    shownW = w; shownH = h; canvas.width = w; canvas.height = h; aspect = w / h;
    tall = Math.max(2.45, 1.50 / aspect) / FAR;
    if (screen) { [screen, ...small].forEach(discard); }
    screen = target(w, h, true, samples);
    small = [4, 4, 14, 14].map((d) => target(w / d, h / d));
  }
  // The camera sees one part of the picture when zoomed in.
  function lens(z, c) {
    const n = 4, f = 16, sx = z / (tall * aspect), sy = z / tall, ox = -(c[0] - 0.5) * 2 * z, oy = -(c[1] - 0.5) * 2 * z;
    const P = new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, -ox, -oy, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]);
    return multiply(P, move(-eye[0], -eye[1], -eye[2]));
  }
  const light = multiply(ortho(1.55, 1, 7), look([-1.7, 3.3, 2.5], [0, 0.05, 0.1]));

  // ---- time and view
  let time = frozen ?? (calm ? DONE : 0), last = 0, yaw = 0, pitch = 0, spin = 0, zoom = 1, center = [0.5, 0.5], goal = null, rest = 0;
  const pick = [0, 0, 0, 0]; let pickEnds = 0, hinted = false;
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  function view() {
    const idle = calm ? 0 : 0.20 * Math.sin((time - 6) * 0.32) * smooth(6, 10, time) * rest;
    const arrive = -0.5 * (1 - smooth(3, 10, time));
    return {
      uSpin: multiply(turnX(pitch), turnY(yaw + idle + arrive)),
      uHead: multiply(move(-0.02, -0.30, -0.10), turnX(0.66)),
    };
  }
  function hold() { const m = 0.5 / zoom; center = center.map((c) => Math.min(1 - m, Math.max(m, c))); }

  function draw() {
    camera = lens(zoom, center);
    const v = {
      ...view(), uTime: time, uView: camera, uLight: light, uEye: eye, uZoom: zoom, uCenter: center, uYaw: yaw,
      uScale: (shownH * zoom) / tall / 2, uRes: [shownW, shownH], uPick: pick, uWords: words, uShadow: shadow,
    };
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    if (time > 4.2) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.buffer); gl.viewport(0, 0, shadow.size, shadow.size);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      use(programs.shadow, v); rose();
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, screen.buffer); gl.viewport(0, 0, screen.w, screen.h);
    gl.clearColor(0.038, 0.017, 0.082, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST); grains(programs.star, stars, v); gl.enable(gl.DEPTH_TEST);
    if (time > 4.2) { gl.disable(gl.BLEND); use(programs.petal, v); rose(); gl.enable(gl.BLEND); }
    gl.depthMask(false);
    grains(programs.leaf, green, v);
    grains(programs.gold, gold, v);
    if (time < 7.4) grains(programs.cloud, crimson, v);
    gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, screen.buffer); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, screen.plain);
    gl.blitFramebuffer(0, 0, screen.w, screen.h, 0, 0, screen.w, screen.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    const [a, b, c, d] = small;
    full(programs.blur, a, { uTex: screen, uStep: [1.4 / a.w, 0], uCut: 0.55 });
    full(programs.blur, b, { uTex: a, uStep: [0, 1.4 / b.h], uCut: 0 });
    full(programs.blur, c, { uTex: b, uStep: [1.6 / c.w, 0], uCut: 0 });
    full(programs.blur, d, { uTex: c, uStep: [0, 1.6 / d.h], uCut: 0 });
    full(programs.final, null, { uTime: time, uTex: screen, uGlowA: b, uGlowB: d });
  }
  function rose() {
    gl.bindVertexArray(petal.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, petal.size, gl.UNSIGNED_SHORT, 0, petal.count);
  }
  function grains(prog, what, v) { use(prog, v); gl.bindVertexArray(what.vao); gl.drawArrays(gl.POINTS, 0, what.count); }

  let slow = 0, counted = -30, before = null, settled = false;
  function measure(dt) { // lower the resolution on slow phones, unless that does not help
    if (dt > 0.25 || settled || counted++ < 0) return;
    slow += dt;
    if (counted < 30) return;
    const average = slow / counted; slow = 0; counted = 0;
    if (before && average > before.average * 0.93) { quality = before.quality; settled = true; }
    else if (average > 1 / 46 && quality > 0.45) { before = { average, quality }; quality = Math.max(0.45, quality * 0.8); counted = -4; }
    else before = null;
  }
  function frame(now) {
    const dt = last ? Math.max(0, now - last) / 1000 : 0; last = now;
    measure(dt);
    time += dt < 0.25 ? dt : 0.04;
    if (!hands.size) { yaw += spin * dt; spin *= Math.exp(-dt * 2.2); pitch *= Math.exp(-dt * 0.8); }
    rest += ((zoom > 1.3 || hands.size ? 0 : 1) - rest) * Math.min(1, dt * 1.2);
    pick[3] += ((time < pickEnds ? 1 : 0) - pick[3]) * Math.min(1, dt * 8);
    if (goal) {
      const k = 1 - Math.exp(-dt * 7);
      zoom *= Math.pow(goal.zoom / zoom, k);
      center = center.map((c, i) => c + (goal.center[i] - c) * k); hold();
      if (Math.abs(Math.log(goal.zoom / zoom)) < 0.004) goal = null;
    }
    title.classList.toggle('on', time > 0.5 && time < TITLE_ENDS);
    if (time > pickEnds) label.classList.remove('on');
    if (!hinted && time > HINT) { say('', 'Tap a petal to see its language'); pickEnds = time + 5; pick[2] = 0; }
    resize(); draw();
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
      resize(); draw();
    });
  }

  // ---- touch: drag turns, pinch or double-tap comes closer, a tap names the language
  const hands = new Map();
  let grip = null, tapped = { at: 0, x: 0, y: 0 }, travelled = 0;
  const spot = (x, y) => { const b = canvas.getBoundingClientRect(); return [(x - b.left) / b.width, 1 - (y - b.top) / b.height]; };
  const under = (s) => s.map((v, i) => (v - 0.5) / zoom + center[i]);
  const keep = (s, q, z) => q.map((v, i) => v - (s[i] - 0.5) / z);
  function regrip() {
    const p = [...hands.values()];
    if (p.length < 2) { grip = null; return; }
    grip = { apart: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), zoom, q: under(spot((p[0].x + p[1].x) / 2, (p[0].y + p[1].y) / 2)) };
  }
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    hands.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (hands.size === 1) travelled = 0; else travelled = 99;
    spin = 0; if (hands.size === 2) goal = null;
    regrip();
  });
  canvas.addEventListener('pointermove', (e) => {
    const h = hands.get(e.pointerId);
    if (!h) return;
    const dx = e.clientX - h.x, dy = e.clientY - h.y;
    h.x = e.clientX; h.y = e.clientY; travelled += Math.abs(dx) + Math.abs(dy);
    if (grip) {
      const p = [...hands.values()], apart = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      zoom = Math.min(12, Math.max(1, grip.zoom * apart / Math.max(grip.apart, 1)));
      center = keep(spot((p[0].x + p[1].x) / 2, (p[0].y + p[1].y) / 2), grip.q, zoom); hold();
    } else if (zoom > 1.05) {
      goal = null;
      center = [center[0] - dx / canvas.clientWidth / zoom, center[1] + dy / canvas.clientHeight / zoom]; hold();
    } else {
      yaw += dx * 0.009; pitch = Math.max(-0.5, Math.min(0.6, pitch + dy * 0.004));
      spin = Math.max(-3, Math.min(3, spin * 0.6 + dx * 0.25));
    }
    redraw();
  });
  function release(e) {
    if (!hands.delete(e.pointerId)) return;
    regrip();
    if (e.type !== 'pointerup' || travelled > 14 || hands.size) return;
    const now = performance.now(), x = e.clientX, y = e.clientY;
    if (now - tapped.at < 320 && Math.hypot(x - tapped.x, y - tapped.y) < 36) {
      tapped.at = 0;
      const z = zoom > 1.5 ? 1 : 4.5, s = spot(x, y);
      goal = { zoom: z, center: z === 1 ? [0.5, 0.5] : keep(s, under(s), z) }; redraw();
    } else { tapped = { at: now, x, y }; name(x, y); }
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault(); goal = null;
    const s = spot(e.clientX, e.clientY), q = under(s);
    zoom = Math.min(12, Math.max(1, zoom * Math.exp(-e.deltaY * 0.0016)));
    center = keep(s, q, zoom); hold(); redraw();
  }, { passive: false });

  function say(phrase, note) {
    label.querySelector('b').textContent = phrase;
    label.querySelector('span').textContent = note;
    label.classList.add('on'); hinted = true;
  }
  // Draw the petals into a single pixel under the finger, and read the answer.
  function name(x, y) {
    if (time < 9 || !words.ready) return;
    const s = spot(x, y).map((v) => v * 2 - 1);
    const aim = new Float32Array([shownW, 0, 0, 0, 0, shownH, 0, 0, 0, 0, 1, 0, -s[0] * shownW, -s[1] * shownH, 0, 1]);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, picked.buffer); gl.viewport(0, 0, 1, 1);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    use(programs.pick, { ...view(), uTime: time, uView: multiply(aim, lens(zoom, center)), uLight: light, uEye: eye });
    rose();
    const a = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, a);
    if (!a[0] && !a[1] && !a[2] && !a[3]) return;
    const px = ((a[0] + a[1] / 255) / 255) * 2048, line = Math.floor(((a[2] + a[3] / 255) / 255) * LINES);
    let best = null, gap = 1e9;
    for (const place of PLACES) {
      if (place[1] !== line) continue;
      const away = Math.max(place[2] - px, px - place[2] - place[3], 0);
      if (away < gap) { gap = away; best = place; }
    }
    if (!best) return;
    const { text } = PHRASES[best[0]];
    say(text, PHRASES.filter((p) => p.text === text).map((p) => p.language).join(', '));
    pick[0] = (best[2] - 8) / 2048; pick[1] = line / LINES; pick[2] = (best[3] + 16) / 2048;
    pickEnds = time + 4; if (!moving) { pick[3] = 1; redraw(); }
  }

  addEventListener('resize', redraw);
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => location.reload());
  if (moving) requestAnimationFrame(frame);
  else { title.classList.toggle('on', frozen === null ? innerHeight > innerWidth : time > 0.5 && time < TITLE_ENDS); redraw(); }
  document.body.classList.add('ready');

  // ---- WebGL helpers
  function program(vs, fs) {
    const p = gl.createProgram();
    const shaders = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
      return s;
    });
    gl.linkProgram(p);
    return { p, shaders, uniforms: {} };
  }
  function finish({ p, shaders, uniforms }) {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(gl.getProgramInfoLog(p) + shaders.map((s) => gl.getShaderInfoLog(s)).join('\n'));
    }
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const u = gl.getActiveUniform(p, i); uniforms[u.name] = { at: gl.getUniformLocation(p, u.name), type: u.type }; }
  }
  function use(prog, values) {
    gl.useProgram(prog.p);
    let unit = 0;
    for (const key in prog.uniforms) {
      const { at, type } = prog.uniforms[key], v = values[key];
      if (type === gl.FLOAT) gl.uniform1f(at, v);
      else if (type === gl.FLOAT_VEC2) gl.uniform2fv(at, v);
      else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, v);
      else if (type === gl.FLOAT_VEC4) gl.uniform4fv(at, v);
      else if (type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(at, false, v);
      else { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v.texture); gl.uniform1i(at, unit++); }
    }
    gl.activeTexture(gl.TEXTURE0);
  }
  function full(prog, to, values) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.buffer : null);
    gl.viewport(0, 0, to ? to.w : canvas.width, to ? to.h : canvas.height);
    use(prog, values); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function target(width, height, deep, many) {
    const w = Math.max(1, Math.round(width)), h = Math.max(1, Math.round(height));
    const texture = gl.createTexture(), plain = gl.createFramebuffer(), extra = [];
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, plain);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    let buffer = plain;
    const store = (format, at) => {
      const r = gl.createRenderbuffer(); extra.push(r);
      gl.bindRenderbuffer(gl.RENDERBUFFER, r);
      if (many) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, many, format, w, h); else gl.renderbufferStorage(gl.RENDERBUFFER, format, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r);
    };
    if (many) { buffer = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, buffer); store(gl.RGBA8, gl.COLOR_ATTACHMENT0); }
    if (deep) store(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT);
    return { texture, buffer, plain, extra, w, h };
  }
  function discard(t) {
    gl.deleteTexture(t.texture); gl.deleteFramebuffer(t.plain);
    if (t.buffer !== t.plain) gl.deleteFramebuffer(t.buffer);
    t.extra.forEach((r) => gl.deleteRenderbuffer(r));
  }
  function shadowMap(size) {
    const texture = gl.createTexture(), buffer = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    return { texture, buffer, size };
  }
  function sheetOfWords() { // blank until the picture has arrived
    const sheet = { texture: gl.createTexture(), ready: false };
    gl.bindTexture(gl.TEXTURE_2D, sheet.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    const image = new Image();
    image.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, sheet.texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
      if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(sharp.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      sheet.ready = true; document.body.classList.add('worded'); redraw();
    };
    image.src = new URL('./words.webp?v=1', import.meta.url).href;
    return sheet;
  }
  function attributes(sizes, first, divisor) {
    const stride = sizes.reduce((a, b) => a + b) * 4; let at = 0;
    sizes.forEach((n, i) => {
      gl.enableVertexAttribArray(first + i);
      gl.vertexAttribPointer(first + i, n, gl.FLOAT, false, stride, at);
      gl.vertexAttribDivisor(first + i, divisor); at += n * 4;
    });
    return stride / 4;
  }
  function dust(data, sizes) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    return { vao, count: data.length / attributes(sizes, 0, 0) };
  }
  function petalMesh(across, along, data) {
    const points = [], index = [];
    for (let j = 0; j <= along; j++) for (let i = 0; i <= across; i++) points.push((i / across) * 2 - 1, j / along);
    for (let j = 0; j < along; j++) for (let i = 0; i < across; i++) { const a = j * (across + 1) + i, b = a + across + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW); attributes([2], 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); attributes([4], 1, 1);
    return { vao, size: index.length, count: data.length / 4 };
  }
}

// ---- matrices, stored column by column
function multiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
function move(x, y, z) { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]); }
function turnY(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); }
function turnX(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); }
function ortho(s, n, f) { return new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, 2 / (n - f), 0, 0, 0, (f + n) / (n - f), 1]); }
function look(from, to) {
  const unit = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const z = unit(from.map((v, i) => v - to[i])), x = unit(cross([0, 1, 0], z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, from), -dot(y, from), -dot(z, from), 1]);
}

if (gl) run(); else document.body.classList.add('unsupported');
