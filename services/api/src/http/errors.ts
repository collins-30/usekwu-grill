import { STATUS_CODES } from 'node:http';
import type { FastifyInstance } from 'fastify';
import type { z } from 'zod';

/**
 * Throw from a handler to send `{ error, message, code?, details? }` with the given status.
 * `code` is a stable machine-readable reason (e.g. "ZONE_UNAVAILABLE") for the apps to act on.
 */
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
    readonly details?: unknown,
    readonly code?: string,
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new HttpError(404, `${what} not found`);

/** Validate input with zod; throws a 400 HttpError listing each problem. */
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new HttpError(
      400,
      'Validation failed',
      result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    );
  }
  return result.data;
}

function body(statusCode: number, message: string, details?: unknown, code?: string) {
  return {
    error: STATUS_CODES[statusCode] ?? 'Error',
    message,
    ...(code === undefined ? {} : { code }),
    ...(details === undefined ? {} : { details }),
  };
}

/** One consistent error shape for the whole API. */
export function registerErrorHandler(app: FastifyInstance) {
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof HttpError) {
      return reply
        .code(error.statusCode)
        .send(body(error.statusCode, error.message, error.details, error.code));
    }

    const { code, statusCode, message } = error as {
      code?: unknown;
      statusCode?: number;
      message?: string;
    };

    // Prisma known errors
    if (code === 'P2002') {
      return reply.code(409).send(body(409, 'Something with that name already exists'));
    }
    if (code === 'P2025') {
      return reply.code(404).send(body(404, 'Record not found'));
    }

    // Fastify's own client errors (bad JSON, payload too large, ...)
    if (statusCode && statusCode >= 400 && statusCode < 500) {
      return reply.code(statusCode).send(body(statusCode, message ?? 'Bad request'));
    }

    request.log.error({ err: error }, 'Unhandled error');
    return reply.code(500).send(body(500, 'Something went wrong'));
  });
}
