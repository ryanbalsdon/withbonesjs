// <with-bones src="x.json" animation="idle" viewbox="x y width height" loop="false" renderer="shared">
//
// Only elements that are on screen and moving cost anything per frame:
//
// - Each file is loaded once. Its one sprite is posed again for every element that shows it.
// - One frame loop serves every element, and it stops when nothing is left to draw.
// - A finished element keeps its last picture in a plain 2D canvas, and is not touched again.
// - An element that is off screen gives up its canvas memory, and its clock waits.
// - The shared WebGL context and its textures are released after IDLE_MS without drawing.
//
// - Everything that moves is drawn into one sheet, which is fetched from the GPU once per frame. Fetching
//   each picture by itself is what makes many of them slow.
//
// renderer is here to compare ways of drawing: shared, single, own or 2d.

import start from './withbones.mjs';

const IDLE_MS = 3000;
const wasm = await start();
const assets = new Map();
const elements = new Set();
const names = new Map(); // animation names as C strings

export const stats = {frames: 0, draws: 0, drawn: 0, ms: 0, fps: 0, running: false, lost: 0, ownContexts: 0};
export const events = new EventTarget();
const changed = () => events.dispatchEvent(new Event('change'));

export function count() {
  let visible = 0, playing = 0, canvasBytes = 0;
  for (const e of elements) {
    if (e.visible) visible++;
    if (e.visible && e.playing) playing++;
    if (e.canvas) canvasBytes += e.canvas.width * e.canvas.height * 4;
  }
  return {total: elements.size, visible, playing, canvasBytes,
          contexts: (shared ? 1 : 0) + stats.ownContexts, textures: shared ? shared.textures.size : 0};
}

// ---- Files ----

const cString = text => {
  if (!names.has(text)) names.set(text, wasm.stringToNewUTF8(text));
  return names.get(text);
};

function getAsset(url) {
  if (!assets.has(url)) assets.set(url, loadAsset(url));
  return assets.get(url);
}

async function fetchOk(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response;
}

async function loadAsset(url) {
  const text = await (await fetchOk(url)).text();
  const sprite = wasm._bones_new();
  const pointer = wasm.stringToNewUTF8(text);
  const loaded = wasm._bones_load(sprite, pointer);
  wasm._free(pointer);
  if (!loaded) throw new Error(`${url}: ${wasm.UTF8ToString(wasm._bones_error(sprite))}`);
  const image = new URL(wasm.UTF8ToString(wasm._bones_image(sprite)), url);
  // The compressed file is kept, and only decoded while something needs it.
  const blob = await (await fetchOk(image)).blob();
  const looping = Object.fromEntries((JSON.parse(text).animations ?? []).map(a => [a.name, !!a.looping]));
  return {sprite, blob, looping, bitmap: null, decoding: false};
}

// Returns null while it decodes, and wakes the loop when it is ready.
function getBitmap(asset) {
  if (asset.bitmap || asset.decoding) return asset.bitmap;
  asset.decoding = true;
  createImageBitmap(asset.blob, {premultiplyAlpha: 'premultiply'})
    .then(bitmap => { asset.bitmap = bitmap; asset.decoding = false; wake(); })
    .catch(error => console.error(error)); // still marked as decoding, so it is not tried again
  return null;
}

function pose(asset, animation, time) {
  const n = wasm._bones_pose(asset.sprite, animation ? cString(animation) : 0, time);
  const floats = (pointer, size) => wasm.HEAPF32.subarray(pointer >> 2, (pointer >> 2) + n * size);
  return {n, positions: floats(wasm._bones_positions(), 3), uvs: floats(wasm._bones_uvs(), 2),
          colours: floats(wasm._bones_colours(), 4)};
}

// ---- WebGL ----

