import { isStoredPhoto } from './photo-reference';
export type Gender = 'male' | 'female' | 'unknown';
/** Whether someone comes before or after the person they are compared with. */
export type Seniority = 'older' | 'younger';
export type LinkType = 'biological' | 'adoptive' | 'unspecified' | 'guardian';
export type Role = 'family' | 'admin';
export interface Education {
  institution: string;
  qualification: string;
  years: string;
  level?: string;
  startYear?: string;
  endYear?: string;
}
export interface FamilyBranch {
  id: string;
  name: string;
  founderIds: string[];
  includeSpouses: boolean;
  version: number;
}
export interface Person {
  id: string;
  name: string;
  nickname: string;
  nicknames?: string[];
  branchIds?: string[];
  gender: Gender;
  dob: string;
  /** The date of birth is a best guess ("sekitar 1940"). */
  dobApprox?: boolean;
  birthplace?: string;
  /** Position among siblings ("anak ke-2"); orders siblings whose birth dates are unknown. */
  birthOrder?: number | null;
  residence: string;
  email?: string;
  phone?: string;
  /** Contact details are shown only to this member's own account and admins. */
  contactsPrivate?: boolean;
  socialLinks?: { label: string; url: string }[];
  education: Education[];
  occupation: string;
  expertise: string[];
  interests: string[];
  /** Embedded data URL (legacy/local) or private Storage reference. Never a signed URL. */
  photo: string;
  biography: string;
  deceased: boolean;
  dod?: string;
  dodApprox?: boolean;
  burialPlace?: string;
  version: number;
  archived: boolean;
}
export interface ParentLink {
  id: string;
  parent: string;
  child: string;
  type: LinkType;
}
export interface Partnership {
  id: string;
  a: string;
  b: string;
  former: boolean;
  /** Wedding date, as precise as it is known. */
  married?: string;
}
export interface Audit {
  id: string;
  at: string;
  actor: string;
  action: string;
  person: string;
}
export interface Family {
  branches?: FamilyBranch[];
  revision: number;
  profileRequests?: import('./profile-requests').ProfileRequest[];
  /** Approve profile and new-member requests as soon as they are submitted. */
  autoApproveRequests?: boolean;
  people: Person[];
  parents: ParentLink[];
  partners: Partnership[];
  audit: Audit[];
  /** Member shown first to accounts without an identity; the demo family sets it. */
  startingPersonId?: string;
  viewerEpoch: number;
  revokedSessions: { id: string; expires: number }[];
}
export interface Session {
  memberIds?: string[] | null;
  /** Server-side device session; the token rotates and the device can be revoked alone. */
  deviceId?: string;
  deviceToken?: string;
  /** When the user last proved who they are (sign-in, passkey or password check). */
  authAt?: number;
  personId?: string;
  userId?: string;
  remember?: boolean;
  id: string;
  role: Role;
  username: string;
  exp: number;
  epoch: number;
  credentialVersion: string;
}
export interface Relation {
  label: string;
  level: number | null;
  levels: number[];
  /** Only when recorded dates or birth order settle it. For aunts, uncles and cousins this
   * compares the siblings the two lines come from, not the two people themselves. */
  seniority?: Seniority;
  /** Gender of the parent an aunt or uncle is related through. */
  via?: Gender;
  path: string[];
  steps: string[];
  basis: string;
  incomplete: boolean;
}
/** What one person is to another, ready for `kin()` to put into words. */
export type RelationRole = { label: string; gender: Gender; seniority?: Seniority; via?: Gender };
/** One stretch of a route that has a name of its own: `to` is `from`'s aunt. */
export type RelationHop = RelationRole & { from: string; to: string; name: string };
export interface RelationAnswer extends Relation {
  /** The route in the fewest named stretches, starting at the reference person. */
  hops: RelationHop[];
  /** The ancestors two blood relatives share, nearest route first. */
  meet: RelationHop[];
  /** What each person on the path is to the reference person, where that has a name. */
  roles: (RelationRole | null)[];
  /** What the reference person is to the other one. */
  reverse?: RelationRole;
}
export interface Summary {
  dobApprox?: boolean;
  id: string;
  name: string;
  nickname: string;
  nicknames?: string[];
  branchIds?: string[];
  dob: string;
  birthOrder?: number | null;
  dod?: string;
  residence: string;
  gender: Gender;
  deceased: boolean;
  hasPhoto: boolean;
  photoRef?: string;
  version: number;
}
export interface GraphPerson extends Summary {
  generation: string;
  level: number | null;
  levels: number[];
  /** Close relatives this view leaves out; only views that can grow report it. */
  hidden?: { parents: number; partners: number; children: number };
  /** Set on the second card of someone who married within the family (client only). */
  repeatOf?: string;
  seniority?: Seniority;
  via?: Gender;
}
export interface GraphResult {
  people: GraphPerson[];
  parents: ParentLink[];
  partners: Partnership[];
  count: number;
  shown: number;
  truncated: boolean;
  revision: number;
}
export const summary = (p: Person): Summary => ({
  id: p.id,
  name: p.name,
  nickname: p.nickname,
  nicknames: p.nicknames,
  branchIds: p.branchIds || [],
  dob: p.dob,
  ...(p.dobApprox ? { dobApprox: true } : {}),
  birthOrder: p.birthOrder,
  dod: p.dod,
  residence: p.residence,
  gender: p.gender,
  deceased: p.deceased,
  hasPhoto: !!p.photo,
  photoRef: isStoredPhoto(p.photo) ? p.photo : undefined,
  version: p.version,
});
