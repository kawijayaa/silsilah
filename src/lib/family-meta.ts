import { summary, type Family, type Session, type Person } from './types';
import { storageLabel, writable } from './store';

export function familyMeta(
  f: Family,
  session: Session,
  reference?: string | null,
  focus?: string | null,
) {
  // Count each membership once instead of scanning every member for every branch.
  const byId = new Map(f.people.map((person) => [person.id, person]));
  const active = f.people.filter((p) => !p.archived);
  const counts = new Map<string, number>();
  const starts = new Map<string, Person>();
  for (const person of active)
    for (const id of person.branchIds || []) {
      counts.set(id, (counts.get(id) || 0) + 1);
      if (!starts.has(id)) starts.set(id, person);
    }
  const activeSummary = (id?: string | null) => {
    const person = id ? byId.get(id) : undefined;
    return person && !person.archived ? summary(person) : null;
  };
  return {
    branches: (f.branches || []).map((branch) => ({
      ...branch,
      startingPerson: starts.has(branch.id) ? summary(starts.get(branch.id)!) : null,
      // Archived founders stay on the branch, but only administrators may see them.
      founders: branch.founderIds
        .map((id) => byId.get(id))
        .filter(
          (person): person is Person => !!person && (session.role === 'admin' || !person.archived),
        )
        .map(summary),
      count: counts.get(branch.id) || 0,
    })),
    count: active.length,
    archived: f.people.length - active.length,
    revision: f.revision,
    role: session.role,
    writable: writable(),
    storage: storageLabel(),
    startingPerson:
      activeSummary(session.personId) ||
      activeSummary('siti') ||
      (active.length ? summary(active[0]) : null),
    referencePerson: activeSummary(reference),
    focusPerson: activeSummary(focus),
    sharedLogin: session.role === 'admin' ? !f.sharedLoginDisabled : undefined,
    pendingRequests:
      session.role === 'admin'
        ? (f.profileRequests || []).filter((request) => request.status === 'pending').length
        : 0,
    audit: session.role === 'admin' ? f.audit.slice(-30).reverse() : [],
  };
}
export type FamilyMeta = ReturnType<typeof familyMeta>;
