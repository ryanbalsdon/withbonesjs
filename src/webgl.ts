// Draws pictures with one WebGL context for the whole page. The main function is `draw`.
//
// Everything goes into one sheet, which is fetched from the GPU once and then copied into the elements' own
// canvases. Fetching each picture by itself waits for the GPU every time, which is several times slower.

import type { SpriteImage } from './image.ts';
import { MESH_SIZES, type MeshArray } from './mesh.ts';
import type { Picture } from './picture.ts';
import { packSheets, type Sheet } from './sheet.ts';

const LARGEST_SHEET = 2048;
const SHEET_STEP = 256;

export class WebGLPainter {
  readonly #canvas: OffscreenCanvas;
  readonly #gl: WebGL2RenderingContext;
  readonly #view: WebGLUniformLocation | null;
  readonly #buffers: Record<MeshArray, WebGLBuffer>;
  readonly #textures = new Map<SpriteImage, WebGLTexture>();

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
    const program = useProgram(gl);
    this.#canvas = canvas;
    this.#gl = gl;
    this.#view = gl.getUniformLocation(program, 'view');
    this.#buffers = {
      positions: addBuffer(gl, program, 'position', MESH_SIZES.positions),
      uvs: addBuffer(gl, program, 'uv', MESH_SIZES.uvs),
      colours: addBuffer(gl, program, 'colour', MESH_SIZES.colours),
    };
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // colours are already multiplied by alpha
  }

  /** Returns the pictures it could not draw because the context was lost. */
  draw(pictures: readonly Picture[]): Picture[] {
    const sheets = packSheets(pictures, LARGEST_SHEET);
    while (sheets[0]) {
      this.#drawSheet(sheets[0]);
      if (this.#gl.isContextLost()) break;
      this.#copyToElements(sheets[0]);
      sheets.shift();
    }
    return sheets.flatMap(({ places }) => places.map(({ item }) => item));
  }

  /** Drops an image's texture until it is drawn again. */
  dropImage(image: SpriteImage): void {
    this.#gl.deleteTexture(this.#textures.get(image) ?? null);
    this.#textures.delete(image);
  }

  /** The page can use it for something else. */
  giveBackContext(): void {
    this.#gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  #drawSheet(sheet: Sheet<Picture>): void {
    this.#resizeCanvas(sheet);
    this.#gl.clear(this.#gl.COLOR_BUFFER_BIT);
    for (const { item, x, y } of sheet.places) {
      // The viewport clips triangles, so nothing gets into the picture next to it. It goes from the bottom up.
      this.#gl.viewport(x, this.#canvas.height - y - item.height, item.width, item.height);
      this.#drawPicture(item);
    }
  }

  #drawPicture({ image, view, pose }: Picture): void {
    const gl = this.#gl;
    const mesh = pose();
    gl.bindTexture(gl.TEXTURE_2D, this.#textureOf(image));
    gl.uniform4f(this.#view, view.x, view.y, view.width, view.height);
    for (const array of Object.keys(this.#buffers) as MeshArray[]) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffers[array]);
      gl.bufferData(gl.ARRAY_BUFFER, mesh[array], gl.STREAM_DRAW);
    }
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }

  #copyToElements(sheet: Sheet<Picture>): void {
    // Copying from this waits for the GPU once. Copying from the canvas itself would wait every time.
    const bitmap = this.#canvas.transferToImageBitmap();
    for (const { item, x, y } of sheet.places) {
      const { context, width, height } = item;
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, width, height);
      context.drawImage(bitmap, x, y, width, height, 0, 0, width, height);
    }
    bitmap.close();
  }

  /** Goes in steps, so that the canvas is not made again for every small difference. */
  #resizeCanvas(sheet: Sheet<Picture>): void {
    const width = Math.ceil(sheet.width / SHEET_STEP) * SHEET_STEP;
    const height = Math.ceil(sheet.height / SHEET_STEP) * SHEET_STEP;
    if (this.#canvas.width !== width) this.#canvas.width = width;
    if (this.#canvas.height !== height) this.#canvas.height = height;
  }

  #textureOf(image: SpriteImage): WebGLTexture | null {
    let texture = this.#textures.get(image);
    if (!texture && image.bitmap) {
      texture = addTexture(this.#gl, image.bitmap);
      this.#textures.set(image, texture);
    }
    return texture ?? null;
  }
}

// ---- Setting up WebGL ----

function addTexture(gl: WebGL2RenderingContext, image: ImageBitmap): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

/** Makes a buffer that feeds one of the vertex shader's inputs, with this many numbers for each vertex. */
function addBuffer(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  input: string,
  size: number,
): WebGLBuffer {
  const buffer = gl.createBuffer();
  const location = gl.getAttribLocation(program, input);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
  return buffer;
}

/** Throws if the context is lost in the meantime. */
function useProgram(gl: WebGL2RenderingContext): WebGLProgram {
  const program = gl.createProgram();
  addShader(gl, program, gl.VERTEX_SHADER, VERTEX_SHADER);
  addShader(gl, program, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(program) ?? 'WebGL was lost');
  gl.useProgram(program);
  return program;
}

function addShader(gl: WebGL2RenderingContext, program: WebGLProgram, type: number, source: string): void {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('WebGL was lost');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  gl.attachShader(program, shader);
}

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
