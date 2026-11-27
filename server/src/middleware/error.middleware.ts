import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env';
import { ApiError } from '../lib/errors';
import { logger } from '../lib/logger';

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({
    error: {
      code: 'not_found',
      message: `No route matches ${req.method} ${req.path}.`,
    },
    requestId: req.requestId,
  });
};

interface MysqlError extends Error {
  code?: string;
  errno?: number;
  sqlMessage?: string;
}

export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);

  if (error instanceof ApiError) {
    res.status(error.status).json({
      error: { code: error.code, message: error.message, details: error.details },
      requestId: req.requestId,
    });
    return;
  }

  if (error instanceof ZodError) {
    res.status(422).json({
      error: { code: 'validation_failed', message: error.issues[0]?.message ?? 'Invalid request.', details: error.flatten() },
      requestId: req.requestId,
    });
    return;
  }

  const mysqlError = error as MysqlError;
  if (mysqlError.code === 'ER_DUP_ENTRY') {
    res.status(409).json({
      error: { code: 'duplicate', message: 'A record with these unique details already exists.' },
      requestId: req.requestId,
    });
    return;
  }
  if (mysqlError.code === 'ER_ROW_IS_REFERENCED_2') {
    res.status(409).json({
      error: { code: 'in_use', message: 'This record is referenced by other records and cannot be removed.' },
      requestId: req.requestId,
    });
    return;
  }
  if (mysqlError.code === 'ER_NO_REFERENCED_ROW_2') {
    res.status(400).json({
      error: { code: 'invalid_reference', message: 'A linked record does not exist.' },
      requestId: req.requestId,
    });
    return;
  }
  if (mysqlError.code === 'ECONNREFUSED' || mysqlError.code === 'ER_ACCESS_DENIED_ERROR' || mysqlError.code === 'ER_BAD_DB_ERROR') {
    logger.error({ err: mysqlError, requestId: req.requestId }, 'Database unavailable');
    res.status(503).json({
      error: {
        code: 'database_unavailable',
        message: 'The database is unavailable. Check the MySQL connection settings and that migrations have been run.',
      },
      requestId: req.requestId,
    });
    return;
  }
  if ((error as { type?: string }).type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'bad_json', message: 'Request body is not valid JSON.' }, requestId: req.requestId });
    return;
  }
  if ((error as { type?: string }).type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'payload_too_large', message: 'Request body is too large.' }, requestId: req.requestId });
    return;
  }

  logger.error({ err: error, requestId: req.requestId, url: req.originalUrl }, 'Unhandled request error');
  res.status(500).json({
    error: {
      code: 'internal_error',
      message: env.isProduction ? 'Something went wrong. Please try again.' : (error as Error).message || 'Internal server error.',
    },
    requestId: req.requestId,
  });
};
