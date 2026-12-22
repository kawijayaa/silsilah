import { expect, test } from 'vitest';
import { safeNextPath, signInPath } from '../src/lib/next-path';
test('returns only to pages of this site after signing in', () => {
  for (const path of ['/', '/kelola/akun', '/?target=siti&mode=ancestors', '/usulan?of=a%2Cb'])
    expect(safeNextPath(path)).toBe(path);
  for (const value of [
    undefined,
    ['/a'],
    '',
    'kelola',
    'https://evil.invalid',
    '//evil.invalid',
    '/\\evil.invalid',
    '/\t/evil.invalid',
    '/x/..//evil.invalid',
    '/api/auth',
    '/%61pi/auth',
    '/x/../api/auth',
    '/masuk?next=/',
    '/%',
  ])
    expect(safeNextPath(value)).toBe('');
  expect(signInPath('/')).toBe('/masuk');
  expect(signInPath('//evil.invalid')).toBe('/masuk');
  expect(signInPath('/permintaan/a?b=1')).toBe('/masuk?next=%2Fpermintaan%2Fa%3Fb%3D1');
});
