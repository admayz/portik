import "./uiEnglish";
import './platform';
import React from 'react'
import ReactDOM from 'react-dom/client'
import { Boundary } from "./components/Boundary";
import { Widget } from './Widget'
import './Widget.css'
import { invoke } from '@tauri-apps/api/core'
import { contrastText, DEFAULT_ACCENT_COLOR } from './theme'
import { MotionGlobalConfig } from 'framer-motion'
import { isLite } from './lite'
import './lite.css'

document.addEventListener('contextmenu', (e) => e.preventDefault());

// Widgets keep their own dark cards; the theme gives them its accent, and Portik's own colours also change the card.
async function paint() {
  const root = document.documentElement;
  root.classList.toggle('lite', isLite());
  MotionGlobalConfig.skipAnimations = isLite();
  root.classList.toggle('coast', localStorage.getItem('portik-theme-mode') === 'coast');
  const mode = localStorage.getItem('portik-theme-accent');
  const accent = localStorage.getItem('portik-legacy-mode') === 'true' ? null
    : mode === 'custom' ? localStorage.getItem('portik-theme-accent-color') || DEFAULT_ACCENT_COLOR
    : mode === 'system' ? await invoke<string>('get_system_accent_color').catch(() => null) : null;
  if (accent && /^#[0-9a-f]{6}$/i.test(accent)) {
    root.style.setProperty('--portik-highlight', accent);
    root.style.setProperty('--portik-on-highlight', contrastText(accent));
  } else {
    root.style.removeProperty('--portik-highlight');
    root.style.removeProperty('--portik-on-highlight');
  }
}
void paint();
window.addEventListener('storage', () => void paint());

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <Boundary>
      <Widget />
    </Boundary>
  </React.StrictMode>,
)
