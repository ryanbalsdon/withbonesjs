// Draws a picture without WebGL, for when there is none to be had. It is much slower, and can show faint
// seams between triangles.

import type { Picture } from './picture.ts';

export function drawWithCanvas2D(picture: Picture): void {
  const { context, x, y, width, height } = picture;
  context.setTransform(1, 0, 0, 1, x, y);
  context.clearRect(0, 0, width, height);
  context.save();
  context.beginPath();
  context.rect(0, 0, width, height);
  context.clip();
  drawTriangles(picture);
  context.restore();
}

function drawTriangles({ context, image, view, width, height, mesh }: Picture): void {
  const { bitmap } = image;
  if (!bitmap) return;
  const x = (vertex: number) => ((mesh.x(vertex) - view.x) / view.width) * width;
  const y = (vertex: number) => height - ((mesh.y(vertex) - view.y) / view.height) * height;
  const u = (vertex: number) => mesh.u(vertex) * bitmap.width;
  const v = (vertex: number) => mesh.v(vertex) * bitmap.height;

  for (let i = 0; i < mesh.count; i += 3) {
    const alpha = mesh.alpha(i);
    const [x0, y0, u0, v0] = [x(i), y(i), u(i), v(i)];
    const [x1, y1, u1, v1] = [x(i + 1), y(i + 1), u(i + 1), v(i + 1)];
    const [x2, y2, u2, v2] = [x(i + 2), y(i + 2), u(i + 2), v(i + 2)];
    const area = (u1 - u0) * (v2 - v0) - (v1 - v0) * (u2 - u0);
    if (area === 0 || alpha <= 0) continue;

    // The transform that takes the triangle in the image to the one on the canvas.
    const xPerU = ((x1 - x0) * (v2 - v0) - (x2 - x0) * (v1 - v0)) / area;
    const yPerU = ((y1 - y0) * (v2 - v0) - (y2 - y0) * (v1 - v0)) / area;
    const xPerV = ((x2 - x0) * (u1 - u0) - (x1 - x0) * (u2 - u0)) / area;
    const yPerV = ((y2 - y0) * (u1 - u0) - (y1 - y0) * (u2 - u0)) / area;

    const left = Math.min(u0, u1, u2);
    const top = Math.min(v0, v1, v2);
    const w = Math.max(u0, u1, u2) - left;
    const h = Math.max(v0, v1, v2) - top;
    context.save();
    context.globalAlpha = Math.min(1, alpha);
    context.beginPath();
    context.moveTo(x0, y0);
    context.lineTo(x1, y1);
    context.lineTo(x2, y2);
    context.clip();
    context.transform(xPerU, yPerU, xPerV, yPerV, x0 - xPerU * u0 - xPerV * v0, y0 - yPerU * u0 - yPerV * v0);
    context.drawImage(bitmap, left, top, w, h, left, top, w, h);
    context.restore();
  }
}
