import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { preparePhoto } from './photo-store';
import type { Family, ParentLink } from './types';
import {
  PARENT_LINK_EXISTS,
  personSchema,
  TWO_BIOLOGICAL_PARENTS,
  validateLifeDates,
  weddingDate,
} from './validation';
import { branchSchema } from './branches';
import { HttpError } from './http';
const id = z.string().trim().min(1).max(100);
const importPerson = personSchema.extend({
  id,
  nickname: personSchema.shape.nickname.default(''),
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
  branches: z.array(branchSchema).max(100).default([]),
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
    .array(
      z.object({
        id: id.optional(),
        a: id,
        b: id,
        former: z.boolean().default(false),
        married: weddingDate.optional(),
      }),
    )
    .max(15000)
    .default([]),
});
function assertAddedParents(existing: ParentLink[], added: ParentLink[]) {
  const parentsOf = new Map<string, Map<string, string>>();
  const record = (link: ParentLink) => {
    const parents = parentsOf.get(link.child) || new Map<string, string>();
    if (parents.get(link.parent) !== 'biological') parents.set(link.parent, link.type);
    parentsOf.set(link.child, parents);
    return parents;
  };
  for (const link of existing) if (link.type !== 'guardian') record(link);
  for (const link of added) {
    if (link.type === 'guardian') continue;
    const previous = parentsOf.get(link.child)?.get(link.parent);
    // An exact repeat is reported by the duplicate check that follows.
    if (previous && previous !== link.type) throw new HttpError(409, PARENT_LINK_EXISTS);
    const parents = record(link);
    if (
      link.type === 'biological' &&
      [...parents.values()].filter((type) => type === 'biological').length > 2
    )
      throw new HttpError(409, TWO_BIOLOGICAL_PARENTS);
  }
}
export function prepareImport(input: unknown, family: Family, mode: 'merge' | 'replace') {
  const parsed = importSchema.parse(input);
  const people = parsed.people.map((p) => {
    validateLifeDates(p);
    return { ...p, version: 1 };
  });
  const parents = parsed.parents.map((e) => ({ ...e, id: e.id || randomUUID() }));
  const partners = parsed.partners.map((e) => ({ ...e, id: e.id || randomUUID() }));
  const candidate = {
    branches: [...(mode === 'merge' ? family.branches || [] : []), ...parsed.branches],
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
  const branchIds = new Set<string>(),
    branchNames = new Set<string>();
  for (const branch of candidate.branches) {
    const name = branch.name.toLocaleLowerCase('id-ID');
    if (branchIds.has(branch.id) || branchNames.has(name))
      throw new HttpError(409, 'Nama cabang keluarga sudah digunakan.');
    if (
      new Set(branch.founderIds).size !== branch.founderIds.length ||
      branch.founderIds.some((id) => !personIds.has(id))
    )
      throw new HttpError(400, 'Anggota pendiri tidak ditemukan.');
    branchIds.add(branch.id);
    branchNames.add(name);
  }
  if (candidate.branches.length > 100) throw new HttpError(400, 'Maksimal 100 cabang keluarga.');
  // A backup is restored as recorded, even when older data breaks today's rules.
  if (mode === 'merge') assertAddedParents(family.parents, parents);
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
  persist = false,
) {
  const groups = new Map<string, typeof candidate.people>();
  for (const person of candidate.people)
    if (importedIds.has(person.id) && person.photo) {
      const members = groups.get(person.photo) || [];
      members.push(person);
      groups.set(person.photo, members);
    }
  const entries = [...groups];
  let index = 0;
  // Bound upload concurrency and process duplicate photos once per import.
  await Promise.all(
    Array.from({ length: Math.min(4, entries.length) }, async () => {
      while (index < entries.length) {
        const [photo, people] = entries[index++];
        const prepared = await preparePhoto(photo, { persist });
        for (const person of people) person.photo = prepared;
      }
    }),
  );
}
