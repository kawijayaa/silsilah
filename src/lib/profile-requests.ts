import { canRequestProfileChange, isLinkedAccount } from './member-access';
import { randomUUID } from 'node:crypto';
import type { Family, Person, Session } from './types';
import { HttpError } from './http';
import { normalizePerson } from './profile-fields';
import { assertMemberLink, linkNewMember, type MemberLink } from './validation';
export type ProfileValues = Omit<Person, 'id' | 'version' | 'archived'>;
export interface ProfileRequest {
  id: string;
  personId: string;
  username: string;
  userId?: string;
  /** Which member of the account was selected; several people can share a household account. */
  actingPersonId?: string;
  createdAt: string;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  /** Approved on submission because automatic approval was on. */
  autoApproved?: boolean;
  baseVersion: number;
  before: ProfileValues;
  changes: Partial<ProfileValues>;
  /** Set when this proposes a new member; `personId` is then reserved for that member. */
  link?: MemberLink;
}
/** Pending new-member requests one account may hold, since each one grows the family record. */
export const MAX_PENDING_MEMBER_REQUESTS = 20;
const comparableName = (name: string) =>
  name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('id-ID');
const linkedIds = (link: MemberLink) => [link.of, ...(link.coParent ? [link.coParent] : [])];
export const isRequestOwner = (
  session: Pick<Session, 'userId' | 'username'>,
  request: Pick<ProfileRequest, 'userId' | 'username'>,
) => (request.userId ? request.userId === session.userId : request.username === session.username);
export const requestedName = (request: ProfileRequest) =>
  (request.link && request.changes.name) || request.before.name;
