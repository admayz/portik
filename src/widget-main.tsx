import "./uiEnglish";
import './platform';
import React from 'react'
import ReactDOM from 'react-dom/client'
import { Boundary } from "./components/Boundary";
import { Widget } from './Widget'
import './Widget.css'

document.addEventListener('contextmenu', (e) => e.preventDefault());

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <Boundary>
      <Widget />
    </Boundary>
  </React.StrictMode>,
)
