import './app/storageRename'; // first: other modules read storage as they load
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { queryClient } from './app/queryClient';
import { ThemeModeProvider } from './app/ThemeModeContext';
import { AuthProvider } from './auth/AuthContext';
import { PreferencesProvider } from './app/PreferencesContext';
import { AppRoutes } from './app/AppRoutes';
import { initTelemetry } from './app/telemetry';
import './index.css';
import 'leaflet/dist/leaflet.css';

// Application Insights (no-op unless VITE_APPINSIGHTS_CONNECTION_STRING is set at build time).
initTelemetry();

// The service worker keeps the app available with no signal. Development builds skip it so stale files never hide a code change.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { void navigator.serviceWorker.register('/sw.js'); });
}

createRoot(document.getElementById('root')!).render(
  <ThemeModeProvider>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <PreferencesProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </PreferencesProvider>
      </AuthProvider>
      <ReactQueryDevtools initialIsOpen={false} />
    </QueryClientProvider>
  </ThemeModeProvider>,
);
