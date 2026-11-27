import path from 'node:path';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({
  path: [
    path.resolve(process.cwd(), '.env'),
    path.resolve(__dirname, '../../.env'),
    path.resolve(__dirname, '../.env'),
  ],
  quiet: true,
});

const booleanFromString = z
  .enum(['true', 'false', '1', '0'])
  .optional()
  .transform((value) => value === 'true' || value === '1');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),

  DATABASE_URL: z.string().optional(),
  MYSQL_HOST: z.string().default('127.0.0.1'),
  MYSQL_PORT: z.coerce.number().int().positive().default(3306),
  MYSQL_USER: z.string().default('root'),
  MYSQL_PASSWORD: z.string().default(''),
  MYSQL_DATABASE: z.string().default('630motions'),
  MYSQL_POOL_MIN: z.coerce.number().int().min(0).default(2),
  MYSQL_POOL_MAX: z.coerce.number().int().min(1).default(10),

  JWT_ACCESS_SECRET: z.string().optional(),
  JWT_REFRESH_SECRET: z.string().optional(),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  COOKIE_SECURE: booleanFromString,

  INITIAL_ADMIN_USERNAME: z.string().optional(),
  INITIAL_ADMIN_NAME: z.string().optional(),
  INITIAL_ADMIN_PASSWORD: z.string().optional(),

  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const detail = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
  throw new Error(`Invalid environment configuration: ${detail}`);
}

const raw = parsed.data;
const isProduction = raw.NODE_ENV === 'production';
const isTest = raw.NODE_ENV === 'test';

const fallbackSecret = (purpose: string) => crypto.createHash('sha256').update(`${purpose}:${process.pid}:${Date.now()}`).digest('hex');

if (isProduction && (!raw.JWT_ACCESS_SECRET || !raw.JWT_REFRESH_SECRET)) {
  throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET are required in production.');
}

const database = raw.DATABASE_URL
  ? (() => {
      const url = new URL(raw.DATABASE_URL);
      if (!url.pathname || url.pathname === '/') {
        throw new Error('DATABASE_URL must include a database name, e.g. mysql://user:pass@host:3306/630motions');
      }
      return {
        host: url.hostname,
        port: url.port ? Number(url.port) : 3306,
        user: decodeURIComponent(url.username),
        password: decodeURIComponent(url.password),
        database: decodeURIComponent(url.pathname.replace(/^\//, '')),
      };
    })()
  : {
      host: raw.MYSQL_HOST,
      port: raw.MYSQL_PORT,
      user: raw.MYSQL_USER,
      password: raw.MYSQL_PASSWORD,
      database: raw.MYSQL_DATABASE,
    };

const cookieSecure = raw.COOKIE_SECURE ?? isProduction;

export const env = {
  nodeEnv: raw.NODE_ENV,
  isProduction,
  isTest,
  isDevelopment: raw.NODE_ENV === 'development',
  port: raw.PORT,
  clientOrigin: raw.CLIENT_ORIGIN,
  trustProxy: raw.TRUST_PROXY,
  logLevel: raw.LOG_LEVEL,
  database: {
    ...database,
    poolMin: raw.MYSQL_POOL_MIN,
    poolMax: raw.MYSQL_POOL_MAX,
  },
  auth: {
    accessSecret: raw.JWT_ACCESS_SECRET || fallbackSecret('access'),
    refreshSecret: raw.JWT_REFRESH_SECRET || fallbackSecret('refresh'),
    accessTtl: raw.ACCESS_TOKEN_TTL,
    refreshTtlDays: raw.REFRESH_TOKEN_TTL_DAYS,
    cookieSecure,
    refreshCookieName: cookieSecure ? '__Secure-630m_refresh' : '630m_refresh',
    usingFallbackSecrets: !raw.JWT_ACCESS_SECRET || !raw.JWT_REFRESH_SECRET,
  },
  initialAdmin: {
    username: raw.INITIAL_ADMIN_USERNAME,
    fullName: raw.INITIAL_ADMIN_NAME,
    password: raw.INITIAL_ADMIN_PASSWORD,
  },
} as const;

if (env.auth.usingFallbackSecrets && !isTest) {
  // eslint-disable-next-line no-console
  console.warn('[config] Using ephemeral JWT secrets. Set JWT_ACCESS_SECRET/JWT_REFRESH_SECRET in .env for stable sessions.');
}
