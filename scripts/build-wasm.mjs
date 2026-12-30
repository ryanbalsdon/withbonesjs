// Compiles With Bones, without its OpenGL parts, into dist/withbones.wasm.
// Skipped when nothing changed. Set EMCC if emcc is not on the PATH.

import { spawnSync } from 'node:child_process';
import { existsSync, globSync, mkdirSync, statSync } from 'node:fs';

const bones = 'vendor/withbones';
const output = 'dist/withbones.wasm';
if (!existsSync(`${bones}/vendor/yyjson/src`)) {
  console.error('The submodules are missing. Run: npm run setup');
  process.exit(1);
}

const sources = [
  'native/glue.c',
  ...globSync(`${bones}/src/sprite/*.c`).sort(),
  `${bones}/src/tools/matrix.c`,
];
const inputs = [...sources, ...globSync(`${bones}/{include,src}/**/*.h`), 'scripts/build-wasm.mjs'];
const newest = Math.max(...inputs.map((file) => statSync(file).mtimeMs));
if (existsSync(output) && statSync(output).mtimeMs > newest) process.exit(0);

const archLinux = '/usr/lib/emscripten/emcc';
const emcc = process.env.EMCC ?? (existsSync(archLinux) ? archLinux : 'emcc');
mkdirSync('dist', { recursive: true });
const { status, error } = spawnSync(
  emcc,
  [
    ...['-Oz', '-flto', '-DWB_MESH_ONLY', `-I${bones}/include`, `-I${bones}/src/include`],
    ...sources,
    ...['--no-entry', '-sSTANDALONE_WASM', '-sALLOW_MEMORY_GROWTH', '-sFILESYSTEM=0'],
    ...['-sEXPORTED_FUNCTIONS=_malloc,_free', '-o', output],
  ],
  { stdio: 'inherit' },
);
if (error) console.error(`Cannot run ${emcc}: ${error.message}. Install Emscripten, or set EMCC.`);
process.exit(status ?? 1);
