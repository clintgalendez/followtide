import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api/client.ts';

const isClientError = (error: unknown) =>
  error instanceof ApiError && error.status >= 400 && error.status < 500;

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 10_000,
        // Retrying a 404 or a validation error cannot help; network and server errors may pass.
        retry: (failures, error) => !isClientError(error) && failures < 2,
      },
    },
  });
}
