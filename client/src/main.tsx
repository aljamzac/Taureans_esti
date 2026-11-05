import { createRoot } from 'react-dom/client';
import App from './App';
import '@fortawesome/fontawesome-free/css/all.min.css';
import './styles.css';
document.title = 'TAUREANS College Information Management Systems';   // browser tab title
createRoot(document.getElementById('root')!).render(<App />);