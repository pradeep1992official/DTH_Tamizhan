import { GlobalErrorBoundary } from './components/ErrorPages';
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { registerAppWorker } from './lib/pwa';
import { observePushAccount, listenForJobPush } from './lib/technicianPush';
observePushAccount();
// FCM forwards pushes to visible app windows instead of the background handler.
// Listen across every route, including admin/account pages, without prompting for permission.
void listenForJobPush(() => window.dispatchEvent(new Event('dth-job-push'))).catch(() => {});
void registerAppWorker().catch(() => { /* Normal online browsing remains available. */ });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GlobalErrorBoundary><App /></GlobalErrorBoundary>
  </StrictMode>,
);
