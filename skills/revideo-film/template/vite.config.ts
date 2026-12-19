import { defineConfig } from 'vite';
import motionCanvas from '@revideo/vite-plugin';

export default defineConfig({
  plugins: [motionCanvas()],
  esbuild: { jsx: 'automatic', jsxImportSource: '@revideo/2d/lib' },
});
