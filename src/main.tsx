import { GlobalErrorBoundary } from './components/ErrorPages';
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { registerAppWorker } from './lib/pwa';
import { initializePwaInstall } from './lib/pwaInstall';
import { observePushAccount, listenForJobPush, pushDevice } from './lib/technicianPush';
initializePwaInstall();
observePushAccount();
// Keep account cleanup eager; download messaging only for devices with job alerts.
let listening = false;
const startJobAlerts = () => {
  if (listening || !pushDevice()) return;
  listening = true;
  void listenForJobPush(() => window.dispatchEvent(new Event('dth-job-push'))).catch(() => { listening = false; });
};
window.addEventListener('dth-push-enabled', startJobAlerts);
startJobAlerts();
const scheduleWorker = () => {
  const register = () => { void registerAppWorker().catch(() => {}); };
  if ('requestIdleCallback' in window) window.requestIdleCallback(register, { timeout: 5000 });
  else setTimeout(register, 1000);
};
if (document.readyState === 'complete') scheduleWorker();
else window.addEventListener('load', scheduleWorker, { once: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GlobalErrorBoundary><App /></GlobalErrorBoundary>
  </StrictMode>,
);
