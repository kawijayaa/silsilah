import { z } from 'zod';
import type { Family } from './types';
import { HttpError } from './http';
const text = (n = 300) => z.string().trim().max(n);
export const personSchema = z.object({
  name: text(120).min(1),
  nickname: text(80),
  gender: z.enum(['male', 'female', 'unknown']),
  dob: text(10).refine(
    (v) => !v || /^\d{4}(-\d{2}(-\d{2})?)?$/.test(v),
    'Tanggal lahir tidak valid',
  ),
  residence: text(),
  occupation: text(),
  biography: text(3000),
  deceased: z.boolean(),
  education: z
    .array(z.object({ institution: text(), qualification: text(), years: text(60) }))
    .max(15),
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
  const today = new Date().toISOString().slice(0, dob.length);
  if (dob > today) throw new HttpError(400, 'Tanggal lahir tidak boleh di masa depan.');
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