class Painter {
  constructor(canvas, onLost) {
    this.canvas = canvas;
    this.textures = new Map();
    canvas.addEventListener('webglcontextlost', () => { if (!this.released) { stats.lost++; onLost(); changed(); } });
    const gl = this.gl = canvas.getContext('webgl2', {antialias: true, premultipliedAlpha: true});
    if (!gl) throw new Error('WebGL 2 is not available');
    const shader = (type, source) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      return s;
    };
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, `
      attribute vec3 position; attribute vec2 uv; attribute vec4 colour;
      uniform vec4 view; varying vec2 place; varying vec4 tint;
      void main() { place = uv; tint = colour; gl_Position = vec4((position.xy - view.xy) / view.zw * 2.0 - 1.0, 0, 1); }`));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `
      precision mediump float; varying vec2 place; varying vec4 tint; uniform sampler2D image;
      void main() { gl_FragColor = texture2D(image, place) * tint; }`));
    ['position', 'uv', 'colour'].forEach((name, i) => gl.bindAttribLocation(program, i, name));
    gl.linkProgram(program);
    gl.useProgram(program);
    this.view = gl.getUniformLocation(program, 'view');
    this.buffers = [3, 2, 4].map((size, i) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, 0, 0);
      return buffer;
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  // Returns false if the image is not ready.
  useTexture(asset) {
    const gl = this.gl;
    if (this.textures.has(asset)) { gl.bindTexture(gl.TEXTURE_2D, this.textures.get(asset)); return true; }
    const bitmap = getBitmap(asset);
    if (!bitmap) return false;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.textures.set(asset, texture);
    return true;
  }

  clear() { this.gl.clear(this.gl.COLOR_BUFFER_BIT); }

  // x and y are the lower left corner. The asset's texture has to be there already.
  draw(asset, mesh, view, x, y, width, height) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.textures.get(asset));
    gl.viewport(x, y, width, height);
    gl.scissor(x, y, width, height);
    gl.uniform4fv(this.view, view);
    [mesh.positions, mesh.uvs, mesh.colours].forEach((data, i) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[i]);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW);
    });
    gl.drawArrays(gl.TRIANGLES, 0, mesh.n);
  }

  release() {
    this.released = true;
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

let shared = null;
let idleTimer = 0;

function getShared() {
  return shared ??= new Painter(new OffscreenCanvas(1, 1), () => {
    shared = null;
    for (const e of elements) e.stale = true;
    wake();
  });
}

function releaseShared() {
  shared?.release();
  shared = null;
  Promise.all(assets.values().map(a => a.catch(() => null))).then(all => {
    if (stats.running) return;
    for (const asset of all) { asset?.bitmap?.close(); if (asset) asset.bitmap = null; }
  });
  changed();
}

// ---- Ways to draw. Each returns false if the image is not ready ----

const renderers = {
  // One WebGL context. Waits to be drawn in a sheet with the others.
  shared(e, width, height) {
    if (!getShared().useTexture(e.asset)) return false;
    queue.push({e, width, height});
    return true;
  },
  // One WebGL context, copied into each 2D canvas straight after drawing.
  single(e, width, height) {
    const painter = getShared();
    if (!painter.useTexture(e.asset)) return false;
    const from = painter.canvas;
    if (from.width < width) from.width = width;
    if (from.height < height) from.height = height;
    painter.clear();
    painter.draw(e.asset, e.pose(), e.view, 0, 0, width, height);
    const context = e.canvas.getContext('2d');
    context.globalCompositeOperation = 'copy';
    context.drawImage(from, 0, from.height - height, width, height, 0, 0, width, height);
    return true;
  },
  // A WebGL context and a texture for each element.
  own(e, width, height) {
    if (!e.painter) { e.painter = new Painter(e.canvas, () => {}); stats.ownContexts++; }
    if (!e.painter.useTexture(e.asset)) return false;
    e.painter.clear();
    e.painter.draw(e.asset, e.pose(), e.view, 0, 0, width, height);
    return true;
  },
  // No WebGL. Each triangle is a clipped and stretched drawImage.
  '2d'(e, width, height) {
    const image = getBitmap(e.asset);
    if (!image) return false;
    const context = e.canvas.getContext('2d');
    const {n, positions: p, uvs, colours} = e.pose();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, width, height);
    for (let i = 0; i < n; i += 3) {
      const [x0, x1, x2] = [i, i + 1, i + 2].map(j => (p[3 * j] - e.view[0]) / e.view[2] * width);
      const [y0, y1, y2] = [i, i + 1, i + 2].map(j => height - (p[3 * j + 1] - e.view[1]) / e.view[3] * height);
      const [u0, u1, u2] = [i, i + 1, i + 2].map(j => uvs[2 * j] * image.width);
      const [v0, v1, v2] = [i, i + 1, i + 2].map(j => uvs[2 * j + 1] * image.height);
      const a = u1 - u0, b = v1 - v0, c = u2 - u0, d = v2 - v0, area = a * d - b * c;
      if (!area) continue;
      const xu = ((x1 - x0) * d - (x2 - x0) * b) / area, yu = ((y1 - y0) * d - (y2 - y0) * b) / area;
      const xv = ((x2 - x0) * a - (x1 - x0) * c) / area, yv = ((y2 - y0) * a - (y1 - y0) * c) / area;
      const left = Math.min(u0, u1, u2), top = Math.min(v0, v1, v2);
      const w = Math.max(u0, u1, u2) - left, h = Math.max(v0, v1, v2) - top;
      context.save();
      context.globalAlpha = Math.max(0, Math.min(1, colours[4 * i + 3]));
      context.beginPath();
      context.moveTo(x0, y0);
      context.lineTo(x1, y1);
      context.lineTo(x2, y2);
      context.clip();
      context.transform(xu, yu, xv, yv, x0 - xu * u0 - xv * v0, y0 - yu * u0 - yv * v0);
      context.drawImage(image, left, top, w, h, left, top, w, h);
      context.restore();
    }
    return true;
  },
};

