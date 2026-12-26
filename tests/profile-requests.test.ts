import { expect, it } from 'vitest';
import { seedFamily } from '../src/lib/seed';
import type { Session } from '../src/lib/types';
import {
  autoApproveRequest,
  connectMembers,
  editRequest,
  MAX_PENDING_MEMBER_REQUESTS,
  reviewProfileRequest,
  submitConnectRequest,
  submitMemberRequest,
  submitProfileRequest,
} from '../src/lib/profile-requests';
const familySession = {
  role: 'family',
  personId: 'siti',
  memberIds: ['siti'],
  username: 'member',
  userId: 'account',
} as Session;
const admin = { ...familySession, role: 'admin', username: 'admin' } as Session;
it('keeps requests separate until approval, preserves identity and increments version', () => {
  const f = seedFamily(0),
    p = f.people.find((p) => p.id === 'siti')!;
  const occupation = p.occupation,
    version = p.version;
  const r = submitProfileRequest(f, familySession, p.id, { ...p, occupation: 'New occupation' });
  expect(p.occupation).toBe(occupation);
  expect(r.changes).toEqual({ occupation: 'New occupation' });
  reviewProfileRequest(f, admin, r.id, 'approve');
  expect(p.occupation).toBe('New occupation');
  expect(p.version).toBe(version + 1);
  expect(p.id).toBe('siti');
  expect(r.status).toBe('approved');
  expect(() => reviewProfileRequest(f, admin, r.id, 'approve')).toThrow();
});
it('denies other profiles, family approval, duplicates, stale edits and empty changes', () => {
  const f = seedFamily(0),
    p = f.people.find((p) => p.id === 'siti')!;
  expect(() => submitProfileRequest(f, familySession, p.id, p)).toThrow();
  const r = submitProfileRequest(f, familySession, p.id, { ...p, residence: 'New city' });
  expect(() =>
    submitProfileRequest(f, familySession, p.id, { ...p, residence: 'Other city' }),
  ).toThrow();
  expect(() => reviewProfileRequest(f, familySession, r.id, 'approve')).toThrow();
  // An edit elsewhere is fine; the same field changing is not.
  Object.assign(p, { residence: 'Edited city', version: p.version + 1 });
  expect(() => reviewProfileRequest(f, admin, r.id, 'approve')).toThrow(/Isian yang sama/);
  reviewProfileRequest(f, admin, r.id, 'reject', 'Update required');
  expect(p.residence).not.toBe('New city');
  expect(r.status).toBe('rejected');
});

it('assigned accounts can request changes for a second assigned member without claiming that identity', () => {
  const family = seedFamily(0);
  const person = family.people.find((person) => person.id === 'naufal')!;
  const session = { ...familySession, memberIds: ['siti', 'naufal'] };
  const request = submitProfileRequest(family, session, person.id, {
    ...person,
    residence: 'Assigned profile city',
  });
  expect(request.personId).toBe('naufal');
  expect(request.userId).toBe(session.userId);
  const other = family.people.find((person) => person.id === 'adi')!;
  // Anyone else's record can only be corrected as a suggestion.
  expect(
    submitProfileRequest(family, session, other.id, { ...other, residence: 'Suggested' }),
  ).toMatchObject({ suggestion: true, status: 'pending' });
});

