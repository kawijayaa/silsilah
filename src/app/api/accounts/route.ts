import { withRequestData } from '@/lib/request-data';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { authorized, body, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { config, passwordHash } from '@/lib/auth';
import {
  createAccount,
  deleteAccount,
  findAccount,
  listAccounts,
  publicAccount,
  updateAccount,
} from '@/lib/accounts';
import { readFamily, writable } from '@/lib/store';
import { forgetAccount, revokeAccountDevices } from '@/lib/devices';
import { usernamePattern } from '@/lib/usernames';
export const runtime = 'nodejs';
export const GET = withRequestData(async () => {
  try {
    const session = await authorized(true);
    const c = config();
    const names = new Map((await readFamily()).people.map((person) => [person.id, person.name]));
    return json({
      accounts: [
        {
          id: 'env-admin',
          username: c.admin,
          role: 'admin',
          member_id: null,
          active: true,
          version: 0,
          source: 'environment',
        },
        ...(await listAccounts()).map((account) => ({
          ...publicAccount(account),
          // Names for the account table; archived members are still named for admins.
          members: (account.member_ids || []).map((id) => ({ id, name: names.get(id) || null })),
        })),
      ],
      currentUserId: session.userId,
      writable: writable(),
    });
  } catch (e) {
    return errorResponse(e);
  }
});
const inputSchema = z.object({
  action: z.enum(['create', 'update']),
  id: z.string().max(100).optional(),
  version: z.number().int().optional(),
  username: z.string().trim().toLowerCase().regex(usernamePattern).optional(),
  password: z.string().min(10).max(128).optional(),
  role: z.enum(['family', 'admin']),
  memberIds: z
    .array(z.string().min(1).max(100))
    .min(1)
    .max(50)
    .transform((ids) => [...new Set(ids)])
    .nullable()
    .optional(),
  active: z.boolean().default(true),
});
export const POST = withRequestData(async (req: NextRequest) => {
  try {
    originCheck(req);
    const session = await authorized(true);
    if (!writable()) throw new HttpError(403, 'Demo ini hanya dapat dibaca.');
    const input = inputSchema.parse(await body(req, 12000)),
      c = config();
    const familyMembers = new Set(
      (await readFamily()).people.filter((person) => !person.archived).map((person) => person.id),
    );
    if (input.memberIds?.some((id) => !familyMembers.has(id)))
      throw new HttpError(400, 'Anggota tidak ditemukan.');
    if (input.action === 'create') {
      if (!input.username) throw new HttpError(400, 'Isi nama pengguna.');
      // Family members can rely on invite links and passkeys instead of a password.
      if (!input.password && input.role === 'admin')
        throw new HttpError(400, 'Akun pengelola memerlukan kata sandi.');
      if (c.admin.toLowerCase() === input.username)
        throw new HttpError(409, 'Nama pengguna ini dikelola melalui konfigurasi lingkungan.');
      const user = await createAccount({
        username: input.username,
        password_hash: input.password ? await passwordHash(input.password) : '',
        role: input.role,
        member_id: input.memberIds?.length === 1 ? input.memberIds[0] : null,
        member_ids: input.memberIds ?? null,
        active: input.active,
      });
      return json({ account: publicAccount(user) }, 201);
    }
    const previous = await findAccount(input.id || '');
    if (!previous) throw new HttpError(404, 'Akun tidak ditemukan.');
    if (input.role === 'admin' && !previous.password_hash && !input.password)
      throw new HttpError(400, 'Akun pengelola memerlukan kata sandi.');
    if (previous.version !== input.version)
      throw new HttpError(409, 'Akun telah berubah. Muat ulang daftar akun.');
    if (previous.id === session.userId && (!input.active || input.role !== 'admin'))
      throw new HttpError(
        400,
        'Anda tidak dapat menonaktifkan atau menurunkan peran akun sendiri.',
      );
    const assigned = input.memberIds === undefined ? previous.member_ids : input.memberIds;
    const memberIds = assigned?.length ? assigned : null;
    // The identity chosen last stays only while it is still one of the assigned members.
    const chosen =
      memberIds?.length === 1
        ? memberIds[0]
        : input.memberIds === null || (memberIds && !memberIds.includes(previous.member_id || ''))
          ? null
          : previous.member_id;
    const updated = await updateAccount(previous, {
      role: input.role,
      member_ids: memberIds,
      member_id: chosen,
      active: input.active,
      ...(input.password ? { password_hash: await passwordHash(input.password) } : {}),
    });
    // A role change or deactivation drops devices and passkeys; they were set up for the old role.
    if (input.role !== previous.role || !input.active) await forgetAccount(previous.id);
    // A reset often follows a lost phone, so devices signed in earlier must sign in again.
    else if (input.password) await revokeAccountDevices(previous.id);
    return json({ account: publicAccount(updated) });
  } catch (e) {
    return errorResponse(e);
  }
});

export const DELETE = withRequestData(async (req: NextRequest) => {
  try {
    originCheck(req);
    const session = await authorized(true);
    if (!writable()) throw new HttpError(403, 'Demo ini hanya dapat dibaca.');
    const input = z
      .object({ id: z.string().min(1).max(100), version: z.number().int() })
      .parse(await body(req, 3000));
    if (input.id.startsWith('env-'))
      throw new HttpError(403, 'Akun ini dikelola melalui konfigurasi lingkungan.');
    if (input.id === session.userId)
      throw new HttpError(400, 'Anda tidak dapat menghapus akun sendiri.');
    const account = await findAccount(input.id);
    if (!account) throw new HttpError(404, 'Akun tidak ditemukan.');
    if (account.version !== input.version)
      throw new HttpError(409, 'Akun telah berubah. Muat ulang daftar akun.');
    await forgetAccount(account.id);
    await deleteAccount(account);
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
});
