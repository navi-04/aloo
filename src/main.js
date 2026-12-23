import * as GLSL from './shaders.js';
import { field, pack, random } from './garden.js';

const canvas = document.querySelector('#lake');
const replay = document.querySelector('#replay');
const intro = document.querySelector('#intro');
const query = new URLSearchParams(location.search);
// ?t=20 shows one frozen moment. Handy for wallpapers and for testing.
const frozen = query.has('t') ? Math.max(0, Number(query.get('t')) || 0) : null;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const AWAKE = 30; // seconds after which every flower is open

const gl = canvas.getContext('webgl2', {
  alpha: false, antialias: false, powerPreference: 'high-performance',
});
if (gl) run(); else document.body.classList.add('unsupported');

function run() {
  const hdr = gl.getExtension('EXT_color_buffer_float')
           || gl.getExtension('EXT_color_buffer_half_float');

  const programs = {
    sky: program(GLSL.QUAD, GLSL.SKY), land: program(GLSL.QUAD, GLSL.LAND),
    scene: program(GLSL.QUAD, GLSL.SCENE), petal: program(GLSL.PETAL_VS, GLSL.PETAL_FS),
    glow: program(GLSL.GLOW_VS, GLSL.GLOW_FS), snow: program(GLSL.SNOW_VS, GLSL.SNOW_FS),
    blur: program(GLSL.QUAD, GLSL.BLUR), final: program(GLSL.QUAD, GLSL.FINAL),
  };

  // ---- geometry
  const empty = gl.createVertexArray();
  const tiny = petalMesh(2, 4), far = petalMesh(4, 7), near = petalMesh(10, 18);
  const glow = { vao: gl.createVertexArray(), data: gl.createBuffer(), count: 0 };
  gl.bindVertexArray(glow.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, glow.data);
  attribute(1, 4, 16, 0, 1);

  const snow = { vao: gl.createVertexArray(), count: 420 };
  const rnd = random(7);
  gl.bindVertexArray(snow.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({ length: snow.count * 4 }, rnd), gl.STATIC_DRAW);
  attribute(0, 4, 16, 0, 0);

  const flowers = field();
  let planted = [];

  // ---- view
  const view = { uTime: 0, uT: 1, uAspect: 1, uShift: 0, uCam: 0, uRes: [1, 1] };
  let targets = null, quality = 1, top = 1;
  const landTop = 0.36;
  const tap = [0, 0, -99];
  let time = frozen ?? (calm ? AWAKE : 0), last = 0, lean = 0, leanTo = 0;
  let playing = false; // the first screen starts it

  // Draws a little larger than the screen where it can: that smooths the petal edges.
  function resize() {
    const cssW = canvas.clientWidth || 1, cssH = canvas.clientHeight || 1;
    const ratio = Math.min(Math.max(devicePixelRatio || 1, 1.5), 2, Math.sqrt(3.2e6 / (cssW * cssH))) * quality;
    const w = Math.max(2, Math.round(cssW * ratio)), h = Math.max(2, Math.round(cssH * ratio));
    if (targets && canvas.width === w && canvas.height === h) return;
    canvas.width = w; canvas.height = h;

    const a = w / h;
    view.uAspect = a;
    view.uT = Math.max(a > 1 ? 0.56 : 0.65, 0.5 / a);
    view.uShift = a > 1 ? 0.38 : a < 0.7 ? 0.34 : 0.44;
    view.uRes = [w, h];
    top = (1 + Math.abs(view.uShift)) * view.uT;

    if (targets) Object.values(targets).forEach(discard);
    const landH = Math.round((landTop / view.uT) * h * 0.5);
    targets = {
      sky: target(w * 0.4, h * 0.4 * (1 + view.uShift) * 0.5 + 60, true),
      land: target(w, landH, false),
      scene: target(w, h, true),
      a1: target(w / 4, h / 4, true), a2: target(w / 4, h / 4, true),
      b1: target(w / 12, h / 12, true), b2: target(w / 12, h / 12, true),
    };
    gl.disable(gl.BLEND);
    full(programs.land, targets.land, { uLandTop: landTop });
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
    view.uCam = lean;
    const t = targets;
    gl.disable(gl.BLEND);
    full(programs.sky, t.sky, { uTop: top });
    full(programs.scene, t.scene, { uSky: t.sky, uLand: t.land, uTop: top, uLandTop: landTop, uTap: tap });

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
  let slow = 0, counted = 0, before = 0, settled = false;
  function adapt(average) {
    if (settled) return;
    if (before && average > before * 0.93) { // fewer pixels did not help, so take them back
      quality /= 0.8; settled = true;
    } else if (average > 1 / 48 && quality > 0.45) { before = average; quality *= 0.8; }
    else before = 0;
  }
  function frame(now) {
    const dt = last ? (now - last) / 1000 : 0;
    last = now;
    resize();
    if (dt < 0.25) {
      time += dt;
      lean += (leanTo - lean) * Math.min(1, dt * 1.8);
      slow += dt; counted++;
      if (counted === 45) {
        adapt(slow / counted);
        slow = counted = 0;
      }
    } else time += 0.05;
    draw();
    if (playing) requestAnimationFrame(frame);
  }
  function still() { resize(); draw(); }

  // ---- hands
  replay.addEventListener('click', () => {
    planted = []; tap[2] = -99; time = 0; last = 0;
    resize(); upload();
    if (!playing) { playing = true; requestAnimationFrame(frame); }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') leanTo = (e.clientX / innerWidth - 0.5) * 0.36;
  });
  canvas.addEventListener('click', (e) => {
    const box = canvas.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 2 - 1;
    const y = 1 - ((e.clientY - box.top) / box.height) * 2;
    const down = (view.uShift - y) * view.uT;
    if (down <= 0.045) return;
    const z = 1.2 / down, gx = lean + x * view.uT * view.uAspect * z;
    if (playing) { tap[0] = gx; tap[1] = z; tap[2] = time; }
    const taken = flowers.concat(planted).some((f) =>
      f.start < time && Math.hypot(f.x - gx, f.z - z) < f.scale * 0.55);
    if (taken) return;
    planted.push({ x: gx, z, scale: 0.34 + 0.2 * Math.random(), start: time + (playing ? 0.2 : -20), seed: Math.random() });
    if (planted.length > 40) planted.shift();
    upload();
    if (!playing) draw();
  });
  addEventListener('resize', () => { if (!playing) still(); });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); playing = false; });
  canvas.addEventListener('webglcontextrestored', () => location.reload());

  still(); // builds everything now, so the click opens without a pause
  document.body.classList.add('ready');
  const reveal = () => { intro.hidden = true; };
  function open() {
    if (intro.classList.contains('gone')) return;
    intro.classList.add('gone');
    setTimeout(reveal, calm ? 0 : 1100);
    canvas.inert = false;
    replay.parentElement.hidden = false;
    if (!calm) { playing = true; last = 0; requestAnimationFrame(frame); }
  }
  intro.addEventListener('click', open);
  if (frozen !== null) {
    reveal();
    canvas.inert = false;
    replay.parentElement.hidden = false;
  }

  // ---- small WebGL helpers
  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        throw new Error(gl.getShaderInfoLog(s));
      }
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(gl.getProgramInfoLog(p));
    }
    const uniforms = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const { name } = gl.getActiveUniform(p, i);
      uniforms[name] = gl.getUniformLocation(p, name);
    }
    return { p, uniforms };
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