const proposed = (name: string) => {
  const { id: _id, version: _version, archived: _archived, ...values } = seedFamily(0).people[0];
  return { ...values, name, nickname: '', nicknames: [], branchIds: ['forged'], photo: '' };
};
it('adds a proposed member and relationship only on approval', () => {
  const f = seedFamily(0),
    people = f.people.length,
    parents = f.parents.length;
  const r = submitMemberRequest(f, familySession, proposed('Anak Baru'), {
    as: 'child',
    of: 'budi',
    type: 'adoptive',
  });
  expect(f.people).toHaveLength(people);
  expect(f.parents).toHaveLength(parents);
  expect(r.changes.name).toBe('Anak Baru');
  expect(r.changes.branchIds).toBeUndefined();
  reviewProfileRequest(f, admin, r.id, 'approve');
  const member = f.people.find((p) => p.id === r.personId)!;
  expect(member).toMatchObject({ name: 'Anak Baru', version: 1, archived: false, branchIds: [] });
  expect(f.parents.at(-1)).toMatchObject({ parent: 'budi', child: r.personId, type: 'adoptive' });
  expect(r.status).toBe('approved');
  expect(() => reviewProfileRequest(f, admin, r.id, 'approve')).toThrow();
});
it('links proposed parents and partners in the right direction', () => {
  const f = seedFamily(0);
  const parent = submitMemberRequest(f, familySession, proposed('Orang Tua Baru'), {
    as: 'parent',
    of: 'adi',
    type: 'biological',
  });
  reviewProfileRequest(f, admin, parent.id, 'approve');
  expect(f.parents.at(-1)).toMatchObject({ parent: parent.personId, child: 'adi' });
  const partner = submitMemberRequest(f, familySession, proposed('Pasangan Baru'), {
    as: 'partner',
    of: 'adi',
    type: 'biological',
  });
  reviewProfileRequest(f, admin, partner.id, 'approve');
  expect(f.partners.at(-1)).toMatchObject({ a: 'adi', b: partner.personId, former: false });
});
it('leaves the family unchanged when a proposed member is rejected', () => {
  const f = seedFamily(0),
    people = f.people.length;
  const link = { as: 'child', of: 'budi', type: 'biological' } as const;
  const r = submitMemberRequest(f, familySession, proposed('Anak Baru'), link);
  reviewProfileRequest(f, admin, r.id, 'reject', 'Belum yakin');
  expect(f.people).toHaveLength(people);
  expect(r.status).toBe('rejected');
  // A rejection frees the name to be proposed again.
  expect(() => submitMemberRequest(f, familySession, proposed('Anak Baru'), link)).not.toThrow();
});
it('denies admins, unknown relatives, repeat proposals and excess pending proposals', () => {
  const f = seedFamily(0);
  const link = { as: 'child', of: 'budi', type: 'biological' } as const;
  expect(() => submitMemberRequest(f, admin, proposed('Anak'), link)).toThrow();
  expect(() =>
    submitMemberRequest(f, familySession, proposed('Anak'), { ...link, of: 'unknown' }),
  ).toThrow();
  submitMemberRequest(f, familySession, proposed('Anak  Baru'), link);
  expect(() => submitMemberRequest(f, familySession, proposed('anak baru'), link)).toThrow();
  for (let i = 1; i < MAX_PENDING_MEMBER_REQUESTS; i++)
    submitMemberRequest(f, familySession, proposed(`Anak ${i}`), link);
  expect(() => submitMemberRequest(f, familySession, proposed('Satu lagi'), link)).toThrow();
});
it('asks for rejection when the relative of a proposed member was archived', () => {
  const f = seedFamily(0);
  const r = submitMemberRequest(f, familySession, proposed('Anak Baru'), {
    as: 'child',
    of: 'budi',
    type: 'biological',
  });
  f.people.find((p) => p.id === 'budi')!.archived = true;
  expect(() => reviewProfileRequest(f, admin, r.id, 'approve')).toThrow(/Tolak/);
  expect(f.people.some((p) => p.id === r.personId)).toBe(false);
});

it('adds both parents of a proposed child on approval, and only then', () => {
  const f = seedFamily(0),
    parents = f.parents.length;
  const link = { as: 'child', of: 'budi', coParent: 'siti', type: 'biological' } as const;
  const r = submitMemberRequest(f, familySession, proposed('Anak Berdua'), link);
  expect(f.parents).toHaveLength(parents);
  // The same child can't be queued again from the other parent's side.
  expect(() =>
    submitMemberRequest(f, familySession, proposed('anak berdua'), {
      as: 'child',
      of: 'siti',
      type: 'biological',
    }),
  ).toThrow();
  reviewProfileRequest(f, admin, r.id, 'approve');
  expect(f.parents.filter((e) => e.child === r.personId).map((e) => e.parent)).toEqual([
    'budi',
    'siti',
  ]);
});
it('rejects a second parent that is the same person, unknown, or not for a child', () => {
  const f = seedFamily(0);
  const submit = (link: Parameters<typeof submitMemberRequest>[3]) =>
    submitMemberRequest(f, familySession, proposed('Anak'), link);
  expect(() => submit({ as: 'child', of: 'budi', coParent: 'budi', type: 'biological' })).toThrow();
  expect(() =>
    submit({ as: 'child', of: 'budi', coParent: 'nobody', type: 'biological' }),
  ).toThrow();
  expect(() =>
    submit({ as: 'partner', of: 'budi', coParent: 'siti', type: 'biological' }),
  ).toThrow();
});
it('keeps every field of a proposed member through approval', () => {
  const f = seedFamily(0);
  const r = submitMemberRequest(
    f,
    familySession,
    { ...proposed('Lengkap'), residence: 'Bandung', biography: 'Cerita', occupation: 'Guru' },
    { as: 'child', of: 'budi', type: 'biological' },
  );
  reviewProfileRequest(f, admin, r.id, 'approve');
  expect(f.people.find((p) => p.id === r.personId)).toMatchObject({
    residence: 'Bandung',
    biography: 'Cerita',
    occupation: 'Guru',
  });
});
it('asks for rejection when the second parent of a proposed child was archived', () => {
  const f = seedFamily(0);
  const r = submitMemberRequest(f, familySession, proposed('Anak Baru'), {
    as: 'child',
    of: 'budi',
    coParent: 'siti',
    type: 'biological',
  });
  f.people.find((p) => p.id === 'siti')!.archived = true;
  expect(() => reviewProfileRequest(f, admin, r.id, 'approve')).toThrow(/Tolak/);
});

