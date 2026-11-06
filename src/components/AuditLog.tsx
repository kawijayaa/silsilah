'use client';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatTimestamp } from '@/lib/dates';
import { api, Loading } from './shared';
import { usePreferences } from './Preferences';
/** Older request entries were stored as "submit permintaan …"; show them like new ones. */
const legacyVerbs: Record<string, string> = {
  submit: 'Mengajukan',
  approve: 'Menyetujui',
  reject: 'Menolak',
  'submit dan setujui otomatis': 'Mengajukan dan otomatis menyetujui',
  nyalakan: 'Menyalakan',
  matikan: 'Mematikan',
};
const auditText = (action: string) =>
  action.replace(
    /^(submit dan setujui otomatis|submit|approve|reject|nyalakan|matikan)(?= (?:permintaan|persetujuan otomatis))/,
    (verb) => legacyVerbs[verb],
  );
type AuditEntry = { id: string; at: string; actor: string; action: string; person: string };
/** Admin change history, optionally limited to one member. */
export default function AuditLog({
  person,
  revision,
  filter = false,
  pageSize = 30,
  more = true,
  table = false,
}: {
  person?: string;
  revision?: number;
  filter?: boolean;
  pageSize?: number;
  /** Offer "load more" when there are further entries. */
  more?: boolean;
  /** Full-width table with separate columns instead of the compact list. */
  table?: boolean;
}) {
  const { t, locale } = usePreferences();
  const [query, setQuery] = useState(''),
    [entries, setEntries] = useState<AuditEntry[]>([]),
    [total, setTotal] = useState(0),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0);
  const sequence = useRef(0);
  const load = async (offset: number) => {
    const current = ++sequence.current;
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        kind: 'audit',
        offset: String(offset),
        limit: String(pageSize),
      });
      if (person) params.set('person', person);
      if (query.trim()) params.set('q', query.trim());
      const result = await api<{ entries: AuditEntry[]; total: number }>(`/api/family?${params}`);
      if (current !== sequence.current) return;
      setEntries((previous) => (offset ? [...previous, ...result.entries] : result.entries));
      setTotal(result.total);
    } catch (e) {
      if (current === sequence.current) setError((e as Error).message);
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  };
  useEffect(() => {
    const timer = setTimeout(() => load(0), query ? 250 : 0);
    return () => clearTimeout(timer);
  }, [person, revision, query, retry]);
  const time = (at: string) =>
    new Date(at).toLocaleTimeString(locale === 'en' ? 'en-GB' : 'id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });
  return (
    <div className="audit-log">
      {filter && (
        <Input
          type="search"
          className="table-filter"
          value={query}
          placeholder={t('Saring tindakan atau pengelola…')}
          aria-label={t('Saring riwayat perubahan')}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {error ? (
        <div>
          <p className="error" role="alert">
            {error}
          </p>
          <Button
            variant="outline"
            className="button secondary"
            onClick={() => setRetry((n) => n + 1)}
          >
            {t('Coba lagi')}
          </Button>
        </div>
      ) : loading && !entries.length ? (
        <Loading text={t('Memuat data…')} />
      ) : !entries.length ? (
        <p className="table-empty">
          {query
            ? t('Tidak ada perubahan yang cocok.')
            : person
              ? t('Belum ada perubahan untuk anggota ini.')
              : t('Belum ada perubahan. Cerita keluarga siap dilengkapi.')}
        </p>
      ) : table ? (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{t('Tindakan')}</th>
                <th scope="col">{t('Oleh')}</th>
                <th scope="col">{t('Waktu')}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((a) => (
                <tr key={a.id}>
                  <td data-label={t('Tindakan')}>
                    <strong>{t(auditText(a.action))}</strong>
                  </td>
                  <td data-label={t('Oleh')}>{a.actor}</td>
                  <td data-label={t('Waktu')} className="nowrap">
                    {formatTimestamp(a.at, locale)} · {time(a.at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="audit-list">
          {entries.map((a) => (
            <div key={a.id}>
              <span className="audit-dot" />
              <span>
                <strong>{t(auditText(a.action))}</strong>
                <small>
                  {a.actor} · {formatTimestamp(a.at, locale)} · {time(a.at)}
                </small>
              </span>
            </div>
          ))}
        </div>
      )}
      {more && entries.length < total && !error && (
        <Button
          variant="outline"
          className="button secondary load-more"
          disabled={loading}
          aria-busy={loading}
          onClick={() => load(entries.length)}
        >
          {t(loading ? 'Memuat…' : 'Muat lebih banyak')}
        </Button>
      )}
    </div>
  );
}
