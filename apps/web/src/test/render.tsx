import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import type { RequestHandler } from 'msw';
import { leadHandlers } from '../mocks/handlers.ts';
import { sequenceHandlers } from '../mocks/sequence-handlers.ts';
import { emptyStore, type MockStore } from '../mocks/store.ts';
import { createQueryClient } from '../query-client.ts';
import { routes } from '../routes.tsx';
import { server } from './setup.ts';

/**
 * Renders the whole app at a URL, backed by an in-memory API. `overrides` take precedence over
 * the in-memory handlers, for simulating failures.
 */
export function renderApp(
  url: string,
  store: MockStore = emptyStore(),
  overrides: RequestHandler[] = [],
) {
  server.use(...overrides, ...leadHandlers(store), ...sequenceHandlers(store));
  const router = createMemoryRouter(routes, { initialEntries: [url] });
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false, staleTime: 0 } });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { user, router, store };
}
