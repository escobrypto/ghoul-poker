import React from 'react';
import ReactDOM from 'react-dom/client';
import AppNet from './AppNet';
import DiscordGate from './discord/DiscordGate';
import { IN_DISCORD } from './discord/discord';

// iOS Safari only applies :active (our press-squash) when a touch listener
// exists somewhere on the page. A passive no-op is enough.
document.addEventListener('touchstart', () => {}, { passive: true });

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {IN_DISCORD ? <DiscordGate><AppNet /></DiscordGate> : <AppNet />}
  </React.StrictMode>,
);
