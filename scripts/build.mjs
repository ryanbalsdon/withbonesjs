// Bundles the library. The two entry points share one chunk, so that they share one frame loop.

import { globSync, rmSync } from 'node:fs';
import { build } from 'esbuild';

for (const file of globSync('dist/*.{js,map,ts}')) rmSync(file);

await build({
  entryPoints: ['src/index.ts', 'src/element.ts'],
  outdir: 'dist',
  bundle: true,
  splitting: true,
  chunkNames: 'chunk-[hash]',
  format: 'esm',
  target: 'es2022',
  minifySyntax: true,
  minifyWhitespace: true,
  sourcemap: true,
});
