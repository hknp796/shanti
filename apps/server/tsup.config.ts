import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node20',
  clean: true,
  // Bundle the shared workspace package (it ships TypeScript source); keep npm deps external.
  noExternal: ['@shanti/shared'],
});
