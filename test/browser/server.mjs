// Serves the fixtures and the built library to the browser tests.

import { serve } from '../../scripts/serve.mjs';

await serve(['test/fixtures', 'dist'], Number(process.argv[2]));
