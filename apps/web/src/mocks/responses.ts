import type { ApiErrorBody } from '@followtide/shared';
import { HttpResponse } from 'msw';
import type { z } from 'zod';

// Typed as a plain Response so handlers can also return their success types.
export const error = (
  status: number,
  code: string,
  message: string,
  issues?: ApiErrorBody['error']['issues'],
): Response =>
  HttpResponse.json(
    { error: { code, message, ...(issues && { issues }) } } satisfies ApiErrorBody,
    {
      status,
    },
  );

export const invalid = (zodError: z.ZodError) =>
  error(
    400,
    'validation_failed',
    'Request validation failed',
    zodError.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
  );
