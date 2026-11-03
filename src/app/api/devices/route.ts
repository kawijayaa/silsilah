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
    const [devices, passkeys, invites] = await Promise.all([
      listDevices(account.id),
      listPasskeys(account.id),
      listInvites(account.id),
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
        action: z.enum(['invite', 'cancel-invite', 'revoke', 'revoke-all', 'delete-passkey']),
        accountId: z.string().min(1).max(100),
        id: z.string().min(1).max(1000).optional(),
      })
      .parse(await body(req, 3000));
    const account = await accountFor(input.accountId, input.action !== 'delete-passkey');
    if (input.action === 'invite') {
      if (!account.active) throw new HttpError(400, 'Aktifkan akun sebelum membuat undangan.');
      // The token is shown once; only its hash is stored.
      const { token } = await createInvite(account.id, session.username);
      return json({ token, expiresAt: Date.now() + INVITE_MS });
    }
    if (input.action === 'cancel-invite') await cancelInvites(account.id);
    else if (input.action === 'revoke-all') await revokeAccountDevices(account.id);
    else if (!input.id) throw new HttpError(400, 'Pilih perangkat.');
    else if (input.action === 'revoke') {
      if (!(await revokeDevice(input.id, account.id)))
        throw new HttpError(404, 'Perangkat tidak ditemukan.');
    } else if (!(await deletePasskey(input.id, account.id)))
      throw new HttpError(404, 'Sidik jari tidak ditemukan.');
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
});
