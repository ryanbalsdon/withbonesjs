// Draws pictures with one WebGL context for the whole page.
//
// Everything goes into one sheet, which is fetched from the GPU once and then copied into the elements' own
// canvases. Fetching each picture by itself waits for the GPU every time, which is several times slower.

import type { Asset } from './assets.ts';
import type { Picture } from './picture.ts';
import { packSheets, type Sheet } from './sheet.ts';

const SHEET_LIMIT = 2048;
const SHEET_STEP = 256;

const VERTEX_SHADER = `#version 300 es
in vec2 position;
in vec2 uv;
in vec4 colour;
uniform vec4 view;
out vec2 place;
out vec4 tint;
void main() {
  place = uv;
  tint = colour;
  gl_Position = vec4((position - view.xy) / view.zw * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT_SHADER = `#version 300 es
precision mediump float;
in vec2 place;
in vec4 tint;
uniform sampler2D image;
out vec4 pixel;
void main() {
  pixel = texture(image, place) * tint;
}`;

export class WebGLPainter {
  readonly #canvas: OffscreenCanvas;
  readonly #gl: WebGL2RenderingContext;
  readonly #view: WebGLUniformLocation | null;
  readonly #buffers: { buffer: WebGLBuffer; data: 'positions' | 'uvs' | 'colours' }[];
  readonly #textures = new Map<Asset, WebGLTexture>();

  /** Returns null if there is no WebGL 2 to be had. */
  static create(onLost: () => void): WebGLPainter | null {
    if (typeof OffscreenCanvas === 'undefined') return null;
    const canvas = new OffscreenCanvas(1, 1);
    const gl = canvas.getContext('webgl2', { depth: false });
    if (!gl || gl.isContextLost()) return null;
    canvas.addEventListener('webglcontextlost', onLost, { once: true });
    try {
      return new WebGLPainter(canvas, gl);
    } catch {
      return null;
    }
  }

  private constructor(canvas: OffscreenCanvas, gl: WebGL2RenderingContext) {
    this.#canvas = canvas;
    this.#gl = gl;
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX_SHADER],
      [gl.FRAGMENT_SHADER, FRAGMENT_SHADER],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error('WebGL was lost');
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(program) ?? 'WebGL was lost');
    gl.useProgram(program);
    this.#view = gl.getUniformLocation(program, 'view');
    this.#buffers = (
      [
        ['position', 'positions', 3],
        ['uv', 'uvs', 2],
        ['colour', 'colours', 4],
      ] as const
    ).map(([attribute, data, size]) => {
      const buffer = gl.createBuffer();
      const location = gl.getAttribLocation(program, attribute);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
      return { buffer, data };
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // colours are already multiplied by alpha
  }

  get textureCount(): number {
    return this.#textures.size;
  }

  /** Returns the pictures it could not draw because the context was lost. */
  draw(pictures: readonly Picture[]): Picture[] {
    const sheets = packSheets(pictures, SHEET_LIMIT);
    const failed = sheets.findIndex((sheet) => !this.#drawSheet(sheet));
    return failed < 0 ? [] : sheets.slice(failed).flatMap(({ places }) => places.map(({ item }) => item));
  }

  forget(asset: Asset): void {
    this.#gl.deleteTexture(this.#textures.get(asset) ?? null);
    this.#textures.delete(asset);
  }

  /** Gives the context back, so that the page can use it for something else. */
  release(): void {
    this.#gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  #drawSheet({ width, height, places }: Sheet<Picture>): boolean {
    const gl = this.#gl;
    const canvas = this.#canvas;
    // In steps, so that the canvas is not made again for every small difference.
    const sheetWidth = Math.ceil(width / SHEET_STEP) * SHEET_STEP;
    const sheetHeight = Math.ceil(height / SHEET_STEP) * SHEET_STEP;
    if (canvas.width !== sheetWidth) canvas.width = sheetWidth;
    if (canvas.height !== sheetHeight) canvas.height = sheetHeight;

    gl.clear(gl.COLOR_BUFFER_BIT);
    for (const { item, x, y } of places) {
      this.#bindTexture(item.asset);
      // The viewport clips triangles, so nothing gets into the picture next to it.
      gl.viewport(x, sheetHeight - y - item.height, item.width, item.height);
      gl.uniform4f(this.#view, item.view.x, item.view.y, item.view.width, item.view.height);
      const mesh = item.pose();
      for (const { buffer, data } of this.#buffers) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, mesh[data], gl.STREAM_DRAW);
      }
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    }
    if (gl.isContextLost()) return false;

    // Copying from this waits for the GPU once. Copying from the canvas itself would wait every time.
    const sheet = canvas.transferToImageBitmap();
    for (const { item, x, y } of places) {
      const { context, width: w, height: h } = item;
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, w, h);
      context.drawImage(sheet, x, y, w, h, 0, 0, w, h);
    }
    sheet.close();
    return true;
  }

  #bindTexture(asset: Asset): void {
    const gl = this.#gl;
    const existing = this.#textures.get(asset);
    if (existing) {
      gl.bindTexture(gl.TEXTURE_2D, existing);
      return;
    }
    if (!asset.bitmap) return;
    const texture = gl.createTexture();
    this.#textures.set(asset, texture);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, asset.bitmap);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
}
