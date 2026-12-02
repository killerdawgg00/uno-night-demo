import { build } from 'esbuild';

// Bundle the server, the shared package AND all runtime npm dependencies into a
// single ESM file, so the production image needs no node_modules at all.
await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: 'dist/index.js',
  sourcemap: true,
  // Optional native speed-ups for `ws`; it falls back to JS when they are missing.
  external: ['bufferutil', 'utf-8-validate'],
  // Bundled CommonJS packages (express, socket.io) call require() on Node built-ins.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  logLevel: 'info',
});