it('applies new requests at once only while automatic approval is on', () => {
  const f = seedFamily(0),
    p = f.people.find((p) => p.id === 'siti')!;
  const pending = autoApproveRequest(
    f,
    submitProfileRequest(f, familySession, p.id, { ...p, residence: 'Kota tinjauan' }),
  );
  expect(pending.status).toBe('pending');
  expect(p.residence).not.toBe('Kota tinjauan');
  reviewProfileRequest(f, admin, pending.id, 'reject', 'Belum');
  f.autoApproveRequests = true;
  const version = p.version;
  const applied = autoApproveRequest(
    f,
    submitProfileRequest(f, familySession, p.id, { ...p, residence: 'Kota otomatis' }),
  );
  expect(applied).toMatchObject({ status: 'approved', autoApproved: true });
  expect(p.residence).toBe('Kota otomatis');
  expect(p.version).toBe(version + 1);
  const { id: _id, version: _version, archived: _archived, ...blank } = p;
  const member = autoApproveRequest(
    f,
    submitMemberRequest(
      f,
      familySession,
      { ...blank, name: 'Anak Otomatis', email: '', phone: '' },
      { as: 'child', of: 'siti', type: 'biological' },
    ),
  );
  expect(member.status).toBe('approved');
  expect(f.people.find((person) => person.id === member.personId)?.name).toBe('Anak Otomatis');
  expect(f.parents.some((link) => link.parent === 'siti' && link.child === member.personId)).toBe(
    true,
  );
});

it('only treats proposals for the same relative as duplicates', () => {
  const f = seedFamily(0);
  const other = { ...familySession, userId: 'other', username: 'other' } as Session;
  for (const as of ['child', 'partner'] as const) {
    submitMemberRequest(f, familySession, proposed('Ahmad'), {
      as,
      of: 'budi',
      type: 'biological',
    });
    expect(() =>
      submitMemberRequest(f, other, proposed('Ahmad'), { as, of: 'rizky', type: 'biological' }),
    ).not.toThrow();
    expect(() =>
      submitMemberRequest(f, other, proposed('Ahmad'), { as, of: 'budi', type: 'biological' }),
    ).toThrow(/sudah diajukan/);
  }
});
it('refuses to propose a third biological parent', () => {
  const f = seedFamily(0);
  const propose = (type: 'biological' | 'adoptive') =>
    submitMemberRequest(f, familySession, proposed('Orang Tua'), {
      as: 'parent',
      of: 'siti',
      type,
    });
  expect(() => propose('biological')).toThrow(/dua orang tua biologis/);
  expect(() => propose('adoptive')).not.toThrow();
});

