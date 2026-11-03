import { afterEach, expect, it, vi } from 'vitest';
import { config } from '../src/lib/auth';

afterEach(() => vi.unstubAllEnvs());

const production = (admin: string) => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('SESSION_SECRET', 'isolated-security-test-secret-do-not-use-in-production');
  vi.stubEnv('ADMIN_USERNAME', 'audit-owner');
  vi.stubEnv('ADMIN_PASSWORD', admin);
};

it('production rejects a weak admin password', () => {
  production('short-pw');
  expect(() => config()).toThrow();
  production('isolated-admin-test-password');
  expect(config().adminPassword).toBe('isolated-admin-test-password');
});

it('production rejects the published demo credentials', () => {
  production('admin12345');
  expect(() => config()).toThrow();
  production('keluarga123');
  expect(() => config()).toThrow();
});

it('production session cookies are Secure even behind TLS termination', async () => {
  const { secureCookie } = await import('../src/lib/auth');
  const { NextRequest } = await import('next/server');
  const upstream = new NextRequest('http://internal:3000/api/auth');
  vi.stubEnv('NODE_ENV', 'production');
  expect(secureCookie(upstream)).toBe(true);
  vi.stubEnv('NODE_ENV', 'development');
  expect(secureCookie(upstream)).toBe(false);
  expect(secureCookie(new NextRequest('https://example.test/api/auth'))).toBe(true);
});
