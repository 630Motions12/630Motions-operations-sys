import type { ApiResponse, AuthUser, PageMeta } from '../lib/types';

const AUTH_EXPIRED_EVENT = 'auth:expired';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(message: string, status: number, code = 'request_failed', details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let accessToken: string | null = null;
let refreshPromise: Promise<{ accessToken: string; user: AuthUser } | null> | null = null;

export const setAccessToken = (token: string | null): void => {
  accessToken = token;
};

export const onAuthExpired = (handler: () => void): (() => void) => {
  window.addEventListener(AUTH_EXPIRED_EVENT, handler);
  return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handler);
};

type QueryParams = Record<string, string | number | boolean | undefined | null>;

function withQuery(path: string, params?: QueryParams): string {
  if (!params) return path;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `${path}${path.includes('?') ? '&' : '?'}${query}` : path;
}

async function parseError(response: Response): Promise<never> {
  let message = `Request failed with status ${response.status}.`;
  let code = 'request_failed';
  let details: unknown;
  try {
    const body = (await response.json()) as { error?: { message?: string; code?: string; details?: unknown } };
    message = body.error?.message ?? message;
    code = body.error?.code ?? code;
    details = body.error?.details;
  } catch {
    // Non-JSON error body.
  }
  throw new ApiError(message, response.status, code, details);
}

async function rawRequest<T>(path: string, init: RequestInit, retry: boolean): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);

  const response = await fetch(`/api${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });

  if (response.status === 401 && retry && !path.startsWith('/auth/')) {
    const session = await refreshSession();
    if (session) {
      accessToken = session.accessToken;
      return rawRequest<T>(path, init, false);
    }
    window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
  }

  if (!response.ok) await parseError(response);
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export async function publicRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const response = await fetch(`/api/public${path}`, { ...init, headers, credentials: 'omit' });
  if (!response.ok) await parseError(response);
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  const body = (text ? JSON.parse(text) : undefined) as ApiResponse<T> | undefined;
  return body?.data as T;
}

const REFRESH_LOCK_KEY = '630motions:refresh-lock';

async function withRefreshLock<T>(work: () => Promise<T>): Promise<T> {
  const locks = (navigator as Navigator & {
    locks?: { request: (name: string, callback: () => Promise<T>) => Promise<T> };
  }).locks;
  if (locks?.request) return locks.request(REFRESH_LOCK_KEY, work);

  try {
    const owner = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      const raw = window.localStorage.getItem(REFRESH_LOCK_KEY);
      const lock = raw ? JSON.parse(raw) as { owner?: string; expiresAt?: number } : null;
      if (!lock || !lock.expiresAt || lock.expiresAt <= Date.now()) {
        const value = JSON.stringify({ owner, expiresAt: Date.now() + 15_000 });
        window.localStorage.setItem(REFRESH_LOCK_KEY, value);
        if (window.localStorage.getItem(REFRESH_LOCK_KEY) === value) {
          try {
            return await work();
          } finally {
            if (window.localStorage.getItem(REFRESH_LOCK_KEY) === value) window.localStorage.removeItem(REFRESH_LOCK_KEY);
          }
        }
      }
      await new Promise((resolve) => window.setTimeout(resolve, 50));
    }
  } catch {
    return work();
  }
  return work();
}

export function refreshSession(): Promise<{ accessToken: string; user: AuthUser } | null> {
  if (!refreshPromise) {
    const promise = withRefreshLock(() => fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) return null;
        const body = (await response.json()) as ApiResponse<{ accessToken: string; user: AuthUser }>;
        if (!body.data?.accessToken) return null;
        accessToken = body.data.accessToken;
        return body.data;
      })
      .catch(() => null))
      .finally(() => {
        if (refreshPromise === promise) refreshPromise = null;
      });
    refreshPromise = promise;
  }
  return refreshPromise;
}

async function downloadFile(path: string, fallbackName: string): Promise<void> {
  const request = async (retry: boolean): Promise<Response> => {
    const headers = new Headers();
    if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
    const response = await fetch(`/api${path}`, { headers, credentials: 'include' });
    if (response.status === 401 && retry) {
      const session = await refreshSession();
      if (session) {
        accessToken = session.accessToken;
        return request(false);
      }
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    }
    if (!response.ok) await parseError(response);
    return response;
  };

  const response = await request(true);
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const filename = disposition.match(/filename="([^"]+)"/)?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function uploadFile<T>(path: string, file: File, retry: boolean): Promise<T> {
  const headers = new Headers();
  headers.set('Content-Type', file.type || 'application/octet-stream');
  headers.set('X-File-Name', encodeURIComponent(file.name));
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);

  const response = await fetch(`/api${path}`, { method: 'PUT', headers, body: file, credentials: 'include' });

  if (response.status === 401 && retry) {
    const session = await refreshSession();
    if (session) {
      accessToken = session.accessToken;
      return uploadFile<T>(path, file, false);
    }
    window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
  }

  if (!response.ok) await parseError(response);
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export const api = {
  get: <T>(path: string, params?: QueryParams): Promise<ApiResponse<T>> => rawRequest(withQuery(path, params), { method: 'GET' }, true),
  download: (path: string, params?: QueryParams, fallbackName = 'export.csv'): Promise<void> =>
    downloadFile(withQuery(path, params), fallbackName),
  upload: <T>(path: string, file: File): Promise<ApiResponse<T>> => uploadFile<ApiResponse<T>>(path, file, true),
  post: <T>(path: string, body?: unknown): Promise<ApiResponse<T>> =>
    rawRequest(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }, true),
  patch: <T>(path: string, body?: unknown): Promise<ApiResponse<T>> =>
    rawRequest(path, { method: 'PATCH', body: body === undefined ? undefined : JSON.stringify(body) }, true),
  put: <T>(path: string, body?: unknown): Promise<ApiResponse<T>> =>
    rawRequest(path, { method: 'PUT', body: body === undefined ? undefined : JSON.stringify(body) }, true),
  delete: (path: string): Promise<void> => rawRequest<void>(path, { method: 'DELETE' }, true),
  login: (identifier: string, password: string): Promise<ApiResponse<{ accessToken: string; user: AuthUser }>> =>
    rawRequest('/auth/login', { method: 'POST', body: JSON.stringify({ identifier, password }) }, false),
  logout: (): Promise<void> => rawRequest('/auth/logout', { method: 'POST' }, false),
  changePassword: (currentPassword: string, newPassword: string): Promise<ApiResponse<{ accessToken: string; user: AuthUser }>> =>
    rawRequest('/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) }, false),
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}

export type { PageMeta };
