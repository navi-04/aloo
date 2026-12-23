import * as GLSL from './shaders.js?v=3';
import { field, pack, random } from './garden.js?v=3';

const canvas = document.querySelector('#lake');
const replay = document.querySelector('#replay');
const intro = document.querySelector('#intro');
const nav = document.querySelector('nav');
const query = new URLSearchParams(location.search);
// ?t=20 shows one frozen moment. Handy for wallpapers and for testing.
const frozen = query.has('t') ? Math.max(0, Number(query.get('t')) || 0) : null;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const AWAKE = 30; // seconds after which every flower is open
const phone = matchMedia('(pointer: coarse)').matches;

// A tap that comes before everything is ready is remembered.
let asked = false;
intro.addEventListener('click', () => { asked = true; });

const gl = canvas.getContext('webgl2', {
  alpha: false, antialias: false, powerPreference: 'high-performance',
});
// Two frames later the message is on screen, and the heavy work can begin.
if (gl) requestAnimationFrame(() => requestAnimationFrame(run));
else document.body.classList.add('unsupported');

function run() {
  const hdr = (gl.getExtension('EXT_color_buffer_float')
            || gl.getExtension('EXT_color_buffer_half_float')) && canDrawHalfFloat();

  // Start all programs first and check them after: phones build them side by side.
  const programs = {
    sky: program(GLSL.QUAD, GLSL.SKY), land: program(GLSL.QUAD, GLSL.LAND),
    ice: program(GLSL.QUAD, GLSL.ICE),
    scene: program(GLSL.QUAD, GLSL.SCENE), petal: program(GLSL.PETAL_VS, GLSL.PETAL_FS),
    glow: program(GLSL.GLOW_VS, GLSL.GLOW_FS), snow: program(GLSL.SNOW_VS, GLSL.SNOW_FS),
    blur: program(GLSL.QUAD, GLSL.BLUR), final: program(GLSL.QUAD, GLSL.FINAL),
  };
  Object.values(programs).forEach(finish);

  // ---- geometry
  const empty = gl.createVertexArray();
  const tiny = petalMesh(2, 4), far = petalMesh(4, 7), near = petalMesh(10, 18);
  const glow = { vao: gl.createVertexArray(), data: gl.createBuffer(), count: 0 };
  gl.bindVertexArray(glow.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, glow.data);
  attribute(1, 4, 16, 0, 1);

  const snow = { vao: gl.createVertexArray(), count: phone ? 300 : 420 };
  const rnd = random(7);
  gl.bindVertexArray(snow.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({ length: snow.count * 4 }, rnd), gl.STATIC_DRAW);
  attribute(0, 4, 16, 0, 0);

  const flowers = field();
  let planted = [];

  // ---- view
  const view = { uTime: 0, uT: 1, uAspect: 1, uShift: 0, uCam: 0, uRes: [1, 1] };
  let targets = null, baked = null, quality = 1, top = 1, cssW = 0, cssH = 0, sharp = 1;
  const ground = { uWide: 1, uDeep: 1 };
  const landTop = 0.36;
  const tap = [0, 0, -99];
  let time = frozen ?? (calm ? AWAKE : 0), last = 0, lean = 0, leanTo = 0;
  let playing = false; // the first screen starts it

  // Phones get sharp but modest pictures. Ordinary screens are drawn a little
  // larger than they are where possible, which smooths the petal edges.
  function resize() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    if (w !== cssW || h !== cssH) { cssW = w; cssH = h; arrange(); }
    const ratio = sharp * quality;
    const pw = Math.max(2, Math.round(w * ratio)), ph = Math.max(2, Math.round(h * ratio));
    if (targets && canvas.width === pw && canvas.height === ph) return;
    canvas.width = pw; canvas.height = ph;
    view.uRes = [pw, ph];
    if (targets) Object.values(targets).forEach(discard);
    targets = {
      sky: target(pw * 0.4, ph * 0.2 * (1 + view.uShift) + 60, true),
      scene: target(pw, ph, true),
      a1: target(pw / 4, ph / 4, true), a2: target(pw / 4, ph / 4, true),
      b1: target(pw / 12, ph / 12, true), b2: target(pw / 12, ph / 12, true),
    };
  }

  // Frame the picture for this window, and draw what never moves: land and ice.
  function arrange() {
    const a = cssW / cssH, budget = phone ? 1.6e6 : 3.2e6;
    sharp = Math.min(Math.max(devicePixelRatio || 1, 1.5), 2, Math.sqrt(budget / (cssW * cssH)));
    view.uAspect = a;
    // On a tall phone the big flower spans most of the width.
    view.uT = a > 1 ? 0.56 : Math.max(0.56, 0.35 / a);
    view.uShift = a > 1 ? 0.38 : 0.26 + 0.18 * Math.min(1, Math.max(0, (a - 0.5) / 0.4));
    top = (1 + Math.abs(view.uShift)) * view.uT;
    ground.uDeep = top;
    ground.uWide = view.uT * a + (0.24 * top) / 1.2;

    const w = Math.round(cssW * sharp), h = Math.round(cssH * sharp);
    view.uRes = [w, h];
    if (baked) Object.values(baked).forEach(discard);
    const iceW = (w * ground.uWide) / (view.uT * a), iceH = (h * (1 + view.uShift)) / 2;
    baked = {
      land: target(w, (landTop / view.uT) * h * 0.5, false),
      crack: target(iceW, iceH, false), skin: target(iceW / 2, iceH / 2, false),
    };
    gl.disable(gl.BLEND);
    full(programs.land, baked.land, { uLandTop: landTop });
    full(programs.ice, baked.crack, { ...ground, uPart: 0 });
    full(programs.ice, baked.skin, { ...ground, uPart: 1 });
    canvas.width = 0; // so the moving layers are made anew as well
    upload();
  }

  function upload() {
    const packed = pack(flowers.concat(planted), view.uT * view.uAspect);
    for (const [mesh, data, size] of [[tiny, packed.tiny, 10], [far, packed.far, 10], [near, packed.near, 10], [glow, packed.glow, 4]]) {
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.data);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      mesh.count = data.length / size;
    }
  }

  function draw() {
    view.uTime = time;
    view.uCam = lean + 0.05 * Math.sin(time * 0.21); // a slow drift of the head
    const t = targets;
    gl.disable(gl.BLEND);
    full(programs.sky, t.sky, { uTop: top });
    full(programs.scene, t.scene, { uSky: t.sky, uLand: baked.land, uCrack: baked.crack, uSkin: baked.skin,
      ...ground, uTop: top, uLandTop: landTop, uTap: tap });

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const uMirror of [-1, 1]) {
      use(programs.petal, { uMirror });
      for (const mesh of [tiny, far, near]) {
        gl.bindVertexArray(mesh.vao);
        gl.drawElementsInstanced(gl.TRIANGLES, mesh.size, gl.UNSIGNED_SHORT, 0, mesh.count);
      }
      use(programs.glow, { uMirror });
      gl.bindVertexArray(glow.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, glow.count);
    }
    use(programs.snow, {});
    gl.bindVertexArray(snow.vao);
    gl.drawArrays(gl.POINTS, 0, snow.count);
    gl.disable(gl.BLEND);

    full(programs.blur, t.a1, { uTex: t.scene, uStep: [1.4 / t.a1.w, 0], uCut: 0.62 });
    full(programs.blur, t.a2, { uTex: t.a1, uStep: [0, 1.4 / t.a1.h], uCut: 0 });
    full(programs.blur, t.b1, { uTex: t.a2, uStep: [1.6 / t.b1.w, 0], uCut: 0 });
    full(programs.blur, t.b2, { uTex: t.b1, uStep: [0, 1.6 / t.b1.h], uCut: 0 });
    full(programs.final, null, { uTex: t.scene, uGlowA: t.a2, uGlowB: t.b2 });
  }

  // ---- clock: stops with the tab, and lowers the resolution on slow devices
  let slow = 0, counted = -4, before = 0, settled = false;
  function measure(dt) {
    if (dt > 0.25 || settled) return;
    if (counted++ < 0) return; // let things calm down after a change
    slow += dt;
    if (counted < 24) return;
    const average = slow / counted;
    slow = 0; counted = 0;
    if (before && average > before.average * 0.93) { // it did not help, so undo it
      quality = before.quality; settled = true;
    } else if (average > 1 / 48 && quality > 0.45) {
      before = { average, quality }; counted = -4;
      quality = Math.max(0.45, quality * Math.max(0.6, Math.min(0.85, Math.sqrt(1 / 58 / average))));
    } else before = 0;
  }
  function frame(now) {
    if (!playing) return;
    const dt = last ? Math.max(0, now - last) / 1000 : 0;
    last = now;
    measure(dt);
    resize();
    time += dt < 0.25 ? dt : 0.05;
    lean += (leanTo - lean) * Math.min(1, dt * 1.8);
    draw();
    if (time > 19 && nav.hidden) nav.hidden = false; // once the whole lake is open
    requestAnimationFrame(frame);
  }
  function still() { resize(); draw(); }

  // Behind the message, try the heaviest moment for a second or so. That way
  // the right resolution is known before the lake is shown.
  function rehearse() {
    let first = 0, previous = 0;
    const step = (now) => {
      if (playing) return;
      first ||= now;
      if (previous) measure((now - previous) / 1000);
      previous = now;
      time = AWAKE;
      if (now - first < 1800) { still(); requestAnimationFrame(step); } else { time = 0; still(); }
    };
    requestAnimationFrame(step);
  }

  // ---- hands
  replay.addEventListener('click', () => {
    planted = []; tap[2] = -99; time = 0; last = 0;
    nav.hidden = true;
    resize(); upload();
    if (!playing) { playing = true; requestAnimationFrame(frame); }
  });
  let held = null; // a finger on the ice, dragging the view sideways
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') held = { x: e.clientX, lean: leanTo };
  });
  canvas.addEventListener('pointermove', (e) => {
    const across = e.clientX / innerWidth;
    if (e.pointerType === 'mouse') leanTo = (across - 0.5) * 0.36;
    else if (held) leanTo = Math.max(-0.18, Math.min(0.18, held.lean - (across - held.x / innerWidth) * 0.5));
  });
  for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => { held = null; });
  canvas.addEventListener('click', (e) => {
    const box = canvas.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 2 - 1;
    const y = 1 - ((e.clientY - box.top) / box.height) * 2;
    const down = (view.uShift - y) * view.uT;
    if (down <= 0.045) return;
    const z = 1.2 / down, gx = view.uCam + x * view.uT * view.uAspect * z;
    if (playing) { tap[0] = gx; tap[1] = z; tap[2] = time; }
    const taken = flowers.concat(planted).some((f) =>
      f.start < time && Math.hypot(f.x - gx, f.z - z) < f.scale * 0.55);
    if (taken) return;
    const fits = z * view.uT * view.uAspect * 0.42; // never wider than the screen
    planted.push({ x: gx, z, scale: Math.min(0.34 + 0.2 * Math.random(), fits), start: time + (playing ? 0.2 : -20), seed: Math.random() });
    if (planted.length > 40) planted.shift();
    upload();
    if (!playing) draw();
  });
  addEventListener('resize', () => { if (!playing) still(); });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); playing = false; });
  canvas.addEventListener('webglcontextrestored', () => location.reload());

  still(); // builds everything now, so the tap opens without a pause
  document.body.classList.add('ready');
  function enter() {
    canvas.inert = false;
    if (!calm && frozen === null) {
      playing = true; time = 0; last = 0;
      requestAnimationFrame(frame);
    } else nav.hidden = false;
  }
  function open() {
    if (intro.classList.contains('gone')) return;
    intro.classList.add('gone');
    setTimeout(() => { intro.hidden = true; }, calm ? 0 : 1100);
    enter();
  }
  if (frozen !== null) { intro.hidden = true; enter(); }
  else {
    intro.addEventListener('click', open);
    if (asked) open(); else if (!calm) rehearse();
  }

  // ---- small WebGL helpers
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
    for (let i = 0; i < n; i++) {
      const { name } = gl.getActiveUniform(p, i);
      uniforms[name] = gl.getUniformLocation(p, name);
    }
  }
  function canDrawHalfFloat() {
    const t = gl.createTexture(), b = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, 4, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, b);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.deleteTexture(t); gl.deleteFramebuffer(b);
    return ok;
  }
  function use(prog, values) {
    gl.useProgram(prog.p);
    let unit = 0;
    for (const [name, value] of Object.entries({ ...view, ...values })) {
      const at = prog.uniforms[name];
      if (!at) continue;
      if (value.texture) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, value.texture);
        gl.uniform1i(at, unit++);
      } else if (value.length === 2) gl.uniform2fv(at, value);
      else if (value.length === 3) gl.uniform3fv(at, value);
      else gl.uniform1f(at, value);
    }
  }
  function full(prog, to, values) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.buffer : null);
    gl.viewport(0, 0, to ? to.w : canvas.width, to ? to.h : canvas.height);
    use(prog, values);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function target(width, height, bright) {
    const w = Math.max(1, Math.round(width)), h = Math.max(1, Math.round(height));
    const texture = gl.createTexture(), buffer = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, bright && hdr ? gl.RGBA16F : gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { texture, buffer, w, h };
  }
  function discard(t) { gl.deleteTexture(t.texture); gl.deleteFramebuffer(t.buffer); }
  function attribute(at, size, stride, offset, divisor) {
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride, offset);
    gl.vertexAttribDivisor(at, divisor);
  }
  function petalMesh(across, along) {
    const points = [], index = [];
    for (let j = 0; j <= along; j++) {
      for (let i = 0; i <= across; i++) points.push((i / across) * 2 - 1, j / along);
    }
    for (let j = 0; j < along; j++) {
      for (let i = 0; i < across; i++) {
        const a = j * (across + 1) + i, b = a + across + 1;
        index.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const vao = gl.createVertexArray(), data = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
    attribute(0, 2, 8, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, data);
    attribute(1, 4, 40, 0, 1); attribute(2, 4, 40, 16, 1); attribute(3, 2, 40, 32, 1);
    return { vao, data, size: index.length, count: 0 };
  }
}
