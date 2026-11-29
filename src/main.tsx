import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initRuntimeSecurityShield } from './utils/securityShield';

initRuntimeSecurityShield();

createRoot(document.getElementById('root')!).render(<App />);
