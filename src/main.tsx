import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

// Register offline-ready PWA service worker for Android WebAPK, iOS, and desktop
try {
  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        registration.update().catch(() => {
          // Ignore transient offline update check failures
        });
      }
    },
    onRegisterError() {
      // Non-fatal in restricted iframe or private-browsing environments
    },
  });
} catch {
  // Non-fatal in restricted iframe environments
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
