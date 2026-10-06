import { defineConfig } from '@playwright/test';
import demo from './playwright.demo.config';
export default defineConfig({
  ...demo,
  testMatch: 'audit.spec.ts',
  outputDir: 'test-results/ui-audit',
  timeout: 120000,
});
