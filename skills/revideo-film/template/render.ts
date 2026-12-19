// Renders the picture (no sound) to out/picture.mp4 with Revideo.
// Telemetry is switched off before the renderer loads (it would post to PostHog).
process.env.DISABLE_TELEMETRY = 'true';
const { renderVideo } = await import('@revideo/renderer');

await renderVideo({
  projectFile: './src/project.tsx',
  settings: {
    outFile: 'picture.mp4',
    outDir: './out',
    workers: Number(process.env.WORKERS ?? 4),
    logProgress: true,
  },
});
console.log('picture: out/picture.mp4');
