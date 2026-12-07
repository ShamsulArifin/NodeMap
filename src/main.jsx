import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

try {
  const savedTheme = localStorage.getItem('nodemap.theme');
  document.documentElement.dataset.theme = savedTheme === 'light' ? 'light' : 'dark';
} catch {
  document.documentElement.dataset.theme = 'dark';
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

function showFatal(message) {
  let element = document.getElementById('nodemap-error');
  if (!element) {
    element = document.createElement('div');
    element.id = 'nodemap-error';
    element.className = 'fatal-error';
    document.body.appendChild(element);
  }
  element.textContent = `Something went wrong: ${message}`;
}

window.addEventListener('error', (event) => showFatal(event.message || 'Unknown error'));
window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason && event.reason.message ? event.reason.message : String(event.reason);
  showFatal(reason);
});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((registration) => {
      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            if (!sessionStorage.getItem('nodemap.sw-reloaded')) {
              sessionStorage.setItem('nodemap.sw-reloaded', '1');
              window.location.reload();
            }
          }
        });
      });
    }).catch(() => {
      // Offline support is optional; the app still works online.
    });
  });
}
