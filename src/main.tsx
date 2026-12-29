import React from 'react';
import ReactDOM from 'react-dom/client';
import { initTauriBridge } from './tauriBridge';
import { App } from './App';
import './web/app/globals.css';
import './desktop-shell.css';

// Initialize Tauri v2 IPC adapter before React mounts so window.kairosDesktop is immediately ready
initTauriBridge();

const rootEl = document.getElementById('root')!;

ReactDOM.createRoot(rootEl).render(
  <React.StrictMode>
    <App clerkEnabled={true} />
  </React.StrictMode>
);
