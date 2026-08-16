import { defineConfig } from 'vitest/config';

// Only the pure layers are unit-tested here. Anything importing React Native
// (src/render/*.tsx, src/ui, app/) is covered by typecheck plus the headless
// CanvasKit goldens in test/, so vitest never has to parse an RN module.
export default defineConfig({
  test: {
    include: [
      'src/model/**/*.test.ts',
      'src/parts/**/*.test.ts',
      'src/render/**/*.test.ts',
      'src/store/**/*.test.ts',
      'test/**/*.test.ts',
    ],
    environment: 'node',
  },
});
