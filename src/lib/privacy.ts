import { memberAge } from './dates';
import type { Family, Person, Session } from './types';

/** Under 18, or possibly under 18 when only the year of birth is known. */
export function isChild(person: Pick<Person, 'dob' | 'dod' | 'deceased'>) {
  if (person.deceased) return false;
  const age = memberAge(person.dob);
  return !!age && age.min < 18;
}
/** Children's contact details are for admins, the child's own account and their parents or guardians. */
export function canSeeContacts(
  session: Pick<Session, 'role' | 'memberIds'>,
  person: Person,
  family: Pick<Family, 'parents'>,
) {
  if (session.role === 'admin' || !isChild(person)) return true;
  const own = session.memberIds || [];
  return (
    own.includes(person.id) ||
    family.parents.some((link) => link.child === person.id && own.includes(link.parent))
  );
}
export function withoutContacts(person: Person): Person {
  const { email: _email, phone: _phone, socialLinks: _socialLinks, ...rest } = person;
  return rest;
}
