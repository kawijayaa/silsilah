import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Education, Family } from './types';
import { HttpError } from './http';
import { educationLevels, normalizeEducation, sortEducation } from './profile-fields';
const text = (n = 300) => z.string().trim().max(n);
const year = z
  .string()
  .regex(/^$|^[0-9]{4}$/)
  .refine((v) => !v || Number(v) > 0);
const educationSchema = z
  .object({
    institution: text(),
    qualification: text(),
    years: text(60).default(''),
    level: text(30).default(''),
    startYear: year.optional(),
    endYear: year.optional(),
  })
  .transform(normalizeEducation)
  .refine(
    (e) => !e.endYear || (!!e.startYear && e.endYear >= e.startYear),
    'Tahun akhir harus setelah tahun mulai.',
  );
export const personSchema = z.object({
  name: text(120).min(1),
  nickname: text(80),
  nicknames: z.array(text(80).min(1)).max(20).default([]),
  branchIds: z.array(text(100).min(1)).max(50).default([]),
  gender: z.enum(['male', 'female', 'unknown']),
  dob: text(10).refine(
    (v) => !v || /^\d{4}(-\d{2}(-\d{2})?)?$/.test(v),
    'Tanggal lahir tidak valid',
  ),
  residence: text(),
  email: z
    .string()
    .trim()
    .max(254)
    .refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))
    .default(''),
  phone: text(40)
    .refine((v) => !v || /^[+0-9() .-]+$/.test(v))
    .default(''),
  socialLinks: z
    .array(
      z.object({
        label: text(60).min(1),
        url: z
          .string()
          .trim()
          .max(500)
          .url()
          .refine((v) => /^https?:\/\//i.test(v)),
      }),
    )
    .max(10)
    .default([]),
  occupation: text(),
  biography: text(3000),
  deceased: z.boolean(),
  dod: text(10)
    .refine((v) => !v || /^\d{4}(-\d{2}(-\d{2})?)?$/.test(v), 'Tanggal meninggal tidak valid.')
    .default(''),
  education: z.array(educationSchema).max(15).transform(sortEducation),
  expertise: z.array(text(60).min(1)).max(30),
  interests: z.array(text(60).min(1)).max(30),
  photo: z.string().max(1100000),
  version: z.number().int().min(0).optional(),
});
export function validateEducation(education: Education[]) {
  for (const record of education) {
    if (!record.startYear || !record.endYear)
      throw new HttpError(400, 'Isi tahun mulai dan tahun akhir pendidikan.');
    if (!educationLevels.includes(record.level as (typeof educationLevels)[number]))
      throw new HttpError(400, 'Pilih jenjang pendidikan.');
  }
}
export function validateDate(dob: string) {
  if (!dob) return;
  const [y, m, d] = dob.split('-').map(Number);
  if (
    y < 1 ||
    (m !== undefined && (m < 1 || m > 12)) ||
    (d !== undefined && (d < 1 || d > new Date(Date.UTC(y, m, 0)).getUTCDate()))
  )
    throw new HttpError(400, 'Tanggal lahir tidak valid.');
  const today = new Date().toISOString().slice(0, dob.length);
  if (dob > today) throw new HttpError(400, 'Tanggal lahir tidak boleh di masa depan.');
}
export function validateLifeDates(person: { dob: string; dod?: string; deceased: boolean }) {
  validateDate(person.dob);
  if (!person.dod) return;
  if (!person.deceased)
    throw new HttpError(400, 'Tanggal meninggal hanya untuk anggota yang sudah meninggal.');
  try {
    validateDate(person.dod);
  } catch (error) {
    if (error instanceof HttpError)
      throw new HttpError(400, error.message.replaceAll('Tanggal lahir', 'Tanggal meninggal'));
    throw error;
  }
  // Partial historical dates are allowed: reject only definitively reversed dates.
  const precision = Math.min(person.dob.length, person.dod.length);
  if (person.dob && person.dod.slice(0, precision) < person.dob.slice(0, precision))
    throw new HttpError(400, 'Tanggal meninggal tidak boleh sebelum tanggal lahir.');
}
/** How a new member joins the tree, relative to an existing member. */
export const memberLinkSchema = z.object({
  as: z.enum(['child', 'parent', 'partner']),
  of: z.string().min(1).max(100),
  type: z.enum(['biological', 'adoptive', 'unspecified']).default('biological'),
  /** The other parent, when adding a child with both parents known. */
  coParent: z.string().min(1).max(100).optional(),
});
export type MemberLink = z.infer<typeof memberLinkSchema>;
export function assertMemberLink(f: Family, link: MemberLink) {
  const active = (id: string) => f.people.some((p) => p.id === id && !p.archived);
  if (!active(link.of)) throw new HttpError(404, 'Anggota tidak ditemukan.');
  if (link.coParent === undefined) return;
  if (link.as !== 'child')
    throw new HttpError(400, 'Orang tua kedua hanya berlaku untuk anak baru.');
  if (link.coParent === link.of) throw new HttpError(400, 'Pilih dua orang tua yang berbeda.');
  if (!active(link.coParent)) throw new HttpError(404, 'Anggota tidak ditemukan.');
}
/** Connects a member already in `f.people` to the existing members named by the link. */
export function linkNewMember(f: Family, personId: string, link: MemberLink) {
  assertMemberLink(f, link);
  const other = f.people.find((p) => p.id === link.of)!;
  const coParent = f.people.find((p) => p.id === link.coParent);
  if (link.as === 'partner') {
    f.partners.push({ id: randomUUID(), a: other.id, b: personId, former: false });
  } else {
    const [parent, child] = link.as === 'child' ? [other.id, personId] : [personId, other.id];
    assertParentLink(f, parent, child, link.type);
    f.parents.push({ id: randomUUID(), parent, child, type: link.type });
    if (coParent) {
      assertParentLink(f, coParent.id, personId, link.type);
      f.parents.push({ id: randomUUID(), parent: coParent.id, child: personId, type: link.type });
    }
  }
  return coParent ? [other, coParent] : [other];
}
export function assertParentLink(f: Family, parent: string, child: string, type: string) {
  if (parent === child)
    throw new HttpError(400, 'Seseorang tidak dapat menjadi orang tuanya sendiri.');
  if (
    !f.people.some((p) => p.id === parent && !p.archived) ||
    !f.people.some((p) => p.id === child && !p.archived)
  )
    throw new HttpError(400, 'Pilih dua anggota yang masih aktif.');
  if (f.parents.some((e) => e.parent === parent && e.child === child && e.type === type))
    throw new HttpError(409, 'Hubungan tersebut sudah ada.');
  const stack = [child],
    seen = new Set<string>();
  while (stack.length) {
    const current = stack.pop()!;
    if (current === parent) throw new HttpError(400, 'Hubungan ini membuat lingkaran keturunan.');
    if (seen.has(current)) continue;
    seen.add(current);
    for (const e of f.parents)
      if (e.parent === current && (e.type === 'guardian') === (type === 'guardian'))
        stack.push(e.child);
  }
}