function profileValues(person: Person): ProfileValues {
  const { id: _id, version: _version, archived: _archived, ...values } = normalizePerson(person);
  return values;
}
function changedValues(before: ProfileValues, candidate: ProfileValues) {
  const changes: Partial<ProfileValues> = {};
  for (const key of Object.keys(before) as (keyof ProfileValues)[])
    if (key !== 'branchIds' && JSON.stringify(before[key]) !== JSON.stringify(candidate[key]))
      Object.assign(changes, { [key]: candidate[key] });
  return changes;
}
export function submitProfileRequest(
  f: Family,
  session: Session,
  personId: string,
  input: ProfileValues & { version?: number },
) {
  if (!canRequestProfileChange(session, personId))
    throw new HttpError(403, 'Anda hanya dapat mengajukan perubahan profil sendiri.');
  const person = f.people.find((p) => p.id === personId && !p.archived);
  if (!person) throw new HttpError(404, 'Anggota tidak ditemukan.');
  if (person.version !== input.version)
    throw new HttpError(409, 'Profil berubah. Muat ulang sebelum mengajukan perubahan.');
  const requests = (f.profileRequests ||= []);
  if (requests.some((r) => r.personId === personId && r.status === 'pending'))
    throw new HttpError(409, 'Profil ini sudah memiliki permintaan yang menunggu tinjauan.');
  const before = profileValues(person);
  const candidate = normalizePerson({ ...person, ...input, branchIds: person.branchIds || [] });
  const changes = changedValues(before, candidate);
  if (!Object.keys(changes).length) throw new HttpError(400, 'Belum ada perubahan profil.');
  const request: ProfileRequest = {
    id: randomUUID(),
    personId,
    username: session.username,
    userId: session.userId,
    actingPersonId: session.personId,
    createdAt: new Date().toISOString(),
    status: 'pending',
    baseVersion: person.version,
    before,
    changes,
  };
  requests.push(request);
  return request;
}
export function submitMemberRequest(
  f: Family,
  session: Session,
  input: ProfileValues,
  link: MemberLink,
) {
  if (session.role !== 'family')
    throw new HttpError(403, 'Hanya anggota keluarga yang dapat mengajukan anggota baru.');
  if (!isLinkedAccount(session))
    throw new HttpError(403, 'Minta pengelola menautkan akun ini ke profil Anda terlebih dahulu.');
  assertMemberLink(f, link);
  const requests = (f.profileRequests ||= []);
  const pending = requests.filter((r) => r.link && r.status === 'pending');
  if (pending.filter((r) => isRequestOwner(session, r)).length >= MAX_PENDING_MEMBER_REQUESTS)
    throw new HttpError(
      429,
      'Terlalu banyak permintaan anggota baru yang menunggu. Tunggu tinjauan pengelola.',
    );
  if (
    pending.some(
      (r) =>
        r.link!.as === link.as &&
        // The same child may be proposed starting from either parent.
        linkedIds(r.link!).some((id) => linkedIds(link).includes(id)) &&
        comparableName(r.changes.name || '') === comparableName(input.name),
    )
  )
    throw new HttpError(409, 'Anggota ini sudah diajukan dan menunggu tinjauan.');
  const blank: Person = {
    id: randomUUID(),
    name: '',
    nickname: '',
    gender: 'unknown',
    dob: '',
    residence: '',
    education: [],
    occupation: '',
    expertise: [],
    interests: [],
    photo: '',
    biography: '',
    deceased: false,
    version: 1,
    archived: false,
  };
  const before = profileValues(blank);
  // Branch membership follows from the new relationship once approved.
  const candidate = profileValues({ ...blank, ...input, id: blank.id, branchIds: [] });
  const request: ProfileRequest = {
    id: randomUUID(),
    personId: blank.id,
    username: session.username,
    userId: session.userId,
    actingPersonId: session.personId,
    createdAt: new Date().toISOString(),
    status: 'pending',
    baseVersion: 0,
    before,
    changes: changedValues(before, candidate),
    link,
  };
  requests.push(request);
  return request;
}
export function reviewProfileRequest(
  f: Family,
  session: Session,
  id: string,
  action: 'approve' | 'reject',
  reason = '',
) {
  if (session.role !== 'admin')
    throw new HttpError(403, 'Hanya pengelola yang dapat meninjau permintaan.');
  const request = f.profileRequests?.find((r) => r.id === id);
  if (!request) throw new HttpError(404, 'Permintaan tidak ditemukan.');
  if (request.status !== 'pending') throw new HttpError(409, 'Permintaan sudah ditinjau.');
  if (action === 'approve') applyRequest(f, request);
  else {
    if (!reason.trim() || reason.trim().length > 1000)
      throw new HttpError(400, 'Isi alasan penolakan.');
    request.status = 'rejected';
    request.rejectionReason = reason.trim();
  }
  request.reviewedBy = session.username;
  request.reviewedAt = new Date().toISOString();
  return request;
}
/** Applies a just-submitted request at once when the family has automatic approval on. */
export function autoApproveRequest(f: Family, request: ProfileRequest) {
  if (!f.autoApproveRequests || request.status !== 'pending') return request;
  applyRequest(f, request);
  request.autoApproved = true;
  request.reviewedAt = new Date().toISOString();
  return request;
}
function applyRequest(f: Family, request: ProfileRequest) {
  if (request.link) {
    if (!linkedIds(request.link).every((id) => f.people.some((p) => p.id === id && !p.archived)))
      throw new HttpError(409, 'Profil tidak lagi tersedia. Tolak permintaan ini.');
    f.people.push({
      ...request.before,
      ...request.changes,
      id: request.personId,
      version: 1,
      archived: false,
    });
    linkNewMember(f, request.personId, request.link);
  } else {
    const person = f.people.find((p) => p.id === request.personId && !p.archived);
    if (!person) throw new HttpError(409, 'Profil tidak lagi tersedia. Tolak permintaan ini.');
    if (person.version !== request.baseVersion)
      throw new HttpError(
        409,
        'Profil berubah sejak permintaan dibuat. Tolak permintaan dan minta pengajuan baru.',
      );
    Object.assign(person, request.changes, { version: person.version + 1 });
  }
  request.status = 'approved';
}
