import type { Family } from './types';
/** Includes review snapshots, so old photos don't remain hidden in the JSON blob. */
export function embeddedPhotos(family: Family) {
  const values = family.people.map((person) => person.photo);
  for (const request of family.profileRequests || [])
    values.push(request.before.photo, request.changes.photo || '');
  return [...new Set(values.filter((photo) => photo.startsWith('data:image/')))];
}
export function replaceEmbeddedPhotos(family: Family, replacements: Map<string, string>) {
  let replaced = 0;
  for (const person of family.people) {
    const next = replacements.get(person.photo);
    if (next) {
      person.photo = next;
      replaced++;
    }
  }
  for (const request of family.profileRequests || []) {
    for (const values of [request.before, request.changes]) {
      const next = values.photo && replacements.get(values.photo);
      if (next) {
        values.photo = next;
        replaced++;
      }
    }
  }
  // Storage representation changes do not change the profile's semantic version:
  // pending requests and editors must remain valid after migration.
  return replaced;
}
