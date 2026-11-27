import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export const requestContext = (req: Request, res: Response, next: NextFunction): void => {
  const incoming = req.header('x-request-id');
  req.requestId = incoming && incoming.length <= 36 ? incoming : crypto.randomUUID();
  res.setHeader('X-Request-Id', req.requestId);
  next();
};
