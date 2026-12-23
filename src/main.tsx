import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
/* [data-skin] overrides for all ten games — tiny, eager by design:
   the whole point is no flash of unstyled game (§6.2). */
import './styles/skins/phase2.css';
import './styles/skins/phase3.css';
import './styles/skins/phase4.css';
/* the per-skin motion layer (request B): hover/press personalities */
import './styles/motion.css';

/* The QueryClientProvider is code-split: query-core (≈7 KB gz) loads
   after first paint, keeping the initial bundle within the §15 budget.
   Until it lands, App renders its loading state. */
const Providers = lazy(async () => {
  const { QueryClient, QueryClientProvider } = await import(
    '@tanstack/react-query'
  );
  const qc = new QueryClient({
    defaultOptions: {
      queries: { retry: 1, staleTime: 20_000, refetchOnWindowFocus: true },
    },
  });
  const React = await import('react');
  const Provider = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: qc }, children);
  return { default: Provider };
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={<div className="page-load" />}>
      <Providers>
        <App />
      </Providers>
    </Suspense>
  </StrictMode>
);
