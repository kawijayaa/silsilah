import { memberAge } from './dates';
import type { Family, Person, Session } from './types';

/** Under 18, or possibly under 18 when only the year of birth is known. */
export function isChild(person: Pick<Person, 'dob' | 'dobApprox' | 'dod' | 'deceased'>) {
  if (person.deceased) return false;
  const age = memberAge(person.dob);
  // A guessed year may be a few years off; when in doubt, protect.
  return !!age && age.min - (person.dobApprox ? 5 : 0) < 18;
}
/**
 * Children's contact details and schools are for admins, the child's own account and their
 * parents or guardians. Adults can choose to keep their contact details to themselves.
 */
export function canSeeContacts(
  session: Pick<Session, 'role' | 'memberIds'>,
  person: Person,
  family: Pick<Family, 'parents'>,
) {
  if (session.role === 'admin') return true;
  const child = isChild(person);
  if (!child && !person.contactsPrivate) return true;
  const own = session.memberIds || [];
  return (
    own.includes(person.id) ||
    (child && family.parents.some((link) => link.child === person.id && own.includes(link.parent)))
  );
}
export function withoutContacts(person: Person): Person {
  const { email: _email, phone: _phone, socialLinks: _socialLinks, ...rest } = person;
  return isChild(person) ? { ...rest, education: [] } : rest;
}
