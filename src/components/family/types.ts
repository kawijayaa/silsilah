import type { ParentLink, Partnership, Person, Relation, Summary } from '@/lib/types';
export type Page = 'tree' | 'relations' | 'manage' | 'requests' | 'proposals' | 'account';
/** Pages with their own URL, reached by a full navigation and without the graph. */
export const ownUrlPage = (page: Page) =>
  page === 'manage' || page === 'requests' || page === 'proposals' || page === 'account';
export type Profile = {
  person: Person;
  /** A child's contact details, withheld from accounts outside the immediate family. */
  contactsHidden?: boolean;
  relation: Relation;
  links: (ParentLink & { person: Summary })[];
  partners: (Partnership & { person: Summary })[];
};
export type RelationResult = Relation & { people: Summary[]; a: Summary; b: Summary };
export type Toast = { text: string; undo?: () => void };
export const treeModes = ['all', 'nearby', 'ancestors', 'descendants'] as const;
export type TreeMode = (typeof treeModes)[number];
export const toTreeMode = (value?: string | null): TreeMode =>
  treeModes.find((mode) => mode === value) || 'all';