it('takes corrections from relatives, never automatically and never to contact details', () => {
  const f = seedFamily(0);
  f.autoApproveRequests = true;
  const budi = f.people.find((p) => p.id === 'budi')!;
  budi.phone = '0812';
  const r = autoApproveRequest(
    f,
    submitProfileRequest(
      f,
      familySession,
      'budi',
      { ...budi, dob: '1961', dobApprox: true, phone: '', email: 'x@example.com' },
      'Dari Ibu',
    ),
  );
  expect(r).toMatchObject({ status: 'pending', suggestion: true, note: 'Dari Ibu' });
  expect(r.changes).toEqual({ dob: '1961', dobApprox: true });
  const unlinked = { ...familySession, memberIds: [] } as unknown as Session;
  expect(() => submitProfileRequest(f, unlinked, 'budi', { ...budi, dob: '1950' })).toThrow();
  reviewProfileRequest(f, admin, r.id, 'approve');
  expect(budi).toMatchObject({ dob: '1961', dobApprox: true, phone: '0812' });
});
it('does not read a withheld school as a deletion', () => {
  const f = seedFamily(0);
  const naufal = f.people.find((p) => p.id === 'naufal')!;
  Object.assign(naufal, { dob: String(new Date().getFullYear() - 10), deceased: false });
  naufal.education = [{ institution: 'SD Uji', qualification: '', years: '' }];
  const stranger = { ...familySession, personId: 'budi', memberIds: ['budi'] } as Session;
  const r = submitProfileRequest(f, stranger, 'naufal', {
    ...naufal,
    education: [],
    residence: 'Kota lain',
  });
  expect(Object.keys(r.changes)).toEqual(['residence']);
});
it('merges a request with later edits to other fields', () => {
  const f = seedFamily(0),
    p = f.people.find((p) => p.id === 'siti')!;
  const r = submitProfileRequest(f, familySession, p.id, { ...p, residence: 'Kota baru' });
  Object.assign(p, { occupation: 'Diubah pengelola', version: p.version + 1 });
  reviewProfileRequest(f, admin, r.id, 'approve');
  expect(p).toMatchObject({ residence: 'Kota baru', occupation: 'Diubah pengelola' });
});
it('lets a reviewer correct a request before approving it', () => {
  const f = seedFamily(0);
  const r = submitMemberRequest(f, familySession, proposed('Anak Bru'), {
    as: 'child',
    of: 'budi',
    type: 'biological',
  });
  editRequest(f, r, proposed('Anak Baru'));
  reviewProfileRequest(f, admin, r.id, 'approve');
  expect(r.edited).toBe(true);
  expect(f.people.find((p) => p.id === r.personId)?.name).toBe('Anak Baru');
});
it('accepts a wife and then her child, and reviews them in that order', () => {
  const f = seedFamily(0);
  const wife = submitMemberRequest(f, familySession, proposed('Istri Baru'), {
    as: 'partner',
    of: 'rizky',
    type: 'biological',
    married: '1999',
  });
  const link = { as: 'child', of: 'rizky', coParent: wife.personId, type: 'biological' } as const;
  const other = { ...familySession, userId: 'other', username: 'other' } as Session;
  expect(() => submitMemberRequest(f, other, proposed('Anak Baru'), link)).toThrow();
  const child = submitMemberRequest(f, familySession, proposed('Anak Baru'), link);
  expect(() => reviewProfileRequest(f, admin, child.id, 'approve')).toThrow(/Istri Baru/);
  reviewProfileRequest(f, admin, wife.id, 'approve');
  expect(f.partners.at(-1)).toMatchObject({ b: wife.personId, married: '1999' });
  reviewProfileRequest(f, admin, child.id, 'approve');
  expect(f.parents.filter((e) => e.child === child.personId)).toHaveLength(2);
});
it('proposes a missing link between recorded members under the usual rules', () => {
  const f = seedFamily(0);
  const loose = { ...f.people[0], id: 'lepas', name: 'Belum Terhubung' };
  f.people.push(loose);
  const links = f.parents.length;
  const link = { as: 'child', of: 'budi', type: 'biological' } as const;
  const r = submitConnectRequest(f, familySession, 'lepas', link);
  expect(f.parents).toHaveLength(links);
  expect(() => submitConnectRequest(f, familySession, 'lepas', link)).toThrow(/sudah diajukan/);
  // Siti's own father cannot become her child.
  expect(() =>
    submitConnectRequest(f, familySession, 'rahmat', { ...link, of: 'siti', type: 'adoptive' }),
  ).toThrow(/lingkaran/);
  reviewProfileRequest(f, admin, r.id, 'approve');
  expect(f.parents.at(-1)).toMatchObject({ parent: 'budi', child: 'lepas' });
});
it('records the couple when a second parent joins the first', () => {
  const f = seedFamily(0);
  f.people.push(
    { ...f.people[0], id: 'anak', name: 'Anak' },
    { ...f.people[0], id: 'ayah', name: 'Ayah' },
  );
  f.parents.push({ id: 'x', parent: 'ayah', child: 'anak', type: 'biological' });
  const r = submitMemberRequest(f, familySession, proposed('Ibu Baru'), {
    as: 'parent',
    of: 'anak',
    partner: 'ayah',
    type: 'biological',
  });
  reviewProfileRequest(f, admin, r.id, 'approve');
  expect(f.partners.at(-1)).toMatchObject({ a: 'ayah', b: r.personId });
});
it("adds a second parent who is already recorded as the first one's partner", () => {
  const f = seedFamily(0);
  for (const id of ['anak', 'ayah', 'ibu']) f.people.push({ ...f.people[0], id, name: id });
  f.parents.push({ id: 'x', parent: 'ayah', child: 'anak', type: 'biological' });
  f.partners.push({ id: 'y', a: 'ibu', b: 'ayah', former: false, married: '1990' });
  const couples = structuredClone(f.partners);
  connectMembers(f, 'ibu', { as: 'parent', of: 'anak', partner: 'ayah', type: 'biological' });
  expect(f.parents.at(-1)).toMatchObject({ parent: 'ibu', child: 'anak' });
  expect(f.partners).toEqual(couples);
});