// ---- The sheet ----

const SHEET = 2048;
let queue = [];

// Puts the pictures side by side in rows, and starts another sheet when one is full.
function drawQueue() {
  let waiting = queue.sort((a, b) => b.height - a.height);
  queue = [];
  while (waiting.length) {
    let x = 0, y = 0, row = 0, wide = 0, placed = 0;
    for (const item of waiting) {
      if (x > 0 && x + item.width > SHEET) { x = 0; y += row; row = 0; }
      if (placed > 0 && y + item.height > SHEET) break;
      item.x = x;
      item.y = y;
      x += item.width;
      row = Math.max(row, item.height);
      wide = Math.max(wide, x);
      placed++;
    }
    drawSheet(waiting.slice(0, placed), wide, y + row);
    waiting = waiting.slice(placed);
  }
}

function drawSheet(items, width, height) {
  const painter = getShared(), {canvas, gl} = painter;
  // Steps, so that it does not change size for every small difference.
  width = Math.ceil(width / 256) * 256;
  height = Math.ceil(height / 256) * 256;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  gl.disable(gl.SCISSOR_TEST);
  painter.clear();
  gl.enable(gl.SCISSOR_TEST);
  for (const {e, x, y, width: w, height: h} of items)
    painter.draw(e.asset, e.pose(), e.view, x, height - y - h, w, h);
  gl.disable(gl.SCISSOR_TEST);
  // Copying from the bitmap waits for the GPU once. Copying from the canvas itself waits every time.
  const sheet = canvas.transferToImageBitmap();
  for (const {e, x, y, width: w, height: h} of items) {
    const context = e.canvas.getContext('2d');
    context.globalCompositeOperation = 'copy';
    context.drawImage(sheet, x, y, w, h, 0, 0, w, h);
  }
  sheet.close();
}

// ---- The one frame loop ----

let last = 0;

function wake() {
  if (stats.running) return;
  stats.running = true;
  clearTimeout(idleTimer);
  last = 0;
  requestAnimationFrame(tick);
}

