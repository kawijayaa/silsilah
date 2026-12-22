import { expect, it } from 'vitest';
import { formatDate, formatDisplayDate, parseDateInput, formatTimestamp } from '../src/lib/dates';
it('formats and parses full and historical dates without timezone shifts', () => {
  expect(formatDate('1940-12-31')).toBe('31/12/1940');
  expect(formatDate('1840-02')).toBe('02/1840');
  expect(formatDate('1840')).toBe('1840');
  expect(parseDateInput('29/02/2000')).toBe('2000-02-29');
  expect(parseDateInput('29/02/1900')).toBeNull();
  expect(parseDateInput('31/04/2000')).toBeNull();
  expect(parseDateInput('00/01/2000')).toBeNull();
  expect(parseDateInput('01/00/2000')).toBeNull();
  expect(parseDateInput('01/01/0040')).toBe('0040-01-01');
  expect(parseDateInput('12/1840')).toBe('1840-12');
  expect(parseDateInput('1840')).toBe('1840');
  expect(parseDateInput('1940-12-31')).toBeNull();
  expect(parseDateInput('')).toBe('');
  expect(formatTimestamp('invalid')).toBe('');
});
it('display dates use full localized months and preserve historical precision', () => {
  expect(formatDisplayDate('1941-01-02')).toBe('2 Januari 1941');
  expect(formatDisplayDate('1941-01-02', 'en')).toBe('2 January 1941');
  expect(formatDisplayDate('1840-02')).toBe('Februari 1840');
  expect(formatDisplayDate('1840-02', 'en')).toBe('February 1840');
  expect(formatDisplayDate('1840')).toBe('1840');
  expect(formatDisplayDate('')).toBe('');
  expect(formatTimestamp('1941-01-02T12:00:00Z', 'en')).toContain('January');
});
