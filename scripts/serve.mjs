// A small static file server for the demo and the browser tests.

import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';

const types = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.map': 'application/json',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
};

/** Serves the first match in the folders. */
export function serve(folders, port, host = '127.0.0.1') {
  const server = createServer(async (request, response) => {
    let path;
    try {
      path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    } catch {
      response.writeHead(400).end();
      return;
    }
    if (path.endsWith('/')) path += 'index.html';
    for (const folder of folders.map((name) => resolve(name))) {
      const file = join(folder, path);
      if (!file.startsWith(folder + sep)) continue;
      const body = await readFile(file).catch(() => null);
      if (!body) continue;
      const type = types[extname(file)] ?? 'application/octet-stream';
      response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' }).end(body);
      return;
    }
    response.writeHead(404).end('Not found');
  });
  return new Promise((done, fail) => server.once('error', fail).listen(port, host, () => done(server)));
}