function tick(now) {
  const seconds = last ? Math.min((now - last) / 1000, 0.1) : 0;
  if (last) stats.fps += (1000 / Math.max(now - last, 1) - stats.fps) * 0.1;
  last = now;
  const begin = performance.now();
  let drawn = 0, more = false;
  for (const e of elements) {
    if (!e.visible || !e.asset || !(e.playing || e.stale)) continue;
    const before = e.time;
    if (e.playing) e.advance(seconds);
    if (e.draw()) { drawn++; if (e.playing) more = true; else e.finishIfDone(); }
    else { e.time = before; if (e.done) { e.done = false; e.playing = true; } } // its image is still decoding, which wakes the loop
  }
  drawQueue();
  stats.frames++;
  stats.draws += drawn;
  stats.drawn = drawn;
  stats.ms += (performance.now() - begin - stats.ms) * 0.1;
  if (more) requestAnimationFrame(tick);
  else {
    stats.running = false;
    stats.drawn = stats.fps = 0;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(releaseShared, IDLE_MS);
  }
  changed();
}

const onScreen = new IntersectionObserver(entries => {
  for (const {target, isIntersecting} of entries) target.setVisible(isIntersecting);
}, {rootMargin: '100px'});
const onResize = new ResizeObserver(entries => {
  for (const {target} of entries) { target.stale = true; if (target.visible) wake(); }
});

// ---- The element ----

class WithBones extends HTMLElement {
  time = 0;
  playing = false;
  stale = true;
  visible = false;
  done = false;
  asset = null;

  async connectedCallback() {
    this.style.display ||= 'inline-block';
    this.setAttribute('role', 'img');
    if (this.hasAttribute('alt')) this.setAttribute('aria-label', this.getAttribute('alt'));
    this.view = (this.getAttribute('viewbox') ?? '0 0 1 1').split(/[ ,]+/).map(Number);
    this.style.aspectRatio = `${this.view[2]} / ${this.view[3]}`;
    this.draws = 0;
    this.newCanvas();
    elements.add(this);
    try {
      this.asset ??= await getAsset(new URL(this.getAttribute('src'), document.baseURI).href);
    } catch (error) {
      console.error(error);
      return;
    }
    if (!this.isConnected) return;
    this.animation = this.getAttribute('animation');
    this.length = this.animation ? wasm._bones_length(this.asset.sprite, cString(this.animation)) : 0;
    const loop = this.getAttribute('loop');
    this.loop = loop === null ? this.asset.looping[this.animation] : loop !== 'false';
    this.playing = this.length > 0 && !this.done && !this.hasAttribute('paused');
    onScreen.observe(this);
    onResize.observe(this);
  }

  disconnectedCallback() {
    elements.delete(this);
    onScreen.unobserve(this);
    onResize.unobserve(this);
    this.visible = false;
    this.releaseOwn();
    this.canvas?.remove();
    this.canvas = null;
    changed();
  }

  play() {
    if (this.done) this.time = 0;
    this.done = false;
    this.playing = this.length > 0;
    if (this.visible) wake();
  }

  pause() { this.playing = false; }

  newCanvas() {
    this.canvas?.remove();
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = 0;
    this.canvas.style.cssText = 'display:block;width:100%;height:100%';
    this.append(this.canvas);
  }

  releaseOwn() {
    if (!this.painter) return;
    this.painter.release();
    this.painter = null;
    stats.ownContexts--;
  }

  setVisible(visible) {
    if (this.visible === visible) return;
    this.visible = visible;
    if (visible) { this.stale = true; wake(); }
    else { this.releaseOwn(); this.newCanvas(); changed(); }
  }

  advance(seconds) {
    this.time += seconds;
    if (this.time < this.length) return;
    if (this.loop) { this.time %= this.length; return; }
    this.time = this.length;
    this.playing = false;
    this.done = true;
  }

  // At its very end, an animation whose file says it loops is back at its start.
  pose() {
    return pose(this.asset, this.animation, this.done ? Math.max(0, this.length - 0.001) : this.time);
  }

  draw() {
    const sharpness = Math.min(devicePixelRatio, 2);
    const width = Math.round(this.clientWidth * sharpness), height = Math.round(this.clientHeight * sharpness);
    if (!width || !height) return true;
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    if (!renderers[this.getAttribute('renderer') ?? 'shared'](this, width, height)) return false;
    this.stale = false;
    this.draws++;
    return true;
  }

  finishIfDone() {
    if (this.done) this.dispatchEvent(new Event('finish'));
  }
}

customElements.define('with-bones', WithBones);
