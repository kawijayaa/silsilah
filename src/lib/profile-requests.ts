import { canRequestProfileChange, canSuggest, isLinkedAccount } from './member-access';
import { randomUUID } from 'node:crypto';
import type { Family, Person, Session } from './types';
import { HttpError } from './http';
import { canSeeContacts } from './privacy';
import { normalizePerson } from './profile-fields';
import { assertMemberLink, linkNewMember, validateLifeDates, type MemberLink } from './validation';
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
  /** Set when this proposes a missing relationship between two existing members. */
  connect?: MemberLink;
  /** A correction to someone else's record. Always reviewed, whatever the settings. */
  suggestion?: boolean;
  /** How the sender knows, for the reviewer. */
  note?: string;
  /** The reviewer adjusted the values before approving. */
  edited?: boolean;
}
/** Kept out of suggestions: these are for the member, or a parent, to change. */
export const ownFields = [
  'email',
  'phone',
  'socialLinks',
  'contactsPrivate',
] as const satisfies (keyof ProfileValues)[];
/** Pending suggestions and relationships one account may hold. */
export const MAX_PENDING_SUGGESTIONS = 20;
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
  note = '',
) {
  const suggestion = !canRequestProfileChange(session, personId);
  if (suggestion && !canSuggest(session))
    throw new HttpError(403, 'Minta pengelola menautkan akun ini ke profil Anda terlebih dahulu.');
  const person = f.people.find((p) => p.id === personId && !p.archived);
  if (!person) throw new HttpError(404, 'Anggota tidak ditemukan.');
  if (person.version !== input.version)
    throw new HttpError(409, 'Profil berubah. Muat ulang sebelum mengajukan perubahan.');
  const requests = (f.profileRequests ||= []);
  const before = profileValues(person);
  const candidate = normalizePerson({
    ...person,
    ...input,
    branchIds: person.branchIds || [],
    ...(suggestion ? Object.fromEntries(ownFields.map((key) => [key, person[key]])) : {}),
    // The sender never saw a child's schools, so an empty list is not a change.
    ...(suggestion && !canSeeContacts(session, person, f) ? { education: person.education } : {}),
  });
  const changes = changedValues(before, candidate);
  if (!Object.keys(changes).length) throw new HttpError(400, 'Belum ada perubahan profil.');
  const own = requests.filter((r) => r.status === 'pending' && isRequestOwner(session, r));
  if (
    own.some(
      (r) =>
        r.personId === personId && !r.connect && Object.keys(changes).some((k) => k in r.changes),
    )
  )
    throw new HttpError(
      409,
      'Anda sudah mengajukan perubahan untuk isian ini. Tunggu tinjauan pengelola.',
    );
  if (suggestion) assertSuggestionLimit(own);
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
    ...(suggestion ? { suggestion } : {}),
    ...(note ? { note } : {}),
  };
  requests.push(request);
  return request;
}
function assertSuggestionLimit(own: ProfileRequest[]) {
  if (own.filter((r) => r.suggestion || r.connect).length >= MAX_PENDING_SUGGESTIONS)
    throw new HttpError(429, 'Terlalu banyak usulan yang menunggu. Tunggu tinjauan pengelola.');
}
/** Proposes a relationship that is missing between two members who are both recorded. */
export function submitConnectRequest(
  f: Family,
  session: Session,
  personId: string,
  link: MemberLink,
  note = '',
) {
  if (!canSuggest(session))
    throw new HttpError(403, 'Minta pengelola menautkan akun ini ke profil Anda terlebih dahulu.');
  // Trying it on a copy applies every rule: repeats, ancestry loops and third parents.
  connectMembers(structuredClone(f), personId, link);
  const requests = (f.profileRequests ||= []);
  const pending = requests.filter((r) => r.status === 'pending');
  if (
    pending.some(
      (r) =>
        r.connect &&
        ((r.personId === personId && r.connect.of === link.of) ||
          (r.personId === link.of && r.connect.of === personId)),
    )
  )
    throw new HttpError(409, 'Hubungan ini sudah diajukan dan menunggu tinjauan.');
  assertSuggestionLimit(pending.filter((r) => isRequestOwner(session, r)));
  const person = f.people.find((p) => p.id === personId)!;
  const request: ProfileRequest = {
    id: randomUUID(),
    personId,
    username: session.username,
    userId: session.userId,
    actingPersonId: session.personId,
    createdAt: new Date().toISOString(),
    status: 'pending',
    baseVersion: person.version,
    before: profileValues(person),
    changes: {},
    connect: link,
    ...(note ? { note } : {}),
  };
  requests.push(request);
  return request;
}
/** Joins two members who both exist already. */
export function connectMembers(f: Family, personId: string, link: MemberLink) {
  if (personId === link.of) throw new HttpError(400, 'Pilih dua anggota berbeda.');
  if (!f.people.some((p) => p.id === personId && !p.archived))
    throw new HttpError(404, 'Anggota tidak ditemukan.');
  // Someone already recorded as the child of one parent only needs the other.
  const parents = new Set(
    f.parents.filter((e) => e.child === personId && e.type !== 'guardian').map((e) => e.parent),
  );
  const missing =
    link.as === 'child' && link.coParent
      ? [link.of, link.coParent].filter((id) => !parents.has(id))
      : null;
  return linkNewMember(
    f,
    personId,
    missing?.length === 1 ? { ...link, of: missing[0], coParent: undefined } : link,
  );
}
export function submitMemberRequest(
  f: Family,
  session: Session,
  input: ProfileValues,
  link: MemberLink,
  note = '',
) {
  if (session.role !== 'family')
    throw new HttpError(403, 'Hanya anggota keluarga yang dapat mengajukan anggota baru.');
  if (!isLinkedAccount(session))
    throw new HttpError(403, 'Minta pengelola menautkan akun ini ke profil Anda terlebih dahulu.');
  const requests = (f.profileRequests ||= []);
  const pending = requests.filter((r) => r.link && r.status === 'pending');
  // A wife and then her children can be sent together: the sender's own waiting members count.
  const waiting = pending.filter((r) => isRequestOwner(session, r));
  assertMemberLink({ ...f, people: [...f.people, ...waiting.map((r) => waitingMember(r))] }, link);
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
    ...(note ? { note } : {}),
  };
  requests.push(request);
  return request;
}
const waitingMember = (r: ProfileRequest): Person => ({
  ...r.before,
  ...r.changes,
  id: r.personId,
  version: 1,
  archived: false,
});
/** Members named by a request who are themselves still waiting for review. */
export const waitingFor = (f: Family, request: ProfileRequest) =>
  request.link
    ? linkedIds(request.link).flatMap((id) => {
        if (f.people.some((p) => p.id === id)) return [];
        const other = f.profileRequests?.find(
          (r) => r.link && r.personId === id && r.status === 'pending',
        );
        return other ? [other] : [];
      })
    : [];
