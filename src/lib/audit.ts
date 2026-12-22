import { randomUUID } from 'node:crypto';
import type { Family } from './types';
const MAX_ENTRIES = 1000;
export function addAudit(family: Family, actor: string, action: string, person = '') {
  family.audit.push({ id: randomUUID(), at: new Date().toISOString(), actor, action, person });
  family.audit = family.audit.slice(-MAX_ENTRIES);
}
