import type { NextFunction, Request, RequestHandler, Response } from 'express';

/** Wraps async handlers so rejected promises reach the error middleware (Express 5 does this natively, kept for clarity). */
export const asyncHandler =
  (handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    handler(req, res, next).catch(next);
  };
