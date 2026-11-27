import crypto from 'node:crypto';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export const isValidPublicToken = (token: string): boolean => TOKEN_PATTERN.test(token);

export const generatePublicToken = (): string => crypto.randomBytes(32).toString('base64url');

export const hashPublicToken = (token: string): string => crypto.createHash('sha256').update(token).digest('hex');
