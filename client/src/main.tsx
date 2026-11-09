import { createRoot } from 'react-dom/client';
import App from './App';
import '@fortawesome/fontawesome-free/css/all.min.css';
import './styles.css';
document.title = 'TAUREANS College Information Management Systems';   // browser tab title
createRoot(document.getElementById('root')!).render(<App />);

// Make the site installable (PWA). Only in the published version.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => { /* not supported here */ }); });
}
