import type { ApiErrorBody } from '@followtide/shared';
import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';

/** An error with a known HTTP status and a stable, machine-readable code. */
export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly issues: ApiErrorBody['error']['issues'];

  constructor(
    statusCode: number,
    code: string,
    message: string,
    issues?: ApiErrorBody['error']['issues'],
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.issues = issues;
  }
}

export const notFound = (what: string) => new AppError(404, 'not_found', `${what} not found`);

function body(code: string, message: string, issues?: ApiErrorBody['error']['issues']) {
  const error: ApiErrorBody['error'] = { code, message };
  if (issues) error.issues = issues;
  return { error } satisfies ApiErrorBody;
}

export function errorHandler(
  error: FastifyError | Error,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  if (error instanceof ZodError) {
    const issues = error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    return reply.code(400).send(body('validation_failed', 'Request validation failed', issues));
  }

  if (error instanceof AppError) {
    return reply.code(error.statusCode).send(body(error.code, error.message, error.issues));
  }

  // Errors raised by Fastify itself, such as malformed JSON or an oversized body.
  const statusCode = 'statusCode' in error ? error.statusCode : undefined;
  if (statusCode !== undefined && statusCode >= 400 && statusCode < 500) {
    const code = 'code' in error ? error.code : 'bad_request';
    return reply.code(statusCode).send(body(code, error.message));
  }

  request.log.error({ err: error }, 'unhandled error');
  return reply.code(500).send(body('internal_error', 'Internal server error'));
}

export function notFoundHandler(request: FastifyRequest, reply: FastifyReply) {
  return reply
    .code(404)
    .send(
      body('not_found', `Route ${request.method} ${request.url.split('?')[0] ?? ''} not found`),
    );
}
