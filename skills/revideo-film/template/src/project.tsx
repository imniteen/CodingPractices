import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import { makeProject } from '@revideo/core';
import film from './scenes/film';
import { C } from './theme';

export default makeProject({
  name: 'film',
  scenes: [film],
  settings: {
    shared: { size: { x: 1920, y: 1080 }, background: C.ground },
    rendering: { fps: 30 },
  },
});
