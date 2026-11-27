import fs from 'node:fs';
import path from 'node:path';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { env } from './config/env';
import { db } from './db/knex';
import { logger } from './lib/logger';
import { errorHandler, notFoundHandler } from './middleware/error.middleware';
import { requestContext } from './middleware/request-context.middleware';
import { attendanceRouter } from './modules/attendance/attendance.routes';
import { auditRouter } from './modules/audit/audit.routes';
import { authRouter } from './modules/auth/auth.routes';
import { checklistsRouter } from './modules/checklists/checklists.routes';
import { clientsRouter } from './modules/clients/clients.routes';
import { dashboardRouter } from './modules/dashboard/dashboard.routes';
import { feedbackRouter } from './modules/feedback/feedback.routes';
import { financeRouter } from './modules/finance/finance.routes';
import { hiresRouter } from './modules/hires/hires.routes';
import { inventoryRouter } from './modules/inventory/inventory.routes';
import { leaveRouter } from './modules/leave/leave.routes';
import { notificationsRouter } from './modules/notifications/notifications.routes';
import { payrollRouter, taxSettingsRouter } from './modules/payroll/payroll.routes';
import { peopleRouter } from './modules/people/people.routes';
import { projectsRouter } from './modules/projects/projects.routes';
import { publicRouter } from './modules/public/public.routes';
import { reportsRouter } from './modules/reports/reports.routes';
import { invoicesRouter, quotationsRouter, receiptsRouter } from './modules/sales/sales.routes';
import { settingsRouter } from './modules/settings/settings.routes';
import { tasksRouter } from './modules/tasks/tasks.routes';
import { usersRouter } from './modules/users/users.routes';

export function createApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.trustProxy);

  app.use(requestContext);
  app.use(
    pinoHttp({
      logger,
      autoLogging: { ignore: (req) => req.url === '/api/health' },
      customLogLevel: (_req, res, error) => (error || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
    }),
  );
  app.use(
    helmet({
      crossOriginEmbedderPolicy: false,
      contentSecurityPolicy: env.isProduction
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'"],
              imgSrc: ["'self'", 'data:', 'blob:'],
              fontSrc: ["'self'", 'data:'],
              connectSrc: ["'self'"],
              frameAncestors: ["'none'"],
              upgradeInsecureRequests: null,
            },
          }
        : false,
      hsts: false,
    }),
  );
  app.use((req, res, next) => {
    // HSTS over HTTP makes WebKit upgrade localhost assets to HTTPS.
    if (env.isProduction && req.secure) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
  app.use(
    cors({
      origin: env.clientOrigin.split(',').map((origin) => origin.trim()),
      credentials: true,
    }),
  );
  app.use(compression());
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookieParser());

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 1200,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => env.isTest,
  });
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 40,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => env.isTest,
    message: { error: { code: 'rate_limited', message: 'Too many sign-in attempts. Try again in a few minutes.' } },
  });
  const publicLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 60,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => env.isTest,
    message: { error: { code: 'rate_limited', message: 'Too many requests. Try again in a few minutes.' } },
  });

  app.get('/api/health', async (_req: Request, res: Response) => {
    const started = Date.now();
    try {
      await db.raw('SELECT 1');
      res.json({
        data: {
          status: 'ok',
          uptimeSeconds: Math.round(process.uptime()),
          database: { status: 'connected', latencyMs: Date.now() - started },
          version: process.env.npm_package_version ?? '3.1.0',
        },
      });
    } catch {
      res.status(503).json({ data: { status: 'degraded', database: { status: 'unavailable' } } });
    }
  });

  app.use('/api/auth', authLimiter, authRouter);
  app.use('/api/public', publicLimiter, (_req, res, next) => {
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  }, publicRouter);
  app.use('/api', apiLimiter);
  app.use('/api/users', usersRouter);
  app.use('/api/checklists', checklistsRouter);
  app.use('/api/clients', clientsRouter);
  app.use('/api/projects', projectsRouter);
  app.use('/api/tasks', tasksRouter);
  app.use('/api/feedback', feedbackRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/finance', financeRouter);
  app.use('/api/inventory', inventoryRouter);
  app.use('/api/hires', hiresRouter);
  app.use('/api/people', peopleRouter);
  app.use('/api/attendance', attendanceRouter);
  app.use('/api/leave', leaveRouter);
  app.use('/api/quotations', quotationsRouter);
  app.use('/api/invoices', invoicesRouter);
  app.use('/api/receipts', receiptsRouter);
  app.use('/api/payroll', payrollRouter);
  app.use('/api/tax-settings', taxSettingsRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/audit', auditRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/reports', reportsRouter);

  app.use('/api', notFoundHandler);

  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    const hashedAssetPattern = /(?:^|[/\\])[^/\\]+-[A-Za-z0-9_-]{8,}\.[A-Za-z0-9]+$/;
    const assetExtensionPattern = /\.(?:html?|js|mjs|cjs|css|map|json|txt|xml|svg|png|jpe?g|gif|webp|avif|ico|webmanifest|woff2?|ttf|otf|eot|wasm|pdf|mp4|webm|mp3|wav)$/i;
    app.use(express.static(clientDist, {
      index: false,
      maxAge: 0,
      setHeaders: (res, filePath) => {
        const cacheable = env.isProduction && hashedAssetPattern.test(filePath);
        res.setHeader('Cache-Control', cacheable ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (req.path === '/api' || req.path.startsWith('/api/')) return next();
      if (assetExtensionPattern.test(req.path)) return next();
      const isNavigation = req.get('sec-fetch-dest') === 'document';
      const acceptsHtml = req.accepts('html') !== false;
      if (!isNavigation && !acceptsHtml) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  } else if (env.isProduction) {
    logger.warn({ clientDist }, 'Client build not found. Run npm run build before starting in production.');
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

export const app = createApp();
