import "./uiEnglish";
import './platform';
import React from 'react'
import ReactDOM from 'react-dom/client'
import { Boundary } from "./components/Boundary";
import { Widget } from './Widget'
import './Widget.css'

document.addEventListener('contextmenu', (e) => e.preventDefault());

// Widgets keep their own dark cards; only Portik's own colours change them.
const paint = () => document.documentElement.classList.toggle('coast', localStorage.getItem('portik-theme-mode') === 'coast');
paint();
window.addEventListener('storage', paint);

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <Boundary>
      <Widget />
    </Boundary>
  </React.StrictMode>,
)
