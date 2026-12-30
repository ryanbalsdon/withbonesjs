// Builds the demo into build/demo and serves it. HOST=0.0.0.0 shows it to the whole network.

import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { serve } from './serve.mjs';

const out = 'build/demo';
const isNewer = (file, source) => existsSync(file) && statSync(file).mtimeMs > statSync(source).mtimeMs;
const bones = 'vendor/withbones';
mkdirSync(out, { recursive: true });
await build({
  entryPoints: ['demo/demo.ts'],
  outdir: out,
  bundle: true,
  format: 'esm',
  target: 'es2022',
  sourcemap: true,
});
copyFileSync('demo/index.html', `${out}/index.html`);
copyFileSync('demo/style.css', `${out}/style.css`);
copyFileSync(`${bones}/viewer/assets/TitanOne-Regular.ttf`, `${out}/TitanOne-Regular.ttf`);
copyFileSync(`${bones}/editor/assets/FiraSans-Medium.ttf`, `${out}/FiraSans-Medium.ttf`);
copyFileSync('dist/withbones.wasm', `${out}/withbones.wasm`);
for (const name of ['bonecurl', 'sunbinder', 'thegrind', 'dino'])
  copyFileSync(`${bones}/samples/${name}.json`, `${out}/${name}.json`);
const dinos = ['red', 'yellow', 'blue'].flatMap((colour) => [`dino_${colour}`, `dino_${colour}_small`]);
for (const name of ['bonecurl', 'sunbinder', 'thegrind', ...dinos]) {
  if (isNewer(`${out}/${name}.png`, `${bones}/samples/${name}.png`)) continue;
  // The images are in Git LFS. This gets the real ones even if the checkout only has pointers.
  const input = readFileSync(`${bones}/samples/${name}.png`);
  const image = input.subarray(0, 8).toString().startsWith('version')
    ? execFileSync('git', ['lfs', 'smudge'], { cwd: resolve(bones), input, maxBuffer: 1 << 28 })
    : input;
  writeFileSync(`${out}/${name}.png`, image);
}

const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 8766);
await serve([out], port, host);
console.log(`Demo: http://${host}:${port}/ (Ctrl-C to stop)`);
