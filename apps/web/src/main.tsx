import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, createHashRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { createQueryClient } from './query-client.ts';
import { routes } from './routes.tsx';
import './styles.css';

// The demo build answers API calls in the browser, and uses hash URLs so deep links work on any
// static host. Other builds drop this branch, and the demo code with it.
if (import.meta.env.MODE === 'demo') {
  const { startDemo } = await import('./demo/start.ts');
  await startDemo();
}

const router =
  import.meta.env.MODE === 'demo' ? createHashRouter(routes) : createBrowserRouter(routes);
const queryClient = createQueryClient();
const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
