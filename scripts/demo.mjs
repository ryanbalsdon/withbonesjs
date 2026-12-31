// Builds the demo into build/demo. Without --build-only, serves it locally with source maps.

import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { build } from 'esbuild';
import { serve } from './serve.mjs';

const out = 'build/demo';
const buildOnly = process.argv.includes('--build-only');
const bones = 'vendor/withbones';
if (buildOnly) rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
await build({
  entryPoints: ['demo/demo.ts'],
  outdir: out,
  bundle: true,
  format: 'esm',
  target: 'es2022',
  sourcemap: !buildOnly,
});
copyFileSync('demo/index.html', `${out}/index.html`);
copyFileSync('demo/style.css', `${out}/style.css`);
copyFileSync(`${bones}/viewer/assets/TitanOne-Regular.ttf`, `${out}/TitanOne-Regular.ttf`);
copyFileSync(`${bones}/editor/assets/FiraSans-Medium.ttf`, `${out}/FiraSans-Medium.ttf`);
copyFileSync('dist/withbones.wasm', `${out}/withbones.wasm`);

const sprites = ['bonecurl', 'sunbinder', 'thegrind'];
for (const name of [...sprites, 'dino']) copyFileSync(`${bones}/samples/${name}.json`, `${out}/${name}.json`);
const dinos = ['red', 'yellow', 'blue'].flatMap((colour) => [`dino_${colour}`, `dino_${colour}_small`]);
for (const name of [...sprites, ...dinos]) copyFileSync(`${bones}/samples/${name}.png`, `${out}/${name}.png`);
writeLicenses();

if (!buildOnly) {
  const host = process.env.HOST ?? '127.0.0.1';
  const port = Number(process.env.PORT ?? 8766);
  await serve([out], port, host);
  console.log(`Demo: http://${host}:${port}/ (Ctrl-C to stop)`);
}

/** Keep the notices with the demo, including the runtime linked into the published WebAssembly file. */
function writeLicenses() {
  const files = [
    ['withbonesjs', 'LICENSE'],
    ['With Bones and yyjson', 'THIRD_PARTY_LICENSES.md'],
    ['Titan One', `${bones}/viewer/assets/TitanOne-OFL.txt`],
    ['Fira Sans', `${bones}/editor/assets/FiraSans-OFL.txt`],
  ];
  if (buildOnly) {
    const config = process.env.EMCC ? join(dirname(process.env.EMCC), 'em-config') : 'em-config';
    const sdk = execFileSync(config, ['EMSCRIPTEN_ROOT'], { encoding: 'utf8' }).trim();
    files.push(['Emscripten', `${sdk}/LICENSE`], ['musl libc', `${sdk}/system/lib/libc/musl/COPYRIGHT`]);
  }
  const notices = files.map(([name, file]) => `==== ${name} ====\n\n${readFileSync(file, 'utf8')}`);
  writeFileSync(`${out}/licenses.txt`, notices.join('\n'));
}
