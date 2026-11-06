'use client';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { withFreshIdentity } from './Reauth';
import { confirmAction } from './Confirmation';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { ProfileRequest, ProfileValues } from '@/lib/profile-requests';
import { api } from './shared';
import { photoSource } from '@/lib/photo-reference';
import {
  CalendarDays,
  Users,
  MapPin,
  GraduationCap,
  BriefcaseBusiness,
  Lightbulb,
  Heart,
  Mail,
  Phone,
  Link2,
  Image,
  FileText,
  ArrowRight,
} from 'lucide-react';
import type { Education } from '@/lib/types';
import { educationYears, sortEducation } from '@/lib/profile-fields';
import { confirmDiscard, useProgress } from './progress';
import { formatDisplayDate, formatTimestamp } from '@/lib/dates';
import { usePreferences } from './Preferences';
type RequestView = Omit<ProfileRequest, 'before' | 'changes'> & {
  personName: string;
  before?: ProfileValues;
  changes?: Partial<ProfileValues>;
  changedFields?: (keyof ProfileValues)[];
  linkName?: string;
  coParentName?: string;
};
const newMemberRoles = {
  child: 'Anggota baru: anak dari {0}',
  parent: 'Anggota baru: orang tua dari {0}',
  partner: 'Anggota baru: pasangan dari {0}',
} as const;
const labels: Record<keyof ProfileValues, string> = {
  name: 'Nama lengkap',
  nickname: 'Nama panggilan pilihan',
  nicknames: 'Nama panggilan lainnya',
  gender: 'Jenis kelamin',
  branchIds: 'Cabang keluarga',
  dob: 'Tanggal lahir',
  dod: 'Tanggal meninggal',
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
    [busy, setBusy] = useState(false),
    [reviewId, setReviewId] = useState<string | null>(null),
    [loading, setLoading] = useState(true),
    [status, setStatus] = useState('pending'),
    [rejectId, setRejectId] = useState<string | null>(null),
    [reason, setReason] = useState(''),
    [success, setSuccess] = useState(''),
    [showAll, setShowAll] = useState(false),
    [autoApprove, setAutoApprove] = useState<boolean | null>(null),
    [savingAuto, setSavingAuto] = useState(false);
  useProgress(!!reason);
  const loadSequence = useRef(0);
  const load = async () => {
    const sequence = ++loadSequence.current;
    try {
      const result = await api<{ requests: typeof requests; autoApprove?: boolean }>(
        requestId
          ? `/api/profile-requests?id=${encodeURIComponent(requestId)}`
          : `/api/profile-requests?compact=1${personId ? '&person=' + encodeURIComponent(personId) : ''}`,
      );
      if (sequence !== loadSequence.current) return;
      setRequests(result.requests);
      if (result.autoApprove !== undefined) setAutoApprove(result.autoApprove);
      setError('');
    } catch (e) {
      if (sequence === loadSequence.current) setError((e as Error).message);
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  };
  useEffect(() => {
    setLoading(true);
    load();
    const timer = setInterval(load, 30000);
    return () => {
      clearInterval(timer);
      ++loadSequence.current;
    };
  }, [revision, requestId, personId, retry]);
  async function review(id: string, action: 'approve' | 'reject') {
    if (action === 'approve' && reason && !(await confirmDiscard())) return;
    setBusy(true);
    setReviewId(id);
    setError('');
    setSuccess('');
    try {
      await api('/api/profile-requests', {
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
        api<{ autoApprove: boolean }>('/api/profile-requests', {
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
  if (quiet && !visible.length && !error) return null;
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
                'Perubahan profil dan usulan anggota baru langsung diterapkan saat dikirim. Permintaan yang sudah menunggu tetap perlu ditinjau.',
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
              variant="ghost"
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
          <Button
            variant="outline"
            className="button secondary"
            onClick={() => setRetry((value) => value + 1)}
          >
            {t('Coba lagi')}
          </Button>
        </p>
      )}
      {!loading && !error && !visible.length && (
        <p className="table-empty">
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
                    {newMemberRole(r) ||
                      (r.changedFields || (Object.keys(r.changes || {}) as (keyof ProfileValues)[]))
                        .map((key) => t(labels[key]))
                        .join(', ')}
                  </td>
                  <td data-label={t('Diajukan oleh')}>{r.username}</td>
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
                    <Button asChild variant="outline" className="button secondary">
                      <Link href={`/permintaan/${r.id}`}>
                        {t('Lihat detail')}
                        <ArrowRight size={16} aria-hidden="true" />
                      </Link>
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
              {admin && !requestId && (
                <span className="request-avatar" aria-hidden="true">
                  {r.personName
                    .split(' ')
                    .slice(0, 2)
                    .map((part) => part[0])
                    .join('')}
                </span>
              )}
              <div className="request-card-identity">
                <h3 className="request-member-name">{r.personName}</h3>
                <p className="request-metadata">
                  {admin && `${r.username} · `}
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
            {r.rejectionReason && (!admin || requestId) && (
              <p className="rejection-reason">
                <strong>{t('Alasan penolakan')}</strong>: {r.rejectionReason}
              </p>
            )}
            {!requestId && (
              <p className="request-fields">
                {newMemberRole(r) ||
                  (r.changedFields || (Object.keys(r.changes || {}) as (keyof ProfileValues)[]))
                    .map((key) => t(labels[key]))
                    .join(' · ')}
              </p>
            )}
            {requestId && r.link && <p className="request-fields">{newMemberRole(r)}</p>}
            {admin && !requestId && (
              <Button asChild variant="outline" className="button secondary request-detail-link">
                <Link href={`/permintaan/${r.id}`}>
                  {t('Lihat detail')}
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </Button>
            )}
            {requestId && (
              <dl className="request-profile-details">
                {(r.changedFields || (Object.keys(r.changes || {}) as (keyof ProfileValues)[])).map(
                  (key) => {
                    const Icon =
                      (
                        {
                          dob: CalendarDays,
                          dod: CalendarDays,
                          gender: Users,
                          residence: MapPin,
                          education: GraduationCap,
                          occupation: BriefcaseBusiness,
                          expertise: Lightbulb,
                          interests: Heart,
                          email: Mail,
                          phone: Phone,
                          socialLinks: Link2,
                          photo: Image,
                          biography: FileText,
                        } as Partial<Record<keyof ProfileValues, typeof Users>>
                      )[key] || Users;
                    return (
                      <div className="request-detail-field" key={key}>
                        <dt>
                          <Icon size={19} aria-hidden="true" />
                          {t(labels[key])}
                        </dt>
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
                            aria-label={t('Usulan')}
                          >
                            <h4>{t('Usulan')}</h4>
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
                  className="button secondary"
                  onClick={async () => {
                    if (
                      !reason ||
                      (await confirmAction(t('Buang perubahan yang belum disimpan?')))
                    ) {
                      setRejectId(null);
                      setReason('');
                    }
                  }}
                >
                  {t('Batal')}
                </Button>
                <Button
                  variant="default"
                  className="button primary"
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
                  variant="default"
                  className="button primary"
                  aria-busy={busy && reviewId === r.id}
                  disabled={busy}
                  onClick={() => review(r.id, 'approve')}
                >
                  {t('Setujui')}
                </Button>
                <Button
                  variant="outline"
                  className="button secondary"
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
        <Button variant="ghost" className="text-button" onClick={() => setShowAll(!showAll)}>
          {t(showAll ? 'Tampilkan lebih sedikit' : 'Lihat semua permintaan')}
        </Button>
      )}
    </article>
  );
}
