import { NextRequest } from 'next/server';
import { z } from 'zod';
import { withRequestData } from '@/lib/request-data';
import { authorized, body, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { findAccount } from '@/lib/accounts';
import {
  cancelInvites,
  createInvite,
  deletePasskey,
  INVITE_MS,
  listDevices,
  listInvites,
  listPasskeys,
  revokeAccountDevices,
  revokeDevice,
} from '@/lib/devices';
import {
  activeRecoveryCode,
  auditAccess,
  createRecoveryCode,
  deleteRecoveryCodes,
  helpersOf,
  invitedByHelper,
  MAX_HELPERS,
  recordAccess,
  setHelpers,
} from '@/lib/recovery';
import { writable } from '@/lib/store';
export const runtime = 'nodejs';
/** Admin accounts only have passkeys; invites and devices are for family accounts. */
async function accountFor(id: unknown, familyOnly: boolean) {
  const account = typeof id === 'string' ? await findAccount(id) : null;
  if (!account) throw new HttpError(404, 'Akun tidak ditemukan.');
  if (familyOnly && account.role !== 'family')
    throw new HttpError(400, 'Undangan perangkat hanya untuk akun keluarga.');
  return account;
}
/** Administrators see each account's devices, passkeys and pending invite. */
export const GET = withRequestData(async (req: NextRequest) => {
  try {
    await authorized(true);
    const account = await accountFor(req.nextUrl.searchParams.get('account'), false);
    const [devices, passkeys, invites, code, helpers] = await Promise.all([
      listDevices(account.id),
      listPasskeys(account.id),
      listInvites(account.id),
      activeRecoveryCode(account.id),
      helpersOf(account.id),
    ]);
    return json({
      devices: devices.map((d) => ({
        id: d.id,
        label: d.label,
        method: d.method,
        createdAt: d.created_at,
        lastSeenAt: d.last_seen_at,
        expiresAt: Math.min(d.expires_at, d.last_seen_at + d.idle_ms),
      })),
      passkeys: passkeys.map((p) => ({
        id: p.id,
        label: p.label,
        createdAt: p.created_at,
        lastUsedAt: p.last_used_at,
      })),
      invite: invites.length ? { expiresAt: Math.max(...invites.map((i) => i.expires_at)) } : null,
      code: code ? { createdAt: code.created_at } : null,
      helperIds: helpers.map((helper) => helper.helper_id),
    });
  } catch (e) {
    return errorResponse(e);
  }
});
export const POST = withRequestData(async (req: NextRequest) => {
  try {
    originCheck(req);
    const session = await authorized(true);
    if (!writable()) throw new HttpError(403, 'Demo ini hanya dapat dibaca.');
    const input = z
      .object({
        action: z.enum([
          'invite',
          'cancel-invite',
          'revoke',
          'revoke-all',
          'delete-passkey',
          'create-code',
          'delete-code',
          'set-helpers',
        ]),
        helperIds: z.array(z.string().min(1).max(100)).max(MAX_HELPERS).optional(),
        accountId: z.string().min(1).max(100),
        id: z.string().min(1).max(1000).optional(),
      })
      .parse(await body(req, 3000));
    const account = await accountFor(input.accountId, input.action !== 'delete-passkey');
    if (input.action === 'invite') {
      if (!account.active) throw new HttpError(400, 'Aktifkan akun sebelum membuat undangan.');
      // The token is shown once; only its hash is stored.
      const { token } = await createInvite(account.id, session.username);
      await auditAccess(session.username, `Membuat undangan perangkat akun ${account.username}`);
      return json({ token, expiresAt: Date.now() + INVITE_MS });
    }
    if (input.action === 'create-code') {
      if (!account.active) throw new HttpError(400, 'Aktifkan akun sebelum membuat kode.');
      const code = await createRecoveryCode(account.id, session.username);
      await recordAccess(account.id, 'code', session.username, '');
      await auditAccess(session.username, `Membuat kode pemulihan akun ${account.username}`);
      return json({ code });
    }
    if (input.action === 'set-helpers') {
      const ids = [...new Set(input.helperIds || [])];
      for (const id of ids) {
        const helper = await findAccount(id);
        if (!helper || !helper.active || helper.role !== 'family' || helper.id === account.id)
          throw new HttpError(400, 'Pilih akun keluarga lain yang aktif sebagai pembantu.');
      }
      // A relative who is no longer trusted must not leave a working link behind.
      if (
        (await setHelpers(account.id, ids)) &&
        (await listInvites(account.id)).some((invite) => invitedByHelper(invite.created_by))
      )
        await cancelInvites(account.id);
      await auditAccess(session.username, `Mengatur pembantu masuk akun ${account.username}`);
      return json({ ok: true });
    }
    if (input.action === 'delete-code') await deleteRecoveryCodes(account.id);
    else if (input.action === 'cancel-invite') await cancelInvites(account.id);
    else if (input.action === 'revoke-all') await revokeAccountDevices(account.id);
    else if (!input.id) throw new HttpError(400, 'Pilih perangkat.');
    else if (input.action === 'revoke') {
      if (!(await revokeDevice(input.id, account.id)))
        throw new HttpError(404, 'Perangkat tidak ditemukan.');
    } else if (!(await deletePasskey(input.id, account.id)))
      throw new HttpError(404, 'Sidik jari tidak ditemukan.');
    const done = {
      'cancel-invite': 'Membatalkan undangan perangkat',
      'delete-code': 'Menghapus kode pemulihan',
      'revoke-all': 'Mengeluarkan semua perangkat',
      revoke: 'Mengeluarkan perangkat',
      'delete-passkey': 'Menghapus sidik jari',
    }[input.action];
    await auditAccess(session.username, `${done} akun ${account.username}`);
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
});
