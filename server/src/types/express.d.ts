import type { AuthUser } from './auth';

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      requestId: string;
      rawBody?: unknown;
    }
  }
}

export {};
