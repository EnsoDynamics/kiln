import { availableParallelism } from 'node:os';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The view's components are compiled for the server here, so their tests render them to HTML.
  plugins: [svelte()],
  test: {
    // Tests sit beside the code they test. `*.integration.test.ts` runs real git against
    // temporary repositories and the built `kiln` command, from `npm run test:integration`,
    // which builds first; `*.package.test.ts` installs the packed package, from
    // `npm run test:package`. This default suite needs nothing but Node.
    include: ['src/**/*.test.ts', 'view/src/**/*.test.ts'],
    exclude: ['src/**/*.integration.test.ts', 'src/**/*.package.test.ts'],
    environment: 'node',
    // Build stamps, source scans and terminal checks use real processes and files.
    // Even six workers exceeded five seconds on a busy Mac. Keep small runners
    // on Vitest's default.
    ...(availableParallelism() > 4 ? { maxWorkers: 4 } : {}),
  },
});
