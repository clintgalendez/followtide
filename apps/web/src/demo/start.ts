import { setupWorker } from 'msw/browser';
import { leadHandlers } from '../mocks/handlers.ts';
import { sequenceHandlers } from '../mocks/sequence-handlers.ts';
import { emptyStore } from '../mocks/store.ts';
import { deliverQueued, seedDemo } from './seed.ts';

/** Runs the API inside the browser: Mock Service Worker answers `/api` from an in-memory store. */
export async function startDemo() {
  const store = emptyStore();
  const handlers = [...leadHandlers(store), ...sequenceHandlers(store)];
  await seedDemo(store, handlers);
  await setupWorker(...handlers).start({
    serviceWorker: { url: `${import.meta.env.BASE_URL}mockServiceWorker.js` },
    onUnhandledFrame: 'bypass',
    quiet: true,
  });
  setInterval(() => {
    deliverQueued(store);
  }, 1_000);
}
