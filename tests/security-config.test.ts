import { afterEach, expect, it, vi } from 'vitest';
import { config } from '../src/lib/auth';

afterEach(() => vi.unstubAllEnvs());

// Audit characterization: production should eventually reject this configuration.
it('audit reproduction: production accepts a one-character shared family password', () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('SESSION_SECRET', 'isolated-security-test-secret-do-not-use-in-production');
  vi.stubEnv('ADMIN_USERNAME', 'audit-owner');
  vi.stubEnv('ADMIN_PASSWORD', 'isolated-admin-test-password');
  vi.stubEnv('FAMILY_USERNAME', 'audit-family');
  vi.stubEnv('FAMILY_PASSWORD', 'x');
  expect(config().demo).toBe(false);
  expect(config().viewerPassword).toBe('x');
});
