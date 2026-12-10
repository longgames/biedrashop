import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { initPwa } from './pwa';
import './styles.css';

// Bez automatycznego tłumaczenia przeglądarki – podmienia teksty i React się wywraca.
document.documentElement.setAttribute('translate', 'no');
document.documentElement.lang = 'pl';
document.getElementById('root')!.setAttribute('translate', 'no');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
initPwa();
