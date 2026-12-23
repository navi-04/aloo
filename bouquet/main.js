import { PARTS, QUAD, CELLS, LETTERS } from './shaders.js?v=1';
import { bouquet, FIRST } from './flowers.js?v=1';

// What each material is written with. The number is its place in the shaders.
const WORDS = ['', 'lily & bloom ', 'rose ', 'paper ', 'morpho & fly ', 'leaf ', 'aloo '];
const CLOSE = 7.5;      // zoom of the opening close-up
const PULL = [1.9, 6.6]; // seconds: the view moves back to show everything
const DONE = 40;

const canvas = document.querySelector('#flowers');
const query = new URLSearchParams(location.search);
const frozen = query.has('t') ? Math.max(0, Number(query.get('t')) || 0) : null; // ?t=12 holds one moment
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
if (gl) run(); else document.body.classList.add('unsupported');

function run() {
  const parts = bouquet();
  const meshes = {
    paper: mesh(150, 26, parts.paper), tepals: mesh(8, 16, parts.tepals), roses: mesh(9, 9, parts.roses),
    strands: mesh(8, 14, parts.strands), wings: mesh(14, 8, parts.wings),
  };
  const programs = { cells: program(QUAD, CELLS), letters: program(QUAD, LETTERS) };
  for (const name in PARTS) {
    programs[name] = program(...PARTS[name].color);
    programs[name + '-shadow'] = program(...PARTS[name].shadow);
  }
  Object.values(programs).forEach(finish);
  const empty = gl.createVertexArray();
  const { font, words, counts } = alphabet();
  const shadow = shadowMap(1024);

  // ---- size: letters are whole pixels, so they stay crisp
  let grid = [1, 1], cell = [7, 12], block = [3, 5], small = null, cells = null, shownW = 0, shownH = 0, shownBlock = 0;
  let camera, eye;
  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 3);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (w === shownW && h === shownH && shownBlock === block[0]) return;
    shownW = w; shownH = h; shownBlock = block[0];
    canvas.width = w; canvas.height = h;
    const tall = Math.max(7, Math.round(Math.min(h / 170, (w / 225) * 1.72)));
    cell = [Math.max(4, Math.round(tall * 0.58)), tall];
    grid = [Math.ceil(w / cell[0]), Math.ceil(h / cell[1])];
    for (const t of [small, cells]) if (t) { gl.deleteTexture(t.texture); gl.deleteFramebuffer(t.buffer); if (t.depth) gl.deleteRenderbuffer(t.depth); }
    small = target(grid[0] * block[0], grid[1] * block[1], true);
    cells = target(grid[0], grid[1], false);
    const aspect = (grid[0] * cell[0]) / (grid[1] * cell[1]), far = 7;
    const ty = Math.max(1.72, 1.50 / aspect) / far;
    eye = [0, 0.15, far];
    camera = multiply(perspective(ty, aspect, 1, 20), look(eye, [0, -0.36, 0]));
  }
  const light = multiply(ortho(2.3, 0.5, 9), look([-2.0, 3.0, 3.6], [0, -0.35, 0]));

  // ---- where we look
  let time = frozen ?? (calm ? DONE : 0), last = 0, guided = frozen === null && !calm;
  let yaw = 0, pitch = 0, spin = 0, zoom = 1, center = [0.5, 0.5], goal = null, rest = 0;
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  function model() {
    const idle = calm ? 0 : 0.42 * Math.sin((time - PULL[1]) * 0.30) * smooth(PULL[1], PULL[1] + 4, time) * rest;
    const arrive = -0.6 * (1 - smooth(PULL[0], PULL[1] + 0.8, time));
    return multiply(turnX(pitch + 0.04), turnY(yaw + idle + arrive));
  }
  function hold() { // keep the picture inside the window
    const m = 0.5 / zoom;
    center = center.map((c) => Math.min(1 - m, Math.max(m, c)));
  }

  function draw() {
    const M = model();
    if (guided) {
      const k = smooth(PULL[0], PULL[1], time);
      zoom = Math.exp(Math.log(CLOSE) * (1 - k));
      const p = apply(multiply(camera, M), [FIRST[0], FIRST[1] + 0.01, FIRST[2] + 0.05]);
      const at = [p[0] / p[3] * 0.5 + 0.5, p[1] / p[3] * 0.5 + 0.5];
      center = at.map((v) => v + (0.5 - v) * smooth(1 / CLOSE, 1, 1 / zoom));
      hold();
      if (time > PULL[1]) guided = false;
    }
    // the butterfly comes last, and circles near the top right
    const t = time, near = smooth(6.2, 9.6, t);
    const fly = [
      0.98 + (1 - near) * 1.6 + 0.09 * Math.sin(t * 0.63) + 0.05 * Math.sin(t * 1.7),
      0.98 + (1 - near) * 0.9 + 0.09 * Math.sin(t * 0.87 + 1) + 0.03 * Math.sin(t * 3.1),
      0.45 + 0.12 * Math.sin(t * 0.5),
    ];
    const beat = Math.sin(t * 9) * 0.5 + 0.5, glide = smooth(0.2, 0.8, Math.sin(t * 0.7) * 0.5 + 0.5) * near;
    const values = {
      uCamera: camera, uModel: M, uLight: light, uEye: eye, uTime: time,
      uFlap: calm ? 0.35 : 0.12 + (1.05 - 0.45 * glide) * beat,
      uFly: fly, uFlyTurn: wingTurn(0.55 + 0.15 * Math.sin(t * 0.6), -0.55, 0.25 * Math.sin(t * 0.4)),
    };
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.buffer);
    gl.viewport(0, 0, shadow.size, shadow.size);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    for (const name in meshes) parade(name, programs[name + '-shadow'], values);
    gl.bindFramebuffer(gl.FRAMEBUFFER, small.buffer);
    gl.viewport(0, 0, small.w, small.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    for (const name in meshes) parade(name, programs[name], { ...values, uShadow: shadow });
    gl.disable(gl.DEPTH_TEST);

    full(programs.cells, cells, { uTex: small, uBlock: block });
    gl.bindTexture(gl.TEXTURE_2D, cells.texture);
    gl.generateMipmap(gl.TEXTURE_2D);
    full(programs.letters, null, {
      uCells: cells, uWords: words, uFont: font, uCount: counts, uGrid: grid,
      uSize: [grid[0] * cell[0], grid[1] * cell[1]], uZoom: zoom, uCenter: center, uFade: smooth(0, 0.5, time + 0.05),
    });
  }
  function parade(name, prog, values) { // the butterfly does not turn with the bouquet
    use(prog, name === 'wings' ? { ...values, uModel: IDENTITY } : values);
    gl.bindVertexArray(meshes[name].vao);
    gl.drawElementsInstanced(gl.TRIANGLES, meshes[name].size, gl.UNSIGNED_SHORT, 0, meshes[name].count);
  }

  let slow = 0, counted = -20;
  function frame(now) {
    const dt = last ? Math.max(0, now - last) / 1000 : 0; last = now;
    if (dt < 0.25 && ++counted > 0) {
      slow += dt;
      if (counted === 40) { if (slow / 40 > 1 / 40) block = [2, 3]; slow = counted = 0; }
    }
    time += dt < 0.25 ? dt : 0.04;
    if (!hands.size) {
      yaw += spin * dt; spin *= Math.exp(-dt * 2.2);
      pitch *= Math.exp(-dt * 0.8);
    }
    // stand still while someone reads the letters or holds the flowers
    const calmNow = zoom > 1.3 || hands.size ? 0 : 1;
    rest += (calmNow - rest) * Math.min(1, dt * 1.2);
    if (goal) {
      const k = 1 - Math.exp(-dt * 7);
      zoom *= Math.pow(goal.zoom / zoom, k);
      center = center.map((c, i) => c + (goal.center[i] - c) * k);
      hold();
      if (Math.abs(Math.log(goal.zoom / zoom)) < 0.004) goal = null;
    }
    resize(); draw();
    requestAnimationFrame(frame);
  }
  const moving = frozen === null && !calm;
  let asked = false;
  function redraw() { // for the still versions
    if (moving || asked) return;
    asked = true;
    requestAnimationFrame(() => {
      asked = false;
      if (goal) { zoom = goal.zoom; center = goal.center; goal = null; hold(); }
      resize(); draw();
    });
  }

  // ---- hands: drag turns, pinch or double-tap zooms, drag moves while zoomed
  const hands = new Map();
  let grip = null, tapped = { at: 0, x: 0, y: 0 }, travelled = 0;
  const spot = (x, y) => { // window position to picture position, 0..1
    const b = canvas.getBoundingClientRect();
    return [(x - b.left) / b.width, 1 - (y - b.top) / b.height];
  };
  const under = (s) => s.map((v, i) => (v - 0.5) / zoom + center[i]);
  const keep = (s, q, z) => q.map((v, i) => v - (s[i] - 0.5) / z); // the centre that keeps q under s
  function regrip() {
    const p = [...hands.values()];
    if (p.length < 2) { grip = null; return; }
    const s = spot((p[0].x + p[1].x) / 2, (p[0].y + p[1].y) / 2);
    grip = { apart: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), zoom, q: under(s) };
  }
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    hands.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (hands.size === 1) travelled = 0;
    spin = 0; if (hands.size === 2) { guided = false; goal = null; }
    regrip();
  });
  canvas.addEventListener('pointermove', (e) => {
    const h = hands.get(e.pointerId);
    if (!h) return;
    const dx = e.clientX - h.x, dy = e.clientY - h.y;
    h.x = e.clientX; h.y = e.clientY; travelled += Math.abs(dx) + Math.abs(dy);
    if (grip) {
      const p = [...hands.values()];
      const apart = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      zoom = Math.min(14, Math.max(1, grip.zoom * apart / Math.max(grip.apart, 1)));
      center = keep(spot((p[0].x + p[1].x) / 2, (p[0].y + p[1].y) / 2), grip.q, zoom); hold();
    } else if (zoom > 1.05 && !guided) {
      goal = null;
      center = [center[0] - dx / canvas.clientWidth / zoom, center[1] + dy / canvas.clientHeight / zoom]; hold();
    } else {
      yaw += dx * 0.009; pitch = Math.max(-0.35, Math.min(0.5, pitch + dy * 0.004));
      spin = Math.max(-3, Math.min(3, spin * 0.6 + dx * 0.25));
    }
    redraw();
  });
  function release(e) {
    if (!hands.delete(e.pointerId)) return;
    regrip();
    if (e.type !== 'pointerup' || travelled > 14 || hands.size) return;
    const now = performance.now();
    if (now - tapped.at < 320 && Math.hypot(e.clientX - tapped.x, e.clientY - tapped.y) < 36) {
      tapped.at = 0; zoomAt(e.clientX, e.clientY, zoom > 1.5 ? 1 : 6);
    } else tapped = { at: now, x: e.clientX, y: e.clientY };
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  function zoomAt(x, y, z) {
    guided = false;
    const s = spot(x, y);
    goal = { zoom: z, center: z === 1 ? [0.5, 0.5] : keep(s, under(s), z) };
    redraw();
  }
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault(); guided = false; goal = null;
    const s = spot(e.clientX, e.clientY), q = under(s);
    zoom = Math.min(14, Math.max(1, zoom * Math.exp(-e.deltaY * 0.0016)));
    center = keep(s, q, zoom); hold(); redraw();
  }, { passive: false });
  addEventListener('resize', redraw);
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => location.reload());

  if (moving) requestAnimationFrame(frame); else redraw();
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
    for (let i = 0; i < n; i++) {
      const u = gl.getActiveUniform(p, i), name = u.name.replace('[0]', '');
      uniforms[name] = { at: gl.getUniformLocation(p, u.name), type: u.type };
    }
  }
  function use(prog, values) {
    gl.useProgram(prog.p);
    let unit = 0;
    for (const name in prog.uniforms) {
      const { at, type } = prog.uniforms[name], v = values[name];
      if (type === gl.FLOAT) { if (v.length) gl.uniform1fv(at, v); else gl.uniform1f(at, v); }
      else if (type === gl.FLOAT_VEC2) gl.uniform2fv(at, v);
      else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, v);
      else if (type === gl.INT_VEC2) gl.uniform2iv(at, v);
      else if (type === gl.FLOAT_MAT3) gl.uniformMatrix3fv(at, false, v);
      else if (type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(at, false, v);
      else {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(v.kind || gl.TEXTURE_2D, v.texture);
        gl.uniform1i(at, unit++);
      }
    }
    gl.activeTexture(gl.TEXTURE0);
  }
  function full(prog, to, values) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.buffer : null);
    gl.viewport(0, 0, to ? to.w : canvas.width, to ? to.h : canvas.height);
    use(prog, values);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function target(w, h, solid) {
    const texture = gl.createTexture(), buffer = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    const levels = solid ? 1 : Math.floor(Math.log2(Math.max(w, h))) + 1;
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, solid ? gl.NEAREST : gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, solid ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    let depth = null;
    if (solid) {
      depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    }
    return { texture, buffer, depth, w, h };
  }
  function shadowMap(size) {
    const texture = gl.createTexture(), buffer = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    return { texture, buffer, size };
  }
  function mesh(across, along, data) {
    const points = [], index = [];
    for (let j = 0; j <= along; j++) for (let i = 0; i <= across; i++) points.push((i / across) * 2 - 1, j / along);
    for (let j = 0; j < along; j++) for (let i = 0; i < across; i++) {
      const a = j * (across + 1) + i, b = a + across + 1;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i + 1);
      gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, 64, i * 16);
      gl.vertexAttribDivisor(i + 1, 1);
    }
    return { vao, size: index.length, count: data.length / 16 };
  }
  // One picture per letter, and a small table that spells the words.
  function alphabet() {
    const letters = [...new Set(WORDS.join(''))], w = 64, h = 110;
    const kind = gl.TEXTURE_2D_ARRAY, texture = gl.createTexture();
    const pad = document.createElement('canvas'); pad.width = w; pad.height = h;
    const ink = pad.getContext('2d', { willReadFrequently: true });
    gl.bindTexture(kind, texture);
    gl.texStorage3D(kind, 7, gl.R8, w, h, letters.length);
    letters.forEach((letter, i) => {
      ink.fillStyle = '#000'; ink.fillRect(0, 0, w, h);
      ink.fillStyle = '#fff'; ink.textAlign = 'center'; ink.textBaseline = 'alphabetic';
      ink.font = '700 100px ui-monospace, Menlo, Consolas, "Roboto Mono", "Droid Sans Mono", monospace';
      ink.fillText(letter, w / 2, 78, w);
      const rgba = ink.getImageData(0, 0, w, h).data, one = new Uint8Array(w * h);
      for (let k = 0; k < one.length; k++) one[k] = rgba[k * 4];
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage3D(kind, 0, 0, 0, i, w, h, 1, gl.RED, gl.UNSIGNED_BYTE, one);
    });
    gl.generateMipmap(kind);
    gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(kind, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(kind, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const table = new Uint8Array(16 * 16), counts = new Float32Array(16).fill(1);
    WORDS.forEach((word, id) => {
      if (word) counts[id] = word.length;
      [...word].forEach((c, k) => { table[id * 16 + k] = letters.indexOf(c); });
    });
    const spelled = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, spelled);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, 16, 16);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 16, 16, gl.RED, gl.UNSIGNED_BYTE, table);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return { font: { texture, kind }, words: { texture: spelled }, counts };
  }
}

// ---- matrices, stored column by column
const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
function multiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
function apply(m, [x, y, z]) { return [0, 1, 2, 3].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]); }
function perspective(ty, aspect, n, f) {
  return new Float32Array([1 / (ty * aspect), 0, 0, 0, 0, 1 / ty, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]);
}
function ortho(s, n, f) { return new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, 2 / (n - f), 0, 0, 0, (f + n) / (n - f), 1]); }
function look(from, to) {
  const unit = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const z = unit(from.map((v, i) => v - to[i])), x = unit(cross([0, 1, 0], z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, from), -dot(y, from), -dot(z, from), 1]);
}
function turnY(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); }
function turnX(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); }
function turnZ(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); }
function wingTurn(z, x, y) {
  const m = multiply(turnY(y), multiply(turnX(x), turnZ(z)));
  return new Float32Array([m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]]);
}
