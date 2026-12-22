import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { addAudit } from './audit';
import { insert, remove, select, update } from './devices';
import { HttpError } from './http';
import { mutateFamily, writable } from './store';

/** Someone an admin trusts to let a relative back in, without learning any password. */
export interface Helper {
  id: string;
  account_id: string;
  helper_id: string;
  created_at: number;
}
export interface RecoveryCode {
  id: string;
  account_id: string;
  code_hash: string;
  created_by: string;
  created_at: number;
  used_at: number | null;
}
export type AccessEventKind =
  'device-invite' | 'device-helper' | 'device-recovery' | 'device-passkey' | 'passkey' | 'code';
export interface AccessEvent {
  id: string;
  account_id: string;
  kind: AccessEventKind;
  actor: string;
  detail: string;
  device_id: string | null;
  created_at: number;
  seen_at: number | null;
}
export const MAX_HELPERS = 5;

export const helpersOf = (accountId: string) => select<Helper>('helpers', 'account_id', accountId);
export const helpedBy = (helperId: string) => select<Helper>('helpers', 'helper_id', helperId);
export async function isHelper(accountId: string, helperId: string) {
  return (await helpersOf(accountId)).some((helper) => helper.helper_id === helperId);
}
export async function setHelpers(accountId: string, helperIds: string[]) {
  const current = await helpersOf(accountId);
  const wanted = new Set(helperIds.filter((id) => id !== accountId));
  const dropped = current.filter((helper) => !wanted.has(helper.helper_id));
  for (const helper of dropped) await remove('helpers', 'id', helper.id);
  for (const helper of current) wanted.delete(helper.helper_id);
  for (const helper_id of wanted)
    await insert('helpers', {
      id: randomUUID(),
      account_id: accountId,
      helper_id,
      created_at: Date.now(),
    });
  return dropped.length > 0;
}

/** Invites made by a helper are marked so that using one can name them. */
const HELPER_PREFIX = 'helper:';
export const helperCreator = (username: string) => HELPER_PREFIX + username;
export const invitedByHelper = (createdBy: string) =>
  createdBy.startsWith(HELPER_PREFIX) ? createdBy.slice(HELPER_PREFIX.length) : null;

// Crockford base32: no I, L, O or U, so a code read from paper is hard to mistype.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 16;
/** 16 characters of 5 bits: 80 bits, beyond guessing even without a rate limit. */
export function newRecoveryCode() {
  const code = [...randomBytes(CODE_LENGTH)].map((byte) => ALPHABET[byte % 32]).join('');
  return code.match(/.{4}/g)!.join('-');
}
export function normalizeRecoveryCode(input: unknown) {
  if (typeof input !== 'string' || input.length > 100) return null;
  const code = input
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  return code.length === CODE_LENGTH && [...code].every((char) => ALPHABET.includes(char))
    ? code
    : null;
}
const codeHash = (code: string) => createHash('sha256').update(`recovery:${code}`).digest('hex');
/** One code per account: a new one replaces the old, so a lost printout can be cancelled. */
export async function createRecoveryCode(accountId: string, createdBy: string) {
  const code = newRecoveryCode();
  await deleteRecoveryCodes(accountId);
  await insert('recovery_codes', {
    id: randomUUID(),
    account_id: accountId,
    code_hash: codeHash(normalizeRecoveryCode(code)!),
    created_by: createdBy,
    created_at: Date.now(),
    used_at: null,
  });
  return code;
}
export async function activeRecoveryCode(accountId: string) {
  const codes = await select<RecoveryCode>('recovery_codes', 'account_id', accountId);
  return codes.find((code) => !code.used_at) || null;
}
export async function deleteRecoveryCodes(accountId: string) {
  await remove('recovery_codes', 'account_id', accountId);
}
export async function findRecoveryCode(input: unknown) {
  const code = normalizeRecoveryCode(input);
  if (!code) return null;
  const [found] = await select<RecoveryCode>('recovery_codes', 'code_hash', codeHash(code));
  return found && !found.used_at ? found : null;
}
/** Marks the code used before anything is signed in, so it can only ever work once. */
export async function useRecoveryCode(code: RecoveryCode) {
  if (!(await update('recovery_codes', { used_at: Date.now() }, { id: code.id, used_at: null })))
    throw new HttpError(410, 'Kode ini sudah digunakan.');
}

/** Tells the account's other devices what happened. Never blocks the sign-in itself. */
export async function recordAccess(
  accountId: string,
  kind: AccessEventKind,
  actor: string,
  detail: string,
  deviceId: string | null = null,
) {
  try {
    const events = await select<AccessEvent>('access_events', 'account_id', accountId);
    for (const old of events.sort((a, b) => b.created_at - a.created_at).slice(49))
      await remove('access_events', 'id', old.id);
    await insert('access_events', {
      id: randomUUID(),
      account_id: accountId,
      kind,
      actor,
      detail: detail.slice(0, 200),
      device_id: deviceId,
      created_at: Date.now(),
      seen_at: null,
    });
  } catch {
    console.warn('Access event not recorded', { kind });
  }
}
export async function listAccess(accountId: string) {
  const events = await select<AccessEvent>('access_events', 'account_id', accountId);
  return events.sort((a, b) => b.created_at - a.created_at);
}
export async function markAccessSeen(accountId: string) {
  await update('access_events', { seen_at: Date.now() }, { account_id: accountId, seen_at: null });
}
/** Account changes appear in the admin history; a busy family record must not undo them. */
export async function auditAccess(actor: string, action: string) {
  if (!writable()) return;
  try {
    await mutateFamily((f) => addAudit(f, actor, action));
  } catch {
    console.warn('Account change not added to history');
  }
}
