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
import { createInvite, INVITE_MS } from '@/lib/devices';
import { MAX_ACCOUNT_MEMBERS } from '@/lib/member-access';
import { auditAccess } from '@/lib/recovery';
import { memberAge } from '@/lib/dates';
import { suggestUsername } from '@/lib/usernames';
import { readFamily, writable } from '@/lib/store';
import { forgetAccount, revokeAccountDevices } from '@/lib/devices';
import { usernamePattern } from '@/lib/usernames';
export const runtime = 'nodejs';
/** Living members of a branch (or everyone) whom no account is linked to yet. */
async function candidates(branch: string) {
  const linked = new Set((await listAccounts()).flatMap((account) => account.member_ids || []));
  return (await readFamily()).people
    .filter(
      (person) =>
        !person.archived &&
        !person.deceased &&
        !linked.has(person.id) &&
        (!branch || person.branchIds?.includes(branch)),
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'id'))
    .map((person) => ({
      id: person.id,
      name: person.name,
      age: memberAge(person.dob)?.min ?? null,
    }));
}
export const GET = withRequestData(async (req: NextRequest) => {
  try {
    const session = await authorized(true);
    if (req.nextUrl.searchParams.get('jenis') === 'calon')
      return json({ people: await candidates(req.nextUrl.searchParams.get('cabang') || '') });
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
    const raw = await body(req, 12000);
    if (raw?.action === 'bulk') return await inviteMany(raw, session.username);
    const input = inputSchema.parse(raw),
      c = config();
    const familyMembers = new Set(
      (await readFamily()).people.filter((person) => !person.archived).map((person) => person.id),
    );
    if (input.memberIds?.some((id) => !familyMembers.has(id)))
      throw new HttpError(400, 'Anggota tidak ditemukan.');
    if (input.role === 'family') {
      // Existing accounts that break these rules can still be disabled or have a password reset.
      const before = input.id ? (await findAccount(input.id))?.member_ids || [] : [];
      if (input.action === 'create' && !input.memberIds)
        throw new HttpError(400, 'Tautkan akun keluarga ke setidaknya satu anggota.');
      if (
        (input.memberIds?.length || 0) > MAX_ACCOUNT_MEMBERS &&
        input.memberIds!.some((id) => !before.includes(id))
      )
        throw new HttpError(400, 'Maksimal 5 anggota per akun.');
    }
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
      await auditAccess(session.username, `Membuat akun ${user.username}`);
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
    // A disabled account may be unlinked, for example after its member is archived. An active
    // one that never had a member can still have its password reset.
    const alreadyUnlinked =
      previous.role === 'family' && previous.active && !previous.member_ids?.length;
    if (
      input.role === 'family' &&
      input.active &&
      !memberIds &&
      !(alreadyUnlinked && input.memberIds === undefined)
    )
      throw new HttpError(400, 'Tautkan akun keluarga ke setidaknya satu anggota.');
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
    if (input.role !== previous.role || !input.active) await forgetAccount(previous);
    // A reset often follows a lost phone, so devices signed in earlier must sign in again.
    else if (input.password) await revokeAccountDevices(previous.id);
    await auditAccess(
      session.username,
      `${input.password ? 'Mengatur ulang kata sandi akun' : 'Mengubah akun'} ${updated.username}`,
    );
    return json({ account: publicAccount(updated) });
  } catch (e) {
    return errorResponse(e);
  }
});

/** Creates one passwordless account with an invite link for each chosen member. */
async function inviteMany(raw: unknown, actor: string) {
  const { personIds } = z
    .object({ personIds: z.array(z.string().min(1).max(100)).min(1).max(30) })
    .parse(raw);
  const available = new Map((await candidates('')).map((person) => [person.id, person]));
  const chosen = [...new Set(personIds)].map((id) => available.get(id));
  if (chosen.some((person) => !person))
    throw new HttpError(409, 'Sebagian anggota sudah memiliki akun. Muat ulang daftar.');
  const taken = [config().admin, ...(await listAccounts()).map((account) => account.username)];
  const invites: { name: string; username: string; token: string }[] = [];
  for (const person of chosen) {
    const account = await createAccount({
      username: suggestUsername(person!, taken),
      password_hash: '',
      role: 'family',
      member_id: person!.id,
      member_ids: [person!.id],
    });
    taken.push(account.username);
    const { token } = await createInvite(account.id, actor);
    invites.push({ name: person!.name, username: account.username, token });
  }
  await auditAccess(actor, `Membuat ${invites.length} akun dengan undangan`);
  return json({ invites, expiresAt: Date.now() + INVITE_MS }, 201);
}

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
    await forgetAccount(account);
    await deleteAccount(account);
    await auditAccess(session.username, `Menghapus akun ${account.username}`);
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
});
