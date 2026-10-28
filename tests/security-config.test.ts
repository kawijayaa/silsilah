import { afterEach, expect, it, vi } from 'vitest';
import { config } from '../src/lib/auth';

afterEach(() => vi.unstubAllEnvs());

const production = (family: string, admin = 'isolated-admin-test-password') => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('SESSION_SECRET', 'isolated-security-test-secret-do-not-use-in-production');
  vi.stubEnv('ADMIN_USERNAME', 'audit-owner');
  vi.stubEnv('ADMIN_PASSWORD', admin);
  vi.stubEnv('FAMILY_USERNAME', family ? 'audit-family' : '');
  vi.stubEnv('FAMILY_PASSWORD', family);
};

it('production rejects a weak shared family password', () => {
  production('x');
  expect(() => config()).toThrow();
  production('short-pw');
  expect(() => config()).toThrow();
  production('a-long-shared-family-password');
  expect(config().viewerPassword).toBe('a-long-shared-family-password');
  production('');
  expect(config().viewer).toBe('');
});

it('production rejects the published demo credentials', () => {
  production('keluarga123');
  expect(() => config()).toThrow();
  production('', 'admin12345');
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