/** Replaces what was asked for with the reviewer's corrected values, before approval. */
export function editRequest(
  f: Family,
  request: ProfileRequest,
  input: ProfileValues & { version?: number },
) {
  if (request.connect || request.status !== 'pending')
    throw new HttpError(409, 'Permintaan sudah ditinjau.');
  const person = request.link
    ? undefined
    : f.people.find((p) => p.id === request.personId && !p.archived);
  if (!request.link && !person)
    throw new HttpError(409, 'Profil tidak lagi tersedia. Tolak permintaan ini.');
  if (person && person.version !== input.version)
    throw new HttpError(409, 'Profil berubah. Tutup formulir dan buka lagi.');
  const before = person ? profileValues(person) : request.before;
  const { version: _version, ...values } = input;
  const candidate = profileValues({
    ...(person || waitingMember(request)),
    ...values,
    branchIds: person?.branchIds || [],
  });
  const changes = changedValues(before, candidate);
  if (!Object.keys(changes).length) throw new HttpError(400, 'Belum ada perubahan profil.');
  if (
    JSON.stringify(changes) !==
    JSON.stringify(
      changedValues(
        before,
        profileValues({ ...waitingMember(request), ...before, ...request.changes }),
      ),
    )
  )
    request.edited = true;
  request.before = before;
  request.changes = changes;
  if (person) request.baseVersion = person.version;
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
  // Records about other people always get a second look, as does anyone still waiting.
  if (request.suggestion || request.connect || waitingFor(f, request).length) return request;
  applyRequest(f, request);
  request.autoApproved = true;
  request.reviewedAt = new Date().toISOString();
  return request;
}
function applyRequest(f: Family, request: ProfileRequest) {
  const [first] = waitingFor(f, request);
  if (first) throw new HttpError(409, `Tinjau dulu permintaan untuk ${requestedName(first)}.`);
  if (request.connect) {
    if (
      ![request.personId, ...linkedIds(request.connect)].every((id) =>
        f.people.some((p) => p.id === id && !p.archived),
      )
    )
      throw new HttpError(409, 'Profil tidak lagi tersedia. Tolak permintaan ini.');
    connectMembers(f, request.personId, request.connect);
    request.status = 'approved';
    return;
  }
  if (request.link) {
    if (!linkedIds(request.link).every((id) => f.people.some((p) => p.id === id && !p.archived)))
      throw new HttpError(409, 'Profil tidak lagi tersedia. Tolak permintaan ini.');
    f.people.push(waitingMember(request));
    linkNewMember(f, request.personId, request.link);
  } else {
    const person = f.people.find((p) => p.id === request.personId && !p.archived);
    if (!person) throw new HttpError(409, 'Profil tidak lagi tersedia. Tolak permintaan ini.');
    // Edits elsewhere in the profile do not matter; only the same field changing does.
    const current = profileValues(person);
    if (
      person.version !== request.baseVersion &&
      (Object.keys(request.changes) as (keyof ProfileValues)[]).some(
        (key) => JSON.stringify(current[key]) !== JSON.stringify(request.before[key]),
      )
    )
      throw new HttpError(
        409,
        'Isian yang sama sudah berubah sejak diajukan. Pilih “Perbaiki dulu” untuk memeriksanya.',
      );
    const updated = { ...person, ...request.changes };
    validateLifeDates(updated);
    Object.assign(person, normalizePerson(updated), { version: person.version + 1 });
  }
  request.status = 'approved';
}
