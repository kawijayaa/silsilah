import { summary, type Family, type Session } from './types';
import { storageLabel, writable } from './store';

export function familyMeta(
  f: Family,
  session: Session,
  reference?: string | null,
  focus?: string | null,
) {
  const active = f.people.filter((p) => !p.archived);
  return {
    branches: (f.branches || []).map((branch) => ({
      ...branch,
      startingPerson: active.find((person) => person.branchIds?.includes(branch.id))
        ? summary(active.find((person) => person.branchIds?.includes(branch.id))!)
        : null,
      founders: branch.founderIds
        .map((id) => f.people.find((person) => person.id === id))
        .filter((person) => !!person)
        .map(summary),
      count: active.filter((person) => person.branchIds?.includes(branch.id)).length,
    })),
    count: active.length,
    archived: f.people.filter((p) => p.archived).length,
    revision: f.revision,
    role: session.role,
    writable: writable(),
    storage: storageLabel(),
    startingPerson: active.length
      ? summary(
          active.find((p) => p.id === session.personId) ||
            active.find((p) => p.id === 'siti') ||
            active[0],
        )
      : null,
    referencePerson: active.find((p) => p.id === reference)
      ? summary(active.find((p) => p.id === reference)!)
      : null,
    focusPerson: active.find((p) => p.id === focus)
      ? summary(active.find((p) => p.id === focus)!)
      : null,
    pendingRequests:
      session.role === 'admin'
        ? (f.profileRequests || []).filter((request) => request.status === 'pending').length
        : 0,
    audit: session.role === 'admin' ? f.audit.slice(-30).reverse() : [],
  };
}
export type FamilyMeta = ReturnType<typeof familyMeta>;
