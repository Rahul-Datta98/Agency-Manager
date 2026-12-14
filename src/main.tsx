import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

// Register offline-ready PWA service worker for iOS, Android, and desktop
try {
  registerSW({ immediate: true });
} catch {
  // Non-fatal in restricted iframe environments
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
