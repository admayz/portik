import "./uiEnglish";
import './platform';
import React from 'react'
import ReactDOM from 'react-dom/client'
import { Boundary } from "./components/Boundary";
import Dock from './Dock'
import './Dock.css'

document.addEventListener('contextmenu', (e) => e.preventDefault());

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <Boundary>
      <Dock />
    </Boundary>
  </React.StrictMode>,
)
