import type { ParentLink, Partnership, Person, RelationAnswer, Summary } from '@/lib/types';
export type Page = 'tree' | 'relations' | 'manage' | 'requests' | 'proposals' | 'account';
/** Pages with their own URL, reached by a full navigation and without the graph. */
export const ownUrlPage = (page: Page) =>
  page === 'manage' || page === 'requests' || page === 'proposals' || page === 'account';
export type Profile = {
  person: Person;
  /** A child's contact details, withheld from accounts outside the immediate family. */
  contactsHidden?: boolean;
  relation: RelationAnswer;
  links: (ParentLink & { person: Summary })[];
  partners: (Partnership & { person: Summary })[];
};
export type RelationResult = RelationAnswer & { people: Summary[]; a: Summary; b: Summary };
export type Toast = { text: string; undo?: () => void };
/** The four everyday views, then the ones for narrowing the tree by generation. */
export const mainModes = ['family', 'branch', 'list', 'all'] as const;
export const narrowModes = ['nearby', 'ancestors', 'descendants'] as const;
export const treeModes = [...mainModes, ...narrowModes] as const;
export type TreeMode = (typeof treeModes)[number];
export const isNarrowMode = (mode: TreeMode) => narrowModes.some((item) => item === mode);
/** Views whose reach is set by a number of generations. */
export const hasDepth = (mode: TreeMode) => mode === 'branch' || isNarrowMode(mode);
/** Older links may name only a depth or a branch. */
export const toTreeMode = (
  value?: string | null,
  hint: { depth?: boolean; branch?: boolean } = {},
): TreeMode =>
  treeModes.find((mode) => mode === value) ||
  (hint.depth ? 'nearby' : hint.branch ? 'branch' : 'family');
