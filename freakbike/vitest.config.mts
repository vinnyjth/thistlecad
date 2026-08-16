import { defineConfig } from 'vitest/config';

// Only the pure layers are unit-tested here. src/render, src/ui and app/ import
// React Native and are covered by typecheck + the headless CanvasKit goldens in
// test/ instead, so vitest never has to parse an RN module.
export default defineConfig({
  test: {
    include: [
      'src/model/**/*.test.ts',
      'src/parts/**/*.test.ts',
      'src/store/**/*.test.ts',
      'test/**/*.test.ts',
    ],
    environment: 'node',
  },
});
