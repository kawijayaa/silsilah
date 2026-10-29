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
import { forgetAccount } from '@/lib/devices';
export const runtime = 'nodejs';
export const GET = withRequestData(async () => {
  try {
    const session = await authorized(true);
    const c = config();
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
        ...(c.viewer
          ? [
              {
                id: 'env-family',
                username: c.viewer,
                role: 'family',
                member_id: null,
                active: true,
                version: 0,
                source: 'environment',
              },
            ]
          : []),
        ...(await listAccounts()).map(publicAccount),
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
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9._-]{2,49}$/)
    .optional(),
  password: z.string().min(10).max(128).optional(),
  role: z.enum(['family', 'admin']),
  memberId: z.string().max(100).nullable().optional(),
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
    if (
      input.memberId &&
      !(await readFamily()).people.some((p) => p.id === input.memberId && !p.archived)
    )
      throw new HttpError(400, 'Anggota tidak ditemukan.');
    if (input.memberIds && input.memberIds.some((id) => !familyMembers.has(id)))
      throw new HttpError(400, 'Anggota tidak ditemukan.');
    if (input.action === 'create') {
      if (!input.username) throw new HttpError(400, 'Isi nama pengguna.');
      // Family members can rely on invite links and passkeys instead of a password.
      if (!input.password && input.role === 'admin')
        throw new HttpError(400, 'Akun pengelola memerlukan kata sandi.');
      if ([c.admin, c.viewer].map((s) => s.toLowerCase()).includes(input.username))
        throw new HttpError(409, 'Nama pengguna ini dikelola melalui konfigurasi lingkungan.');
      const user = await createAccount({
        username: input.username,
        password_hash: input.password ? await passwordHash(input.password) : '',
        role: input.role,
        member_id: input.memberIds?.length === 1 ? input.memberIds[0] : input.memberId || null,
        member_ids:
          input.memberIds === undefined
            ? input.memberId
              ? [input.memberId]
              : null
            : input.memberIds,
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
    const memberIds =
      input.memberIds === undefined
        ? input.memberId === undefined
          ? previous.member_ids
          : input.memberId
            ? [input.memberId]
            : null
        : [...new Set(input.memberIds || [])];
    const assignments = memberIds?.length ? memberIds : null;
    const defaultId = input.memberId === undefined ? previous.member_id : input.memberId;
    const updated = await updateAccount(previous, {
      role: input.role,
      member_ids: assignments,
      member_id:
        input.memberIds === null || input.memberId === null
          ? null
          : assignments?.length === 1
            ? assignments[0]
            : assignments && !assignments.includes(defaultId || '')
              ? null
              : defaultId,
      active: input.active,
      ...(input.password ? { password_hash: await passwordHash(input.password) } : {}),
    });
    // Personal devices and passkeys only ever belong to active family accounts.
    if (input.role !== 'family' || !input.active) await forgetAccount(previous.id);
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
