// Renders the picture (no sound) to out/picture.mp4 with Revideo.
// Telemetry is switched off before the renderer loads (it would post to PostHog).
process.env.DISABLE_TELEMETRY = 'true';
const { renderVideo } = await import('@revideo/renderer');
const { existsSync } = await import('node:fs');

// Each worker runs its own Vite server, and they share one dependency cache. On
// a fresh project they would all build it at once and trip over each other
// (a stalled worker, or EPERM on Windows), so the first render uses one worker.
const warm = existsSync('node_modules/.vite/deps/_metadata.json');
const workers = warm ? Number(process.env.WORKERS ?? 4) : 1;
if (!warm) console.log('first render: one worker while Vite builds its cache');

await renderVideo({
  projectFile: './src/project.tsx',
  settings: {
    outFile: 'picture.mp4',
    outDir: './out',
    workers,
    logProgress: true,
    // Bundle Revideo's packages in one round. Otherwise Vite finds them in two
    // and re-bundles while a page is loading, which can stall that worker.
    viteConfig: {
      optimizeDeps: {
        include: ['@revideo/core', '@revideo/2d', '@revideo/2d/lib/jsx-dev-runtime', '@revideo/renderer/lib/client/render'],
      },
    },
    // Windows: Chrome's page crashes under the --single-process flag Revideo always adds.
    ...(process.platform === 'win32' ? { puppeteer: { ignoreDefaultArgs: ['--single-process'] } } : {}),
  },
});
console.log('picture: out/picture.mp4');
