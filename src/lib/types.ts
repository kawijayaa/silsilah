import { isStoredPhoto } from './photo-reference';
export type Gender = 'male' | 'female' | 'unknown';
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
  residence: string;
  email?: string;
  phone?: string;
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
  path: string[];
  steps: string[];
  basis: string;
  incomplete: boolean;
}
export interface Summary {
  id: string;
  name: string;
  nickname: string;
  nicknames?: string[];
  branchIds?: string[];
  dob: string;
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
  dod: p.dod,
  residence: p.residence,
  gender: p.gender,
  deceased: p.deceased,
  hasPhoto: !!p.photo,
  photoRef: isStoredPhoto(p.photo) ? p.photo : undefined,
  version: p.version,
});
