import { NextRequest } from 'next/server';
import { z } from 'zod';
import { withRequestData } from '@/lib/request-data';
import { requireFresh } from '@/lib/auth';
import { authorized, body, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { findAccount } from '@/lib/accounts';
import {
  createInvite,
  deletePasskey,
  HELPER_INVITE_MS,
  helperCreator,
  listDevices,
  listPasskeys,
  revokeDevice,
} from '@/lib/devices';
import { isHousehold } from '@/lib/member-access';
import {
  activeRecoveryCode,
  auditAccess,
  createRecoveryCode,
  helpedBy,
  helpersOf,
  isHelper,
  listAccess,
  markAccessSeen,
  recordAccess,
} from '@/lib/recovery';
import { readFamily, writable } from '@/lib/store';
import type { Account } from '@/lib/accounts';
export const runtime = 'nodejs';
/** Everything here is about the signed-in family account, or relatives it is trusted to help. */
async function ownAccount() {
  const session = await authorized();
  if (session.role !== 'family' || !session.userId)
    throw new HttpError(403, 'Halaman ini hanya untuk akun keluarga.');
  const account = await findAccount(session.userId);
  if (!account) throw new HttpError(401, 'Silakan masuk kembali.');
  return { session, account };
}
export const GET = withRequestData(async (req: NextRequest) => {
  try {
    const { session, account } = await ownAccount();
    const visible = (await listAccess(account.id))
      // The device that caused an event does not need to be told about it.
      .filter((event) => !event.device_id || event.device_id !== session.deviceId);
    const events = visible.map(({ id, kind, actor, detail, device_id, created_at, seen_at }) => ({
      id,
      kind,
      actor,
      detail,
      deviceId: device_id,
      createdAt: created_at,
      seen: !!seen_at,
    }));
    if (req.nextUrl.searchParams.get('baru') === '1')
      return json({ events: events.filter((event) => !event.seen).slice(0, 5) });
    const names = new Map(
      (await readFamily()).people.filter((p) => !p.archived).map((p) => [p.id, p.name]),
    );
    const nameOf = (other: Account | null) =>
      other &&
      ((other.member_ids || [])
        .map((id) => names.get(id))
        .filter(Boolean)
        .join(', ') ||
        other.username);
    const [devices, passkeys, code, helpers, helping] = await Promise.all([
      listDevices(account.id),
      listPasskeys(account.id),
      activeRecoveryCode(account.id),
      helpersOf(account.id),
      helpedBy(account.id),
    ]);
    const describe = async (ids: string[]) =>
      (await Promise.all(ids.map((id) => findAccount(id))))
        .filter((other) => other?.active && other.role === 'family')
        .map((other) => ({ accountId: other!.id, name: nameOf(other)! }));
    return json({
      username: account.username,
      members: (account.member_ids || []).map((id) => names.get(id)).filter(Boolean),
      household: isHousehold(account.member_ids),
      writable: writable(),
      devices: devices.map((d) => ({
        id: d.id,
        label: d.label,
        lastSeenAt: d.last_seen_at,
        current: d.id === session.deviceId,
      })),
      passkeys: passkeys.map((p) => ({ id: p.id, label: p.label, createdAt: p.created_at })),
      code: code ? { createdAt: code.created_at } : null,
      helpers: await describe(helpers.map((helper) => helper.helper_id)),
      helping: await describe(helping.map((helper) => helper.account_id)),
      events: events.slice(0, 10),
    });
  } catch (e) {
    return errorResponse(e);
  }
});
export const POST = withRequestData(async (req: NextRequest) => {
  try {
    originCheck(req);
    const { session, account } = await ownAccount();
    if (!writable()) throw new HttpError(403, 'Demo ini hanya dapat dibaca.');
    const input = z
      .object({
        action: z.enum(['seen', 'revoke', 'delete-passkey', 'create-code', 'help']),
        id: z.string().min(1).max(1000).optional(),
        ids: z.array(z.uuid()).max(5).default([]),
      })
      .parse(await body(req, 3000));
    if (input.action === 'seen') {
      await markAccessSeen(account.id, input.ids);
      return json({ ok: true });
    }
    // Signing out a stranger's device must work at once, even from a phone without a passkey.
    if (input.action === 'revoke') {
      if (!input.id || !(await revokeDevice(input.id, account.id)))
        throw new HttpError(404, 'Perangkat tidak ditemukan.');
      await auditAccess(session.username, `Mengeluarkan perangkat akun ${account.username}`);
      return json({ ok: true });
    }
    requireFresh(session);
    if (input.action === 'delete-passkey') {
      if (!input.id || !(await deletePasskey(input.id, account.id)))
        throw new HttpError(404, 'Sidik jari tidak ditemukan.');
      return json({ ok: true });
    }
    if (input.action === 'create-code') {
      const code = await createRecoveryCode(account.id, account.username);
      await recordAccess(account.id, 'code', account.username, '', session.deviceId || null);
      await auditAccess(session.username, `Membuat kode pemulihan akun ${account.username}`);
      return json({ code });
    }
    const target = input.id ? await findAccount(input.id) : null;
    // The same answer for unknown and unhelped accounts, so ids cannot be probed.
    if (
      !target ||
      !target.active ||
      target.role !== 'family' ||
      !(await isHelper(target.id, account.id))
    )
      throw new HttpError(403, 'Anda belum ditunjuk untuk membantu anggota ini.');
    const { token, invite } = await createInvite(
      target.id,
      helperCreator(account.username),
      HELPER_INVITE_MS,
    );
    await auditAccess(session.username, `Membantu akun ${target.username} masuk kembali`);
    return json({ token, expiresAt: invite.expires_at });
  } catch (e) {
    return errorResponse(e);
  }
});
