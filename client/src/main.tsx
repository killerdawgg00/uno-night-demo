import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Fonts (self-hosted; each file only downloads when a glyph in its range is used).
import '@fontsource/bungee/400.css'; // logo + UNO!
import '@fontsource/lilita-one/400.css'; // headings
import '@fontsource/fredoka/500.css'; // buttons + "Your turn"
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import '@fontsource/baloo-2/600.css'; // player names, scores, "Let's Play!"
import '@fontsource/baloo-2/700.css';
import '@fontsource/baloo-2/800.css';
import './index.css';
import App from './App';
import { initNet } from './net';
import { unlockAudio } from './lib/audio';

initNet();

// Browsers only allow audio after a user gesture.
const unlock = () => unlockAudio();
window.addEventListener('pointerdown', unlock, { passive: true });
window.addEventListener('keydown', unlock);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
