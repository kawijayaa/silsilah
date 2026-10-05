'use client';
import { useEffect, useState } from 'react';
import type { ProfileRequest, ProfileValues } from '@/lib/profile-requests';
import { api } from './shared';
import { formatDate, formatTimestamp } from '@/lib/dates';
import { usePreferences } from './Preferences';
const labels: Record<keyof ProfileValues, string> = {
  name: 'Nama lengkap *',
  nickname: 'Nama panggilan',
  gender: 'Jenis kelamin (untuk istilah hubungan)',
  dob: 'Tanggal lahir',
  residence: 'Domisili saat ini',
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
}: {
  standalone?: boolean;
  admin: boolean;
  revision?: number;
  onRefresh?: () => void;
}) {
  const { t, locale } = usePreferences();
  const [requests, setRequests] = useState<(ProfileRequest & { personName: string })[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [status, setStatus] = useState('pending');
  const load = () =>
    api<{ requests: typeof requests }>('/api/profile-requests')
      .then((r) => setRequests(r.requests))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  useEffect(() => {
    load();
  }, [revision]);
  async function review(id: string, action: 'approve' | 'reject') {
    setBusy(true);
    setError('');
    try {
      await api('/api/profile-requests', { method: 'POST', body: JSON.stringify({ id, action }) });
      await load();
      onRefresh?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function value(key: keyof ProfileValues, v: unknown) {
    if (key === 'dob') return formatDate(String(v || '')) || t('Belum dicatat');
    if (key === 'photo')
      return v ? (
        <img className="request-photo" src={String(v)} alt={t('Foto')} />
      ) : (
        t('Belum dicatat')
      );
    if (typeof v === 'boolean') return t(v ? 'Ya' : 'Tidak');
    if (key === 'gender')
      return t(v === 'male' ? 'Laki-laki' : v === 'female' ? 'Perempuan' : 'Belum dicatat');
    if (Array.isArray(v))
      return (
        v
          .map((x) =>
            typeof x === 'string'
              ? x
              : [x.institution, x.qualification, x.years].filter(Boolean).join(' · '),
          )
          .join(', ') || t('Belum dicatat')
      );
    return String(v || t('Belum dicatat'));
  }
  const visible = admin
    ? requests.filter((r) => status === 'all' || r.status === status)
    : requests;
  return (
    <article className="management-card profile-requests">
      {!standalone && <h2>{t('Permintaan perubahan profil')}</h2>}
      {admin && (
        <label className="field">
          <span>{t('Status permintaan')}</span>
          <select
            aria-label={t('Status permintaan')}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="pending">{t('Menunggu tinjauan')}</option>
            <option value="approved">{t('Disetujui')}</option>
            <option value="rejected">{t('Ditolak')}</option>
            <option value="all">{t('Semua permintaan')}</option>
          </select>
        </label>
      )}
      {loading && <p role="status">{t('Memuat…')}</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!loading && !error && !visible.length && <p>{t('Belum ada permintaan.')}</p>}
      {visible.map((r) => (
        <section className="profile-request" key={r.id}>
          <strong>{r.personName}</strong>
          <p>
            {r.username} · {formatTimestamp(r.createdAt)} ·{' '}
            {t(
              r.status === 'pending'
                ? 'Menunggu tinjauan'
                : r.status === 'approved'
                  ? 'Disetujui'
                  : 'Ditolak',
            )}
          </p>
          <dl>
            {(Object.keys(r.changes) as (keyof ProfileValues)[]).map((key) => (
              <div key={key}>
                <dt>{t(labels[key])}</dt>
                <dd>
                  <small>{t('Saat diajukan')}</small>
                  <div>{value(key, r.before[key])}</div>
                  <small>{t('Usulan')}</small>
                  <div>{value(key, r.changes[key])}</div>
                </dd>
              </div>
            ))}
          </dl>
          {admin && r.status === 'pending' && (
            <div className="request-actions">
              <button
                className="button primary"
                disabled={busy}
                onClick={() => review(r.id, 'approve')}
              >
                {t('Setujui')}
              </button>
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => review(r.id, 'reject')}
              >
                {t('Tolak')}
              </button>
            </div>
          )}
        </section>
      ))}
    </article>
  );
}
