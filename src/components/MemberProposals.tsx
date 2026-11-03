'use client';
import { useEffect, useRef, useState } from 'react';
import { Plus, Send, Trash2, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { formatTimestamp } from '@/lib/dates';
import type { Summary } from '@/lib/types';
import DateField from './DateField';
import { usePreferences } from './Preferences';
import { useProgress } from './progress';
import { withFreshIdentity } from './Reauth';
import SectionHeader from './SectionHeader';
import { api, comparableName, PersonPicker } from './shared';

type Relation = 'child' | 'parent' | 'partner';
type Row = {
  key: number;
  name: string;
  as: Relation;
  of: Summary | null;
  type: 'biological' | 'adoptive' | 'unspecified';
  gender: 'male' | 'female' | 'unknown';
  dob: string;
  deceased: boolean;
  error: string;
  /** Existing members this may duplicate; sending again confirms the row. */
  matches: Summary[] | null;
};
type Proposal = {
  id: string;
  personName: string;
  linkName?: string;
  link?: { as: Relation };
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  rejectionReason?: string;
};
const relationLabels = {
  child: 'Anak dari',
  parent: 'Orang tua dari',
  partner: 'Pasangan dari',
} as const;
const relationOf = {
  child: 'Anak dari {0}',
  parent: 'Orang tua dari {0}',
  partner: 'Pasangan dari {0}',
} as const;
const statusLabels = {
  pending: 'Menunggu tinjauan',
  approved: 'Disetujui',
  rejected: 'Ditolak',
} as const;

export default function MemberProposals({
  relative,
  writable,
}: {
  relative?: Summary;
  writable: boolean;
}) {
  const { t, locale } = usePreferences();
  const nextKey = useRef(0);
  const blank = (of: Summary | null = null): Row => ({
    key: nextKey.current++,
    name: '',
    as: 'child',
    of,
    type: 'biological',
    gender: 'unknown',
    dob: '',
    deceased: false,
    error: '',
    matches: null,
  });
  const [rows, setRows] = useState<Row[]>(() => [blank(relative || null)]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reload, setReload] = useState(0);
  useProgress(rows.some((row) => row.name.trim() || row.dob));

  useEffect(() => {
    let stale = false;
    setLoading(true);
    api<{ requests: Proposal[] }>('/api/profile-requests?compact=1')
      .then((result) => {
        if (stale) return;
        setProposals(result.requests.filter((request) => request.link));
        setLoadError('');
      })
      .catch((e) => {
        if (!stale) setLoadError((e as Error).message);
      })
      .finally(() => {
        if (!stale) setLoading(false);
      });
    return () => {
      stale = true;
    };
  }, [reload]);

  const update = (key: number, change: Partial<Row>) =>
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, error: '', ...change } : row)),
    );

  async function findMatches(row: Row) {
    const found = await api<{ people: Summary[] }>(
      `/api/family?kind=search&q=${encodeURIComponent(row.name.trim())}`,
    );
    const year = row.dob.slice(0, 4);
    return found.people.filter(
      (candidate) =>
        comparableName(candidate.name) === comparableName(row.name) &&
        (!year || !candidate.dob || candidate.dob.slice(0, 4) === year),
    );
  }

  const send = (row: Row) =>
    api('/api/profile-requests', {
      method: 'POST',
      body: JSON.stringify({
        action: 'submit',
        link: {
          as: row.as,
          of: row.of!.id,
          type: row.as === 'partner' ? 'biological' : row.type,
        },
        person: {
          name: row.name.trim(),
          nickname: '',
          nicknames: [],
          gender: row.gender,
          dob: row.dob,
          dod: '',
          deceased: row.deceased,
          residence: '',
          email: '',
          phone: '',
          socialLinks: [],
          occupation: '',
          biography: '',
          education: [],
          expertise: [],
          interests: [],
          photo: '',
          version: 0,
        },
      }),
    });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setNotice('');
    setError('');
    const filled = rows.filter((row) => row.name.trim() || row.of !== (relative || null));
    if (!filled.length) {
      setError(t('Isi setidaknya satu anggota.'));
      return;
    }
    const incomplete = filled.filter((row) => !row.name.trim() || !row.of);
    if (incomplete.length) {
      const keys = new Set(incomplete.map((row) => row.key));
      setRows((current) =>
        current.map((row) =>
          keys.has(row.key) ? { ...row, error: t('Isi nama dan pilih anggota terkait.') } : row,
        ),
      );
      return;
    }
    setBusy(true);
    try {
      // Warn about likely duplicates once; sending again confirms those rows.
      const unchecked = filled.filter((row) => row.matches === null);
      const checked = await Promise.all(
        unchecked.map(async (row) => [row.key, await findMatches(row)] as const),
      );
      const warnings = new Map(checked);
      setRows((current) =>
        current.map((row) =>
          warnings.has(row.key) ? { ...row, matches: warnings.get(row.key)! } : row,
        ),
      );
      if (checked.some(([, matches]) => matches.length)) {
        setError(t('Periksa anggota yang mungkin sudah tercatat, lalu kirim lagi untuk lanjut.'));
        return;
      }
      const sent = new Set<number>();
      const failures = new Map<number, string>();
      for (const row of filled) {
        try {
          await withFreshIdentity(() => send(row));
          sent.add(row.key);
        } catch (e) {
          failures.set(row.key, (e as Error).message);
        }
      }
      setRows((current) => {
        const left = current
          .filter((row) => !sent.has(row.key))
          .map((row) => (failures.has(row.key) ? { ...row, error: failures.get(row.key)! } : row));
        return left.length ? left : [blank()];
      });
      if (sent.size) {
        setNotice(t(`${sent.size} permintaan dikirim untuk ditinjau.`));
        setReload((value) => value + 1);
      }
      if (failures.size) setError(t('Permintaan gagal dikirim.'));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="member-proposals">
      <SectionHeader
        title={t('Usulan anggota')}
        description={t('Anggota baru ditambahkan setelah permintaan disetujui pengelola.')}
      />
      <form className="management-card" onSubmit={submit}>
        <div className="table-wrap proposal-table-wrap">
          <table className="data-table proposal-table">
            <thead>
              <tr>
                <th scope="col">{t('Nama lengkap')}</th>
                <th scope="col">{t('Hubungan')}</th>
                <th scope="col">{t('Anggota terkait')}</th>
                <th scope="col">{t('Jenis hubungan')}</th>
                <th scope="col">{t('Jenis kelamin')}</th>
                <th scope="col">{t('Tanggal lahir')}</th>
                <th scope="col">{t('Meninggal')}</th>
                <th scope="col">
                  <span className="sr-only">{t('Tindakan')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                return (
                  <ProposalRow
                    key={row.key}
                    row={row}
                    position={t(`Baris ${index + 1}`)}
                    removable={rows.length > 1}
                    update={update}
                    remove={() =>
                      setRows((current) => current.filter((other) => other.key !== row.key))
                    }
                  />
                );
              })}
            </tbody>
          </table>
        </div>
        {notice && (
          <p className="success" role="status">
            {notice}
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="proposal-actions">
          <Button
            type="button"
            variant="outline"
            className="button secondary"
            disabled={busy || rows.length >= 20}
            onClick={() => setRows((current) => [...current, blank()])}
          >
            <Plus size={16} />
            {t('Tambah baris')}
          </Button>
          <Button
            type="submit"
            variant="default"
            className="button primary"
            aria-busy={busy}
            disabled={busy || !writable}
          >
            <Send size={16} />
            {busy ? t('Menyimpan…') : t('Kirim permintaan')}
          </Button>
        </div>
      </form>
      <section className="management-card">
        <h2>{t('Usulan saya')}</h2>
        {loading && !proposals.length && (
          <Skeleton
            className="skeleton skeleton-panel"
            role="status"
            aria-label={t('Memuat permintaan…')}
          />
        )}
        {loadError && (
          <p className="error" role="alert">
            {loadError}
            <Button
              variant="outline"
              className="button secondary"
              onClick={() => setReload((value) => value + 1)}
            >
              {t('Coba lagi')}
            </Button>
          </p>
        )}
        {!loading && !loadError && !proposals.length && (
          <p className="table-empty">{t('Belum ada permintaan.')}</p>
        )}
        {!!proposals.length && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">{t('Nama lengkap')}</th>
                  <th scope="col">{t('Hubungan')}</th>
                  <th scope="col">{t('Tanggal')}</th>
                  <th scope="col">{t('Status')}</th>
                  <th scope="col">{t('Alasan penolakan')}</th>
                </tr>
              </thead>
              <tbody>
                {proposals.map((proposal) => (
                  <tr className={`proposal-row request-${proposal.status}`} key={proposal.id}>
                    <td data-label={t('Nama lengkap')}>
                      <strong>{proposal.personName}</strong>
                    </td>
                    <td data-label={t('Hubungan')}>
                      {t(
                        relationOf[proposal.link!.as].replace(
                          '{0}',
                          proposal.linkName || t('anggota yang diarsipkan'),
                        ),
                      )}
                    </td>
                    <td data-label={t('Tanggal')} className="nowrap">
                      {formatTimestamp(proposal.createdAt, locale)}
                    </td>
                    <td data-label={t('Status')}>
                      <Badge
                        variant="outline"
                        className={`request-status request-status-${proposal.status}`}
                      >
                        {t(statusLabels[proposal.status])}
                      </Badge>
                    </td>
                    <td data-label={t('Alasan penolakan')}>{proposal.rejectionReason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function ProposalRow({
  row,
  position,
  removable,
  update,
  remove,
}: {
  row: Row;
  position: string;
  removable: boolean;
  update: (key: number, change: Partial<Row>) => void;
  remove: () => void;
}) {
  const { t } = usePreferences();
  const label = (text: string) => `${t(text)} · ${position}`;
  return (
    <>
      <tr className="proposal-input-row">
        <td data-label={t('Nama lengkap')}>
          <Input
            aria-label={label('Nama lengkap')}
            value={row.name}
            maxLength={120}
            onChange={(event) => update(row.key, { name: event.target.value, matches: null })}
          />
        </td>
        <td data-label={t('Hubungan')}>
          <NativeSelect
            aria-label={label('Hubungan')}
            value={row.as}
            onChange={(event) => update(row.key, { as: event.target.value as Relation })}
          >
            {(Object.keys(relationLabels) as Relation[]).map((as) => (
              <option key={as} value={as}>
                {t(relationLabels[as])}
              </option>
            ))}
          </NativeSelect>
        </td>
        <td data-label={t('Anggota terkait')} className="proposal-relative">
          {row.of ? (
            <span className="proposal-chosen">
              <strong>{row.of.name}</strong>
              <Button
                type="button"
                variant="ghost"
                className="icon-button"
                aria-label={label('Ganti anggota terkait')}
                onClick={() => update(row.key, { of: null })}
              >
                <X size={16} />
              </Button>
            </span>
          ) : (
            <PersonPicker
              compact
              placeholder="Cari anggota…"
              onSelect={(person) => update(row.key, { of: person })}
            />
          )}
        </td>
        <td data-label={t('Jenis hubungan')}>
          <NativeSelect
            aria-label={label('Jenis hubungan')}
            value={row.type}
            disabled={row.as === 'partner'}
            onChange={(event) => update(row.key, { type: event.target.value as Row['type'] })}
          >
            <option value="biological">{t('Biologis')}</option>
            <option value="adoptive">{t('Adopsi')}</option>
            <option value="unspecified">{t('Belum dicatat')}</option>
          </NativeSelect>
        </td>
        <td data-label={t('Jenis kelamin')}>
          <NativeSelect
            aria-label={label('Jenis kelamin')}
            value={row.gender}
            onChange={(event) => update(row.key, { gender: event.target.value as Row['gender'] })}
          >
            <option value="unknown">{t('Belum dicatat')}</option>
            <option value="male">{t('Laki-laki')}</option>
            <option value="female">{t('Perempuan')}</option>
          </NativeSelect>
        </td>
        <td data-label={t('Tanggal lahir')} className="proposal-date">
          <DateField value={row.dob} onChange={(dob) => update(row.key, { dob, matches: null })} />
        </td>
        <td data-label={t('Meninggal')}>
          <Checkbox
            aria-label={label('Sudah meninggal dunia')}
            checked={row.deceased}
            onCheckedChange={(value) => update(row.key, { deceased: value === true })}
          />
        </td>
        <td className="row-actions">
          {removable && (
            <Button
              type="button"
              variant="ghost"
              className="icon-button"
              aria-label={label('Hapus baris')}
              onClick={remove}
            >
              <Trash2 size={16} />
            </Button>
          )}
        </td>
      </tr>
      {(row.error || !!row.matches?.length) && (
        <tr className="proposal-row-message">
          <td colSpan={8}>
            {row.error && (
              <p className="error" role="alert">
                {row.error}
              </p>
            )}
            {!!row.matches?.length && (
              <p className="duplicate-warning" role="status">
                {t(`Mungkin sudah tercatat: ${row.matches.map((m) => m.name).join(', ')}`)}
              </p>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
