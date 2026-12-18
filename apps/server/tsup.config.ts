import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node20',
  clean: true,
  // Bundle the shared workspace package (it ships TypeScript source); keep npm deps external.
  noExternal: ['@shanti/shared'],
  // PGlite (local database without DATABASE_URL) is a dev dependency, which tsup would otherwise bundle;
  // it loads its WebAssembly files from its own package folder, so it must stay a normal import.
  external: ['@electric-sql/pglite'],
});
