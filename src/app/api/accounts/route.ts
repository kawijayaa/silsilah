import { withRequestData } from '@/lib/request-data';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { authorized, body, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { config, passwordHash } from '@/lib/auth';
import {
  createAccount,
  findAccount,
  listAccounts,
  publicAccount,
  updateAccount,
} from '@/lib/accounts';
import { readFamily, writable } from '@/lib/store';
export const runtime = 'nodejs';
export const GET = withRequestData(async () => {
  try {
    await authorized(true);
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
  active: z.boolean().default(true),
});
export const POST = withRequestData(async (req: NextRequest) => {
  try {
    originCheck(req);
    const session = await authorized(true);
    if (!writable()) throw new HttpError(403, 'Demo ini hanya dapat dibaca.');
    const input = inputSchema.parse(await body(req, 5000)),
      c = config();
    if (
      input.memberId &&
      !(await readFamily()).people.some((p) => p.id === input.memberId && !p.archived)
    )
      throw new HttpError(400, 'Anggota tidak ditemukan.');
    if (input.action === 'create') {
      if (!input.username || !input.password)
        throw new HttpError(400, 'Isi nama pengguna dan kata sandi.');
      if ([c.admin, c.viewer].map((s) => s.toLowerCase()).includes(input.username))
        throw new HttpError(409, 'Nama pengguna ini dikelola melalui konfigurasi lingkungan.');
      const user = await createAccount({
        username: input.username,
        password_hash: await passwordHash(input.password),
        role: input.role,
        member_id: input.memberId || null,
        active: input.active,
      });
      return json({ account: publicAccount(user) }, 201);
    }
    const previous = await findAccount(input.id || '');
    if (!previous) throw new HttpError(404, 'Akun tidak ditemukan.');
    if (previous.version !== input.version)
      throw new HttpError(409, 'Akun telah berubah. Muat ulang daftar akun.');
    if (previous.id === session.userId && (!input.active || input.role !== 'admin'))
      throw new HttpError(
        400,
        'Anda tidak dapat menonaktifkan atau menurunkan peran akun sendiri.',
      );
    const updated = await updateAccount(previous, {
      role: input.role,
      member_id: input.memberId === undefined ? previous.member_id : input.memberId,
      active: input.active,
      ...(input.password ? { password_hash: await passwordHash(input.password) } : {}),
    });
    return json({ account: publicAccount(updated) });
  } catch (e) {
    return errorResponse(e);
  }
});
