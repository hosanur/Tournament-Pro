import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { isSupabaseConfigured } from '@/config/supabase';
import { AuthProvider } from '@/store/AuthProvider';
import { ThemeProvider } from '@/store/ThemeProvider';
import { ToastProvider } from '@/store/ToastProvider';
import { SetupRequiredPage } from '@/pages/errors/SetupRequiredPage';
import './styles/tokens.css';
import './styles/base.css';
import './styles/animations.css';
import './styles/glass.css';
import './styles/layout.css';
import './styles/registrations.css';

const container = document.getElementById('root');
if (!container) throw new Error('Root element not found');

createRoot(container).render(
  <StrictMode>
    <ThemeProvider>
      <ToastProvider>
        {isSupabaseConfigured ? (
          <AuthProvider>
            <App />
          </AuthProvider>
        ) : (
          <SetupRequiredPage />
        )}
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>,
);
