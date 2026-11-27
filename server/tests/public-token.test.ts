import { describe, expect, it } from 'vitest';
import { generatePublicToken, hashPublicToken, isValidPublicToken } from '../src/modules/collaboration/public-token';

describe('public project tokens', () => {
  it('generates URL-safe tokens with 256 bits of entropy', () => {
    const token = generatePublicToken();
    expect(token).toHaveLength(43);
    expect(isValidPublicToken(token)).toBe(true);
    expect(generatePublicToken()).not.toBe(token);
  });

  it('rejects malformed tokens', () => {
    for (const token of ['', 'short', `${'a'.repeat(42)}+`, `${'a'.repeat(44)}`, '!'.repeat(43)]) {
      expect(isValidPublicToken(token)).toBe(false);
    }
  });

  it('stores only a stable SHA-256 digest', () => {
    const token = generatePublicToken();
    const digest = hashPublicToken(token);
    expect(digest).toHaveLength(64);
    expect(digest).toMatch(/^[a-f0-9]{64}$/);
    expect(hashPublicToken(token)).toBe(digest);
    expect(digest).not.toBe(token);
  });
});
