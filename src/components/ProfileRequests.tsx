'use client';
import { genderWord } from '@/lib/addresses';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { withFreshIdentity } from './Reauth';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { ProfileRequest, ProfileValues } from '@/lib/profile-requests';
import { api, Avatar } from './shared';
import { photoSource } from '@/lib/photo-reference';
import { ArrowRight } from 'lucide-react';
import type { Education, Person, Summary } from '@/lib/types';
import MemberEditor from './MemberEditor';
import { educationYears, sortEducation } from '@/lib/profile-fields';
import { confirmDiscard, useProgress } from './progress';
import { formatDisplayDate, formatTimestamp } from '@/lib/dates';
import { usePreferences } from './Preferences';
type RequestView = Omit<ProfileRequest, 'before' | 'changes'> & {
  personName: string;
  actingName?: string;
  before?: ProfileValues;
  changes?: Partial<ProfileValues>;
  changedFields?: (keyof ProfileValues)[];
  linkName?: string;
  coParentName?: string;
  partnerName?: string;
  waiting?: { id: string; name: string }[];
  /** The profile as it is now, for a reviewer who corrects the request. */
  current?: Person;
};
type Match = { person: Summary; parents: string[]; partners: string[] };
const roles = {
  child: 'anak dari {0}',
  parent: 'orang tua dari {0}',
  partner: 'pasangan dari {0}',
} as const;
const newMemberRoles = {
  child: 'Anggota baru: anak dari {0}',
  parent: 'Anggota baru: orang tua dari {0}',
  partner: 'Anggota baru: pasangan dari {0}',
} as const;
export const fieldLabels: Record<keyof ProfileValues, string> = {
  name: 'Nama lengkap',
  nickname: 'Nama panggilan utama',
  nicknames: 'Nama panggilan lainnya',
  gender: 'Jenis kelamin',
  branchIds: 'Cabang keluarga',
  dob: 'Tanggal lahir',
  dod: 'Tanggal meninggal',
  birthOrder: 'Urutan kelahiran',
  residence: 'Domisili saat ini',
  email: 'Email',
  phone: 'Telepon / WhatsApp',
  socialLinks: 'Media sosial',
  education: 'Riwayat pendidikan',
  occupation: 'Pekerjaan',
  expertise: 'Keahlian',
  interests: 'Minat',
  photo: 'Foto',
  biography: 'Cerita singkat',
  deceased: 'Sudah meninggal dunia',
  dobApprox: 'Tanggal lahir perkiraan',
  dodApprox: 'Tanggal meninggal perkiraan',
  birthplace: 'Tempat lahir',
  burialPlace: 'Dimakamkan di',
  contactsPrivate: 'Kontak disembunyikan',
};
export default function ProfileRequests({
  admin,
  revision,
  onRefresh,
  standalone = false,
  requestId,
  personId,
  quiet = false,
}: {
  /** Render nothing unless there is a request to show. */
  quiet?: boolean;
  requestId?: string;
  personId?: string;
  standalone?: boolean;
  admin: boolean;
  revision?: number;
  onRefresh?: () => void;
}) {
  const { t, locale } = usePreferences();
  const [retry, setRetry] = useState(0);
  const [requests, setRequests] = useState<RequestView[]>([]),
    [error, setError] = useState(''),
    [loadError, setLoadError] = useState(''),
    [busy, setBusy] = useState(false),
    [reviewId, setReviewId] = useState<string | null>(null),
    [loading, setLoading] = useState(true),
    [status, setStatus] = useState('pending'),
    [rejectId, setRejectId] = useState<string | null>(null),
    [reason, setReason] = useState(''),
    [success, setSuccess] = useState(''),
    [showAll, setShowAll] = useState(false),
    [autoApprove, setAutoApprove] = useState<boolean | null>(null),
    [savingAuto, setSavingAuto] = useState(false),
    [editing, setEditing] = useState<RequestView | null>(null),
    [matches, setMatches] = useState<Match[]>([]);
  useProgress(!!reason);
  const loadSequence = useRef(0);
  const load = async (silent = false) => {
    const sequence = ++loadSequence.current;
    try {
      const result = await api<{ requests: typeof requests; autoApprove?: boolean }>(
        requestId
          ? `/api/permintaan?id=${encodeURIComponent(requestId)}`
          : `/api/permintaan?ringkas=1${personId ? '&anggota=' + encodeURIComponent(personId) : ''}`,
        { silent },
      );
      if (sequence !== loadSequence.current) return;
      setRequests(result.requests);
      if (result.autoApprove !== undefined) setAutoApprove(result.autoApprove);
      setLoadError('');
    } catch (e) {
      if (sequence === loadSequence.current) setLoadError((e as Error).message);
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  };
  useEffect(() => {
    setLoading(true);
    load();
    const timer = setInterval(() => load(true), 30000);
    return () => {
      clearInterval(timer);
      ++loadSequence.current;
    };
  }, [revision, requestId, personId, retry]);
  // A second record of the same person is easiest to stop here.
  const proposed =
    admin && requestId ? requests.find((r) => r.link && r.status === 'pending') : null;
  useEffect(() => {
    setMatches([]);
    if (!proposed?.changes?.name) return;
    let stale = false;
    const { name, dob = '', dobApprox, gender = 'unknown' } = proposed.changes;
    const query = new URLSearchParams({
      jenis: 'mirip',
      kata: name,
      lahir: dob,
      perkiraan: dobApprox ? '1' : '',
      kelamin: genderWord(gender),
      kecuali: proposed.link!.of,
    });
    api<{ matches: Match[] }>(`/api/keluarga?${query}`, { silent: true })
      .then((result) => {
        if (!stale) setMatches(result.matches);
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [proposed?.id, proposed?.changes?.name]);
  /** The proposed record as a whole, to correct before approving. */
  const draft = (r: RequestView): Person => ({
    ...(r.before as ProfileValues),
    ...r.current,
    ...r.changes,
    id: r.personId,
    version: r.current?.version || 0,
    archived: false,
  });
  async function review(id: string, action: 'approve' | 'reject') {
    if (action === 'approve' && reason && !(await confirmDiscard())) return;
    setBusy(true);
    setReviewId(id);
    setError('');
    setSuccess('');
    try {
      await api('/api/permintaan', {
        method: 'POST',
        body: JSON.stringify({ id, action, reason }),
      });
      setRejectId(null);
      setReason('');
      setSuccess(t(action === 'approve' ? 'Permintaan disetujui.' : 'Permintaan ditolak.'));
      await load();
      onRefresh?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setReviewId(null);
    }
  }
  async function toggleAutoApprove(next: boolean) {
    setSavingAuto(true);
    setError('');
    setSuccess('');
    try {
      const result = await withFreshIdentity(() =>
        api<{ autoApprove: boolean }>('/api/permintaan', {
          method: 'POST',
          body: JSON.stringify({ action: 'settings', autoApprove: next }),
        }),
      );
      setAutoApprove(result.autoApprove);
      setSuccess(
        t(
          result.autoApprove
            ? 'Persetujuan otomatis dinyalakan.'
            : 'Persetujuan otomatis dimatikan.',
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSavingAuto(false);
    }
  }
  function value(key: keyof ProfileValues, v: unknown) {
    if (key === 'dob' || key === 'dod')
      return formatDisplayDate(String(v || ''), locale) || t('Belum dicatat');
    if (key === 'birthOrder') return v ? t(`Anak ke-${v}`) : t('Belum dicatat');
    if (key === 'photo')
      return v ? (
        <img className="request-photo" src={photoSource(String(v))} alt={t('Foto')} />
      ) : (
        t('Belum dicatat')
      );
    if (typeof v === 'boolean') return t(v ? 'Ya' : 'Tidak');
    if (key === 'gender')
      return t(v === 'male' ? 'Laki-laki' : v === 'female' ? 'Perempuan' : 'Belum dicatat');
    if (Array.isArray(v)) {
      if (!v.length) return t('Belum dicatat');
      if (key === 'education')
        return (
          <div className="request-education">
            {sortEducation(v as Education[]).map((education, index) => (
              <div key={index}>
                <strong>{education.institution || t('Institusi belum dicatat')}</strong>
                <span>
                  {[education.level, education.qualification].filter(Boolean).join(' · ')}
                </span>
                <small>{educationYears(education)}</small>
              </div>
            ))}
          </div>
        );
      if (key === 'socialLinks')
        return (
          <div className="request-contact-links">
            {v.map((link, index) => (
              <p key={index}>
                {/^https?:\/\//i.test(link.url) ? (
                  <a href={link.url} target="_blank" rel="noopener noreferrer">
                    {link.label}
                  </a>
                ) : (
                  link.label
                )}
                <small>{link.url}</small>
              </p>
            ))}
          </div>
        );
      return (
        <div className="request-tags">
          {v.map((item, index) => (
            <span key={index}>{String(item)}</span>
          ))}
        </div>
      );
    }
    if (key === 'email' && v) return <a href={`mailto:${String(v)}`}>{String(v)}</a>;
    if (key === 'phone' && v)
      return <a href={`tel:${String(v).replace(/[^+0-9]/g, '')}`}>{String(v)}</a>;
    return String(v || t('Belum dicatat'));
  }
  const visible =
    admin && !requestId
      ? requests.filter((r) => status === 'all' || r.status === status)
      : requests;
  const newMemberRole = (r: RequestView) =>
    r.link
      ? t(
          (r.coParentName
            ? 'Anggota baru: anak dari {0} dan {1}'.replace('{1}', r.coParentName)
            : newMemberRoles[r.link.as]
          ).replace('{0}', r.linkName || t('anggota yang diarsipkan')),
        )
      : '';
  const relation = (r: RequestView) =>
    r.connect
      ? `${t('Hubungan baru:')} ${t(
          (r.coParentName ? 'anak dari {0} dan {1}' : roles[r.connect.as])
            .replace('{0}', r.linkName || t('anggota yang diarsipkan'))
            .replace('{1}', r.coParentName || ''),
        )}`
      : newMemberRole(r);
  /** What a request asks for, in a line. */
  const described = (r: RequestView, separator: string) =>
    relation(r) ||
    (r.changedFields || (Object.keys(r.changes || {}) as (keyof ProfileValues)[]))
      .map((key) => t(fieldLabels[key]))
      .join(separator);
  if (quiet && !visible.length && !error && !loadError) return null;
  return (
    <article
      className={`management-card profile-requests ${admin && !requestId ? 'request-list' : ''}`}
    >
      {!standalone && <h2>{t('Permintaan perubahan profil')}</h2>}
      {admin && !requestId && autoApprove !== null && (
        <div className="auto-approve">
          <Checkbox
            id="auto-approve"
            checked={autoApprove}
            disabled={savingAuto}
            onCheckedChange={(checked) => toggleAutoApprove(checked === true)}
          />
          <div>
            <Label htmlFor="auto-approve">{t('Setujui permintaan secara otomatis')}</Label>
            <p>
              {t(
                'Perubahan profil dan anggota baru langsung diterapkan saat dikirim. Permintaan yang sudah menunggu tetap perlu ditinjau.',
              )}
            </p>
          </div>
        </div>
      )}
      {admin && !requestId && (
        <div className="segmented status-tabs" role="group" aria-label={t('Status permintaan')}>
          {(
            [
              ['pending', 'Menunggu tinjauan'],
              ['approved', 'Disetujui'],
              ['rejected', 'Ditolak'],
              ['all', 'Semua'],
            ] as const
          ).map(([id, label]) => (
            <Button
              key={id}
              variant="bare"
              aria-pressed={status === id}
              className={status === id ? 'active' : ''}
              onClick={() => setStatus(id)}
            >
              {t(label)}
              <span className="tab-count">
                {id === 'all' ? requests.length : requests.filter((r) => r.status === id).length}
              </span>
            </Button>
          ))}
        </div>
      )}
      {loading && (
        <Skeleton
          className="skeleton skeleton-panel"
          role="status"
          aria-label={t('Memuat permintaan…')}
        />
      )}
      {busy && <p role="status">{t('Menyimpan…')}</p>}
      {success && (
        <p className="success" role="status">
          {success}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {loadError && (
        <p className="error" role="alert">
          {loadError}
          <Button
            variant="outline"

            onClick={() => setRetry((value) => value + 1)}
          >
            {t('Coba lagi')}
          </Button>
        </p>
      )}
      {!loading && !loadError && !visible.length && (
        <p className={standalone ? 'table-empty' : 'muted'}>
          {t(
            status === 'pending' && admin
              ? 'Tidak ada permintaan yang menunggu.'
              : 'Belum ada permintaan.',
          )}
        </p>
      )}
      {admin && !requestId && !!visible.length && (
        <div className="table-wrap">
          <table className="data-table request-table">
            <thead>
              <tr>
                <th scope="col">{t('Anggota')}</th>
                <th scope="col">{t('Perubahan')}</th>
                <th scope="col">{t('Diajukan oleh')}</th>
                <th scope="col">{t('Tanggal')}</th>
                <th scope="col">{t('Status')}</th>
                <th scope="col">
                  <span className="sr-only">{t('Tindakan')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr className={`profile-request request-${r.status}`} key={r.id}>
                  <td data-label={t('Anggota')}>
                    <strong>{r.personName}</strong>
                  </td>
                  <td data-label={t('Perubahan')} className="request-fields">
                    {described(r, ', ')}
                    {r.suggestion && (
                      <small className="cell-note">{t('Usulan dari kerabat')}</small>
                    )}
                  </td>
                  <td data-label={t('Diajukan oleh')}>
                    {r.username}
                    {r.actingName && <small className="cell-note">{r.actingName}</small>}
                  </td>
                  <td data-label={t('Tanggal')} className="nowrap">
                    {formatTimestamp(r.createdAt, locale)}
                  </td>
                  <td data-label={t('Status')}>
                    <Badge
                      variant="outline"
                      className={`request-status request-status-${r.status}`}
                    >
                      {t(
                        r.status === 'pending'
                          ? 'Menunggu tinjauan'
                          : r.status === 'approved'
                            ? 'Disetujui'
                            : 'Ditolak',
                      )}
                    </Badge>
                  </td>
                  <td className="row-actions">
                    <Button asChild variant="outline">
                      <Link href={`/permintaan/${r.id}`}>{t('Lihat detail')}</Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!(admin && !requestId) &&
        (showAll ? visible : visible.slice(0, 3)).map((r) => (
          <Card
            className={`profile-request request-${r.status} ${r.link ? 'request-new-member' : ''}`}
            key={r.id}
          >
            <header className="request-card-heading">
              <div className="request-card-identity">
                <h3 className="request-member-name">{r.personName}</h3>
                <p className="request-metadata">
                  {admin && `${r.username}${r.actingName ? ` (${r.actingName})` : ''} · `}
                  {formatTimestamp(r.createdAt, locale)}
                </p>
              </div>
              <Badge variant="outline" className={`request-status request-status-${r.status}`}>
                {t(
                  r.status === 'pending'
                    ? 'Menunggu tinjauan'
                    : r.status === 'approved'
                      ? 'Disetujui'
                      : 'Ditolak',
                )}
              </Badge>
            </header>
            {r.rejectionReason && (
              <p className="rejection-reason">
                <strong>{t('Alasan penolakan')}</strong>: {r.rejectionReason}
              </p>
            )}
            {!requestId && <p className="request-fields">{described(r, ' · ')}</p>}
            {requestId && relation(r) && <p className="request-fields">{relation(r)}</p>}
            {requestId && r.partnerName && (
              <p className="request-fields">{t(`Pasangan dari ${r.partnerName}`)}</p>
            )}
            {requestId && (r.link || r.connect)?.married && (
              <p className="request-fields">
                {t('Tanggal menikah')}: {formatDisplayDate((r.link || r.connect)!.married!, locale)}
              </p>
            )}
            {requestId && r.suggestion && (
              <p className="muted">{t('Usulan dari kerabat, bukan dari pemilik profil.')}</p>
            )}
            {r.note && (
              <p className="request-note">
                <strong>{t('Sumber:')}</strong> {r.note}
              </p>
            )}
            {r.edited && r.status === 'approved' && (
              <p className="muted">{t('Pengelola memperbaiki isinya sebelum menyetujui.')}</p>
            )}
            {admin && requestId && r.status === 'pending' && !!r.waiting?.length && (
              <p className="request-note">
                {t('Tinjau dulu:')}{' '}
                {r.waiting.map((other) => (
                  <Link key={other.id} href={`/permintaan/${other.id}`}>
                    {other.name}
                  </Link>
                ))}
              </p>
            )}
            {admin && requestId && r.status === 'pending' && !!matches.length && (
              <div className="duplicate-warning" role="status">
                <strong>{t('Mungkin sudah tercatat:')}</strong>
                <ul>
                  {matches.map(({ person, parents, partners }) => (
                    <li key={person.id}>
                      <Avatar person={person} size="small" />
                      <span>
                        <a href={`/?fokus=${encodeURIComponent(person.id)}`}>{person.name}</a>
                        <small>
                          {[
                            person.dob.slice(0, 4),
                            parents.length
                              ? t(`Anak dari ${parents.join(' & ')}`)
                              : partners.length && t(`Pasangan dari ${partners.join(' & ')}`),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {requestId && (
              <dl className="request-profile-details">
                {(r.changedFields || (Object.keys(r.changes || {}) as (keyof ProfileValues)[])).map(
                  (key) => {
                    return (
                      <div className="request-detail-field" key={key}>
                        <dt>{t(fieldLabels[key])}</dt>
                        <dd
                          className={`request-comparison ${r.link ? 'request-comparison-single' : ''}`}
                        >
                          {!r.link && (
                            <>
                              <section
                                className="request-value request-original"
                                aria-label={t('Saat diajukan')}
                              >
                                <h4>{t('Saat diajukan')}</h4>
                                <div>{value(key, r.before?.[key])}</div>
                              </section>
                              <ArrowRight className="comparison-arrow" aria-hidden="true" />
                            </>
                          )}
                          <section
                            className="request-value request-proposed"
                            aria-label={t('Yang diminta')}
                          >
                            <h4>{t('Yang diminta')}</h4>
                            <div>{value(key, r.changes?.[key])}</div>
                          </section>
                        </dd>
                      </div>
                    );
                  },
                )}
              </dl>
            )}
            {admin && requestId && rejectId === r.id && (
              <div className="reject-form">
                <Label className="field">
                  <span>
                    {t('Alasan penolakan')} <span className="required-mark" aria-hidden="true" />
                  </span>
                  <Textarea
                    aria-label={t('Alasan penolakan')}
                    required
                    value={reason}
                    maxLength={1000}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </Label>
                <Button
                  variant="outline"

                  onClick={async () => {
                    if (await confirmDiscard()) {
                      setRejectId(null);
                      setReason('');
                    }
                  }}
                >
                  {t('Batal')}
                </Button>
                <Button
                  variant="destructive"

                  aria-busy={busy && reviewId === r.id}
                  disabled={busy || !reason.trim()}
                  onClick={() => review(r.id, 'reject')}
                >
                  {t('Kirim penolakan')}
                </Button>
              </div>
            )}
            {admin && requestId && r.status === 'pending' && (
              <div className="request-actions">
                <Button
                  aria-busy={busy && reviewId === r.id}
                  disabled={busy}
                  onClick={() => review(r.id, 'approve')}
                >
                  {t('Setujui')}
                </Button>
                {!r.connect && (r.link || r.current) && (
                  <Button variant="outline" disabled={busy} onClick={() => setEditing(r)}>
                    {t('Perbaiki dulu')}
                  </Button>
                )}
                <Button
                  variant="outline"

                  aria-busy={busy && reviewId === r.id}
                  disabled={busy}
                  onClick={async () => {
                    if (reason && !(await confirmDiscard())) return;
                    setRejectId(r.id);
                    setReason('');
                  }}
                >
                  {t('Tolak')}
                </Button>
              </div>
            )}
          </Card>
        ))}
      {!admin && visible.length > 3 && (
        <Button size="text" variant="link" onClick={() => setShowAll(!showAll)}>
          {t(showAll ? 'Tampilkan lebih sedikit' : 'Lihat semua permintaan')}
        </Button>
      )}
      {editing && (
        <MemberEditor
          person={draft(editing)}
          review={editing.id}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setError('');
            setSuccess(t('Permintaan disetujui.'));
            load();
            onRefresh?.();
          }}
        />
      )}
    </article>
  );
}
