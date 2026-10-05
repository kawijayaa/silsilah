import { rm } from 'node:fs/promises';
import path from 'node:path';
export default async function setup() {
  // This is the isolated test store configured by playwright.config.ts.
  await rm(path.join(process.cwd(), '.data', 'e2e'), { recursive: true, force: true });
}
