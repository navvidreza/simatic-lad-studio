import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { AndroidUpdateGate } from './components/AndroidUpdateGate';
import { LanguageProvider } from './i18n/LanguageContext';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <LanguageProvider>
    <AndroidUpdateGate>
      <App />
    </AndroidUpdateGate>
  </LanguageProvider>
);
