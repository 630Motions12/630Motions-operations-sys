import { describe, expect, it } from 'vitest';
import { buildMeta, csvEscape, parsePagination, round2, toBoolean, toCsv, toNumber } from '../src/lib/http';

describe('pagination helpers', () => {
  it('defaults and clamps page sizes', () => {
    expect(parsePagination({})).toEqual({ page: 1, pageSize: 25, offset: 0 });
    expect(parsePagination({ page: '0', pageSize: '999' })).toEqual({ page: 1, pageSize: 200, offset: 0 });
    expect(parsePagination({ page: '3', pageSize: '20' })).toEqual({ page: 3, pageSize: 20, offset: 40 });
  });

  it('builds consistent meta for empty and partial pages', () => {
    expect(buildMeta(1, 25, 0)).toEqual({ page: 1, pageSize: 25, total: 0, totalPages: 1 });
    expect(buildMeta(2, 25, 51)).toEqual({ page: 2, pageSize: 25, total: 51, totalPages: 3 });
  });
});

describe('numeric helpers', () => {
  it('rounds money to two decimals', () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(10.999)).toBe(11);
    expect(round2(-3.444)).toBe(-3.44);
  });

  it('parses numbers with a fallback', () => {
    expect(toNumber('42')).toBe(42);
    expect(toNumber('')).toBe(0);
    expect(toNumber('not a number', 7)).toBe(7);
    expect(toNumber(null, 3)).toBe(3);
  });

  it('parses booleans from common representations', () => {
    expect(toBoolean(true)).toBe(true);
    expect(toBoolean(1)).toBe(true);
    expect(toBoolean('1')).toBe(true);
    expect(toBoolean('true')).toBe(true);
    expect(toBoolean('no')).toBe(false);
    expect(toBoolean(0)).toBe(false);
  });
});

describe('CSV helpers', () => {
  it('escapes commas, quotes and newlines', () => {
    expect(csvEscape('plain')).toBe('plain');
    expect(csvEscape('a,b')).toBe('"a,b"');
    expect(csvEscape('say "hi"')).toBe('"say ""hi"""');
    expect(csvEscape('line\nbreak')).toBe('"line\nbreak"');
    expect(csvEscape(null)).toBe('');
  });

  it('joins headers and rows with CRLF', () => {
    const csv = toCsv(['Name', 'Amount'], [['Consulting, retainer', 1500]]);
    expect(csv).toBe('Name,Amount\r\n"Consulting, retainer",1500');
  });
});
