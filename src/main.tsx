import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {PWAControls} from './components/PWAControls.tsx';
import {cleanupLegacyServiceWorkersOnce} from './services/pwaCleanup.ts';
import './index.css';

void cleanupLegacyServiceWorkersOnce();

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <PWAControls />
  </>
);
