import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Family } from './types';
import { HttpError } from './http';
import { todayInJakarta } from './dates';
import { normalizeEducation, sortEducation } from './profile-fields';
import { tidyName } from './person-names';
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
  .refine((e) => !e.startYear || !e.endYear || e.endYear >= e.startYear, {
    error: 'Tahun akhir harus setelah tahun mulai.',
    path: ['endYear'],
  });
export const personSchema = z.object({
  name: text(120).min(1).transform(tidyName),
  nickname: text(80).transform(tidyName),
  nicknames: z.array(text(80).min(1).transform(tidyName)).max(20).default([]),
  /** Always derived from the family tree, so incoming values are ignored. */
  branchIds: z
    .unknown()
    .default([])
    .transform((): string[] => []),
  gender: z.enum(['male', 'female', 'unknown']),
  dob: text(10).refine(
    (v) => !v || /^\d{4}(-\d{2}(-\d{2})?)?$/.test(v),
    'Tanggal lahir tidak valid.',
  ),
  /** Fields added later are optional: absent keeps what is recorded. */
  dobApprox: z.boolean().optional(),
  dodApprox: z.boolean().optional(),
  birthplace: text().optional(),
  burialPlace: text().optional(),
  contactsPrivate: z.boolean().optional(),
  /** Absent stays absent, so saving older records never invents a change; empty clears it. */
  birthOrder: z
    .union([z.number().int().min(1).max(30), z.literal(''), z.null()])
    .transform((value) => value || null)
    .optional(),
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
export function validateDate(dob: string) {
  if (!dob) return;
  const [y, m, d] = dob.split('-').map(Number);
  if (
    y < 1 ||
    (m !== undefined && (m < 1 || m > 12)) ||
    (d !== undefined && (d < 1 || d > new Date(Date.UTC(y, m, 0)).getUTCDate()))
  )
    throw new HttpError(400, 'Tanggal lahir tidak valid.');
  const today = todayInJakarta().slice(0, dob.length);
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
const partialDate = /^\d{4}(-\d{2}(-\d{2})?)?$/;
export const weddingDate = text(10).superRefine((value, context) => {
  if (!value) return;
  try {
    if (!partialDate.test(value)) throw new Error();
    validateDate(value);
  } catch {
    context.addIssue({ code: 'custom', message: 'Tanggal menikah tidak valid.' });
  }
});
/** How a new member joins the tree, relative to an existing member. */
export const memberLinkSchema = z.object({
  as: z.enum(['child', 'parent', 'partner']),
  of: z.string().min(1).max(100),
  type: z.enum(['biological', 'adoptive', 'unspecified']).default('biological'),
  /** The other parent, when adding a child with both parents known. */
  coParent: z.string().min(1).max(100).optional(),
  /** When adding a second parent: the first one, if the two are a couple. */
  partner: z.string().min(1).max(100).optional(),
  married: weddingDate.optional(),
});
export type MemberLink = z.infer<typeof memberLinkSchema>;
export function assertMemberLink(f: Family, link: MemberLink) {
  const active = (id: string) => f.people.some((p) => p.id === id && !p.archived);
  if (!active(link.of)) throw new HttpError(404, 'Anggota tidak ditemukan.');
  if (link.as === 'parent') assertBiologicalParentSlot(f, link.of, link.type);
  if (
    link.partner !== undefined &&
    (link.as !== 'parent' ||
      !active(link.partner) ||
      !f.parents.some((e) => e.child === link.of && e.parent === link.partner))
  )
    throw new HttpError(400, 'Orang tua lain tidak ditemukan.');
  if (link.coParent === undefined) return;
  if (link.as !== 'child')
    throw new HttpError(400, 'Orang tua kedua hanya berlaku untuk anak baru.');
  if (link.coParent === link.of) throw new HttpError(400, 'Pilih dua orang tua yang berbeda.');
  if (!active(link.coParent)) throw new HttpError(404, 'Anggota tidak ditemukan.');
}
const arePartners = (f: Family, a: string, b: string) =>
  f.partners.some((e) => [e.a, e.b].includes(a) && [e.a, e.b].includes(b));
export function addPartner(f: Family, a: string, b: string, former: boolean, married = '') {
  if (a === b) throw new HttpError(400, 'Pilih dua anggota berbeda.');
  if (![a, b].every((id) => f.people.some((p) => p.id === id && !p.archived)))
    throw new HttpError(400, 'Anggota tidak ditemukan.');
  if (arePartners(f, a, b)) throw new HttpError(409, 'Hubungan pasangan sudah ada.');
  f.partners.push({ id: randomUUID(), a, b, former, ...(married ? { married } : {}) });
}
/** Connects a member already in `f.people` to the existing members named by the link. */
export function linkNewMember(f: Family, personId: string, link: MemberLink) {
  assertMemberLink(f, link);
  const other = f.people.find((p) => p.id === link.of)!;
  const coParent = f.people.find((p) => p.id === link.coParent);
  if (link.as === 'partner') {
    addPartner(f, other.id, personId, false, link.married);
  } else {
    const [parent, child] = link.as === 'child' ? [other.id, personId] : [personId, other.id];
    assertParentLink(f, parent, child, link.type);
    f.parents.push({ id: randomUUID(), parent, child, type: link.type });
    if (coParent) {
      assertParentLink(f, coParent.id, personId, link.type);
      f.parents.push({ id: randomUUID(), parent: coParent.id, child: personId, type: link.type });
    }
  }
  // The two parents may be recorded as a couple already.
  if (link.partner && !arePartners(f, link.partner, personId))
    addPartner(f, link.partner, personId, false, link.married);
  return coParent ? [other, coParent] : [other];
}
/** Archived parents do not count: the link of a hidden duplicate cannot be removed in the app. */
function assertBiologicalParentSlot(f: Family, child: string, type: string) {
  if (type !== 'biological') return;
  const active = new Set(f.people.filter((p) => !p.archived).map((p) => p.id));
  const parents = new Set(
    f.parents
      .filter((e) => e.child === child && e.type === 'biological' && active.has(e.parent))
      .map((e) => e.parent),
  );
  if (parents.size >= 2) throw new HttpError(409, TWO_BIOLOGICAL_PARENTS);
}
export const TWO_BIOLOGICAL_PARENTS =
  'Anak ini sudah memiliki dua orang tua biologis. Pilih jenis hubungan lain atau hapus salah satunya.';
export const PARENT_LINK_EXISTS =
  'Hubungan orang tua dan anak ini sudah dicatat. Hapus dulu untuk mengganti jenisnya.';
/** Rules for a new link only; contradictory links already stored keep working. */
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
  if (
    type !== 'guardian' &&
    f.parents.some((e) => e.parent === parent && e.child === child && e.type !== 'guardian')
  )
    throw new HttpError(409, PARENT_LINK_EXISTS);
  assertBiologicalParentSlot(f, child, type);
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
