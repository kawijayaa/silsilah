import { canRequestProfileChange } from './member-access';
import { randomUUID } from 'node:crypto';
import type { Family, Person, Session } from './types';
import { HttpError } from './http';
import { normalizePerson } from './profile-fields';
export type ProfileValues = Omit<Person, 'id' | 'version' | 'archived'>;
export interface ProfileRequest {
  id: string;
  personId: string;
  username: string;
  userId?: string;
  createdAt: string;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  baseVersion: number;
  before: ProfileValues;
  changes: Partial<ProfileValues>;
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
  const { id: _id, version: _version, archived: _archived, ...before } = normalizePerson(person);
  const candidate = normalizePerson({ ...person, ...input, branchIds: person.branchIds || [] });
  const changes: Partial<ProfileValues> = {};
  for (const key of Object.keys(before) as (keyof ProfileValues)[])
    if (key !== 'branchIds' && JSON.stringify(before[key]) !== JSON.stringify(candidate[key]))
      Object.assign(changes, { [key]: candidate[key] });
  if (!Object.keys(changes).length) throw new HttpError(400, 'Belum ada perubahan profil.');
  const request: ProfileRequest = {
    id: randomUUID(),
    personId,
    username: session.username,
    userId: session.userId,
    createdAt: new Date().toISOString(),
    status: 'pending',
    baseVersion: person.version,
    before,
    changes,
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
  if (action === 'approve') {
    const person = f.people.find((p) => p.id === request.personId && !p.archived);
    if (!person) throw new HttpError(409, 'Profil tidak lagi tersedia. Tolak permintaan ini.');
    if (person.version !== request.baseVersion)
      throw new HttpError(
        409,
        'Profil berubah sejak permintaan dibuat. Tolak permintaan dan minta pengajuan baru.',
      );
    Object.assign(person, request.changes, { version: person.version + 1 });
    request.status = 'approved';
  } else {
    if (!reason.trim() || reason.trim().length > 1000)
      throw new HttpError(400, 'Isi alasan penolakan.');
    request.status = 'rejected';
    request.rejectionReason = reason.trim();
  }
  request.reviewedBy = session.username;
  request.reviewedAt = new Date().toISOString();
  return request;
}
