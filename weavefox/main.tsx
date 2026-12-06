import './api-guard';
import { createRoot } from 'react-dom/client';
import { ThemeProvider } from 'next-themes';
import { I18nProvider } from '@/components/i18n-provider';
import ShikeApp from '@/components/shike-app';
import '@/app/globals.css';

createRoot(document.getElementById('root')!).render(
  <ThemeProvider attribute="data-theme" defaultTheme="system" storageKey="shike.appearance" disableTransitionOnChange>
    <I18nProvider>
      <ShikeApp />
    </I18nProvider>
  </ThemeProvider>,
);
