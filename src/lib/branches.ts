import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import type { Family, FamilyBranch, Summary } from './types';
import { HttpError } from './http';
export type BranchView = FamilyBranch & {
  founders: Summary[];
  count: number;
  startingPerson: Summary | null;
};
export const branchSchema = z.object({
  id: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1).max(120),
  founderIds: z.array(z.string().trim().min(1).max(100)).min(1).max(2),
  includeSpouses: z.boolean().default(false),
  version: z.number().int().min(1).default(1),
});
/** Membership derives from ancestry; guardians and a spouse's separate lineage are excluded. */
export function updateBranchMembership(family: Family): Family {
  const children = new Map<string, string[]>(),
    spouses = new Map<string, string[]>();
  const people = new Map(family.people.map((person) => [person.id, person]));
  for (const person of family.people) person.branchIds = [];
  for (const edge of family.parents)
    if (edge.type !== 'guardian')
      children.set(edge.parent, [...(children.get(edge.parent) || []), edge.child]);
  for (const pair of family.partners)
    if (!pair.former) {
      spouses.set(pair.a, [...(spouses.get(pair.a) || []), pair.b]);
      spouses.set(pair.b, [...(spouses.get(pair.b) || []), pair.a]);
    }
  for (const branch of family.branches || []) {
    const descendants = new Set(branch.founderIds),
      queue = [...descendants];
    for (let i = 0; i < queue.length; i++)
      for (const child of children.get(queue[i]) || [])
        if (!descendants.has(child)) {
          descendants.add(child);
          queue.push(child);
        }
    const members = new Set(descendants);
    if (branch.includeSpouses)
      for (const id of descendants) for (const spouse of spouses.get(id) || []) members.add(spouse);
    for (const id of members) people.get(id)?.branchIds!.push(branch.id);
  }
  return family;
}
export function validateBranchAssignments(family: Pick<Family, 'branches'>, ids: string[]) {
  const valid = new Set((family.branches || []).map((branch) => branch.id));
  if (new Set(ids).size !== ids.length || ids.some((id) => !valid.has(id)))
    throw new HttpError(400, 'Cabang keluarga tidak valid.');
}
export function saveBranch(
  family: Family,
  input: Omit<FamilyBranch, 'id' | 'version'> & { id?: string; version?: number },
) {
  const branches = (family.branches ||= []);
  const existing = input.id ? branches.find((branch) => branch.id === input.id) : undefined;
  if (input.id && !existing) throw new HttpError(404, 'Cabang keluarga tidak ditemukan.');
  if (existing && existing.version !== input.version)
    throw new HttpError(409, 'Cabang keluarga telah berubah. Muat ulang sebelum mengedit.');
  if (!existing && branches.length >= 100)
    throw new HttpError(400, 'Maksimal 100 cabang keluarga.');
  if (
    branches.some(
      (branch) =>
        branch.id !== input.id &&
        branch.name.toLocaleLowerCase('id-ID') === input.name.toLocaleLowerCase('id-ID'),
    )
  )
    throw new HttpError(409, 'Nama cabang keluarga sudah digunakan.');
  const active = new Set(
    family.people.filter((person) => !person.archived).map((person) => person.id),
  );
  const previousFounders = new Set(existing?.founderIds || []);
  if (
    new Set(input.founderIds).size !== input.founderIds.length ||
    input.founderIds.some((id) => !active.has(id) && !previousFounders.has(id))
  )
    throw new HttpError(400, 'Anggota pendiri tidak ditemukan.');
  const branch = {
    id: existing?.id || randomUUID(),
    name: input.name,
    founderIds: input.founderIds,
    includeSpouses: input.includeSpouses,
    version: (existing?.version || 0) + 1,
  };
  if (existing) Object.assign(existing, branch);
  else branches.push(branch);
  updateBranchMembership(family);
  return branch;
}
export function deleteBranch(family: Family, id: string, version: number) {
  const branch = family.branches?.find((branch) => branch.id === id);
  if (!branch) throw new HttpError(404, 'Cabang keluarga tidak ditemukan.');
  if (branch.version !== version)
    throw new HttpError(409, 'Cabang keluarga telah berubah. Muat ulang sebelum mengedit.');
  family.branches = family.branches!.filter((branch) => branch.id !== id);
  updateBranchMembership(family);
  return branch;
}
