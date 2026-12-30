// Which part of a sprite to show. `viewOf` makes one from places in the sprite's image, and `parseViewbox` from
// text.

/** In the mesh's units, from the lower left corner. The width of the sprite's image is 1. */
export interface View {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

/** Takes pixels of the image, from the top left. */
export function viewOf(x: number, y: number, { width, height }: Size, image: Size): View {
  return {
    x: x / image.width,
    y: (image.height - y - height) / image.width,
    width: width / image.width,
    height: height / image.width,
  };
}

/** Reads `"x y width height"`, in the same pixels. Returns null if it is not a rectangle. */
export function parseViewbox(text: string, image: Size): View | null {
  const numbers = text
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (numbers.length !== 4 || !numbers.every(Number.isFinite)) return null;
  const [x, y, width, height] = numbers as [number, number, number, number];
  if (width <= 0 || height <= 0) return null;
  return viewOf(x, y, { width, height }, image);
}
