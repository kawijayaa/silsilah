import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import type { Family } from './types';
import { personSchema, validateLifeDates } from './validation';
import { HttpError } from './http';
const id = z.string().trim().min(1).max(100);
const importPerson = personSchema.extend({
  id,
  nickname: z.string().trim().max(80).default(''),
  gender: z.enum(['male', 'female', 'unknown']).default('unknown'),
  dob: personSchema.shape.dob.default(''),
  residence: personSchema.shape.residence.default(''),
  education: personSchema.shape.education.default([]),
  occupation: personSchema.shape.occupation.default(''),
  expertise: personSchema.shape.expertise.default([]),
  interests: personSchema.shape.interests.default([]),
  photo: personSchema.shape.photo.default(''),
  biography: personSchema.shape.biography.default(''),
  deceased: z.boolean().default(false),
  archived: z.boolean().default(false),
});
export const importSchema = z.object({
  people: z.array(importPerson).min(1).max(5000),
  parents: z
    .array(
      z.object({
        id: id.optional(),
        parent: id,
        child: id,
        type: z.enum(['biological', 'adoptive', 'unspecified', 'guardian']).default('biological'),
      }),
    )
    .max(15000)
    .default([]),
  partners: z
    .array(z.object({ id: id.optional(), a: id, b: id, former: z.boolean().default(false) }))
    .max(15000)
    .default([]),
});
export type ImportData = ReturnType<typeof importSchema.parse>;
export function prepareImport(input: unknown, family: Family, mode: 'merge' | 'replace') {
  const parsed = importSchema.parse(input);
  const people = parsed.people.map((p) => {
    validateLifeDates(p);
    return { ...p, version: 1 };
  });
  const parents = parsed.parents.map((e) => ({ ...e, id: e.id || randomUUID() }));
  const partners = parsed.partners.map((e) => ({ ...e, id: e.id || randomUUID() }));
  const candidate = {
    people: [...(mode === 'merge' ? family.people : []), ...people],
    parents: [...(mode === 'merge' ? family.parents : []), ...parents],
    partners: [...(mode === 'merge' ? family.partners : []), ...partners],
  };
  if (
    candidate.people.length > 5000 ||
    candidate.parents.length > 15000 ||
    candidate.partners.length > 15000
  )
    throw new HttpError(400, 'Impor melebihi batas 5.000 anggota atau 15.000 hubungan per jenis.');
  const personIds = new Set<string>(),
    linkIds = new Set<string>();
  for (const p of candidate.people) {
    if (personIds.has(p.id)) throw new HttpError(409, 'ID anggota duplikat: ' + p.id);
    personIds.add(p.id);
  }
  const pairs = new Set<string>();
  const lineage = new Map<string, string[]>(),
    guardians = new Map<string, string[]>();
  for (const e of [...candidate.parents, ...candidate.partners]) {
    if (linkIds.has(e.id)) throw new HttpError(409, 'ID hubungan duplikat: ' + e.id);
    linkIds.add(e.id);
    const a = 'parent' in e ? e.parent : e.a,
      b = 'child' in e ? e.child : e.b;
    if (!personIds.has(a) || !personIds.has(b))
      throw new HttpError(400, 'Hubungan merujuk ID anggota yang tidak ada.');
    if (a === b) throw new HttpError(400, 'Hubungan dengan diri sendiri tidak diperbolehkan.');
    const key =
      'type' in e ? JSON.stringify([a, b, e.type]) : JSON.stringify([...[a, b].sort(), 'partner']);
    if (pairs.has(key)) throw new HttpError(409, 'Hubungan tersebut sudah ada.');
    pairs.add(key);
    if ('type' in e) {
      const adj = e.type === 'guardian' ? guardians : lineage;
      adj.set(a, [...(adj.get(a) || []), b]);
    }
  }
  // Iterative DFS handles deep ancestry without relying on the JavaScript call-stack limit.
  for (const adjacency of [lineage, guardians]) {
    const colors = new Map<string, number>();
    for (const start of personIds) {
      if (colors.get(start)) continue;
      const stack: { id: string; exit: boolean }[] = [{ id: start, exit: false }];
      while (stack.length) {
        const entry = stack.pop()!;
        if (entry.exit) {
          colors.set(entry.id, 2);
          continue;
        }
        if (colors.get(entry.id) === 1)
          throw new HttpError(400, 'Hubungan ini membuat lingkaran keturunan.');
        if (colors.get(entry.id) === 2) continue;
        colors.set(entry.id, 1);
        stack.push({ id: entry.id, exit: true });
        for (const child of adjacency.get(entry.id) || []) stack.push({ id: child, exit: false });
      }
    }
  }
  return {
    ...candidate,
    added: { people: people.length, parents: parents.length, partners: partners.length },
  };
}
export async function optimizeImportPhotos(
  candidate: ReturnType<typeof prepareImport>,
  importedIds: Set<string>,
) {
  for (const p of candidate.people) {
    if (!importedIds.has(p.id) || !p.photo) continue;
    const match = p.photo.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) throw new HttpError(400, 'Gunakan foto JPG, PNG, atau WebP.');
    try {
      const photo = await sharp(Buffer.from(match[2], 'base64'), { limitInputPixels: 20000000 })
        .rotate()
        .resize(600, 600, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 78 })
        .toBuffer();
      p.photo = `data:image/webp;base64,${photo.toString('base64')}`;
    } catch {
      throw new HttpError(400, 'Foto tidak dapat dibaca. Gunakan gambar yang lebih kecil.');
    }
  }
}
