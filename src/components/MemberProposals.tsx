'use client';
import { useEffect, useRef, useState } from 'react';
import { Pencil, Send, Trash2, UserPlus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { formatTimestamp } from '@/lib/dates';
import type { Summary } from '@/lib/types';
import DateField from './DateField';
import MemberEditor, { type MemberValues } from './MemberEditor';
import { usePreferences } from './Preferences';
import { useProgress } from './progress';
import { withFreshIdentity } from './Reauth';
import SectionHeader from './SectionHeader';
import { api, comparableName, PersonChoice, soleCurrentPartner } from './shared';

type Relation = 'child' | 'parent' | 'partner';
type Row = {
  key: number;
  /** Everything about the new member, including what only the full form edits. */
  details: MemberValues;
  /** Bumped when the form applies values, so date input text follows them. */
  applied: number;
  as: Relation;
  of: Summary | null;
  coParent: Summary | null;
  type: 'biological' | 'adoptive' | 'unspecified';
  error: string;
  /** Existing members this may duplicate; sending again confirms the row. */
  matches: Summary[] | null;
};
type Proposal = {
  id: string;
  personName: string;
  linkName?: string;
  coParentName?: string;
  link?: { as: Relation };
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  rejectionReason?: string;
};
const blankDetails: MemberValues = {
  name: '',
  nickname: '',
  nicknames: [],
  branchIds: [],
  gender: 'unknown',
  dob: '',
  dod: '',
  residence: '',
  email: '',
  phone: '',
  socialLinks: [],
  education: [],
  occupation: '',
  expertise: [],
  interests: [],
  photo: '',
  biography: '',
  deceased: false,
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
    details: blankDetails,
    applied: 0,
    as: 'child',
    of,
    coParent: null,
    type: 'biological',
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
  /** The row whose details are open in the form, or 'new' for a member not yet in the table. */
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  useProgress(rows.some((row) => row.details !== blankDetails));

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
  /** A child's other parent is usually the chosen parent's partner; suggest only that. */
  const choose = (key: number, of: Summary | null) => {
    update(key, { of });
    if (!of) return;
    soleCurrentPartner(of.id)
      .then((partner) => {
        if (!partner) return;
        setRows((current) =>
          current.map((row) =>
            row.key === key && row.of?.id === of.id && !row.coParent
              ? { ...row, coParent: partner }
              : row,
          ),
        );
      })
      .catch(() => {});
  };
  useEffect(() => {
    if (relative) choose(rows[0].key, relative);
  }, []);

  async function findMatches(row: Row) {
    const found = await api<{ people: Summary[] }>(
      `/api/family?kind=search&q=${encodeURIComponent(row.details.name.trim())}`,
    );
    const year = row.details.dob.slice(0, 4);
    return found.people.filter(
      (candidate) =>
        comparableName(candidate.name) === comparableName(row.details.name) &&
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
          ...(row.as === 'child' && row.coParent ? { coParent: row.coParent.id } : {}),
        },
        person: { ...row.details, name: row.details.name.trim(), version: 0 },
      }),
    });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setNotice('');
    setError('');
    const filled = rows.filter(
      (row) => row.details !== blankDetails || row.of?.id !== relative?.id,
    );
    if (!filled.length) {
      setError(t('Isi setidaknya satu anggota.'));
      return;
    }
    const incomplete = filled.filter((row) => !row.details.name.trim() || !row.of);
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

  const editingRow = rows.find((row) => row.key === editing);
  /** A new member fills the untouched starting row before adding another. */
  const addMember = (details: MemberValues) =>
    setRows((current) => {
      const empty = current.find(
        (row) => row.details === blankDetails && (!relative || row.of?.id === relative.id),
      );
      if (!empty) return [...current, { ...blank(), details }];
      return current.map((row) =>
        row === empty ? { ...row, details, applied: row.applied + 1, error: '' } : row,
      );
    });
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
                    choose={choose}
                    edit={() => setEditing(row.key)}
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
            onClick={() => setEditing('new')}
          >
            <UserPlus size={16} />
            {t('Tambah anggota')}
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
      {editing === 'new' && (
        <MemberEditor
          person={null}
          draft={blankDetails}
          onClose={() => setEditing(null)}
          onDraft={(details) => {
            addMember(details);
            setEditing(null);
          }}
        />
      )}
      {editingRow && (
        <MemberEditor
          person={null}
          draft={editingRow.details}
          draftTitle="Ubah data anggota"
          onClose={() => setEditing(null)}
          onDraft={(details) => {
            const before = editingRow.details;
            update(editingRow.key, {
              details,
              applied: editingRow.applied + 1,
              matches:
                before.name === details.name && before.dob === details.dob
                  ? editingRow.matches
                  : null,
            });
            setEditing(null);
          }}
        />
      )}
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
                        (proposal.coParentName
                          ? 'Anak dari {0} dan {1}'.replace('{1}', proposal.coParentName)
                          : relationOf[proposal.link!.as]
                        ).replace('{0}', proposal.linkName || t('anggota yang diarsipkan')),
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
  choose,
  edit,
  remove,
}: {
  row: Row;
  position: string;
  removable: boolean;
  update: (key: number, change: Partial<Row>) => void;
  choose: (key: number, of: Summary | null) => void;
  edit: () => void;
  remove: () => void;
}) {
  const { t } = usePreferences();
  const label = (text: string) => `${t(text)} · ${position}`;
  const detail = (change: Partial<MemberValues>) => ({
    details: { ...row.details, ...change },
  });
  return (
    <>
      <tr className="proposal-input-row">
        <td data-label={t('Nama lengkap')}>
          <Input
            aria-label={label('Nama lengkap')}
            value={row.details.name}
            maxLength={120}
            onChange={(event) =>
              update(row.key, { ...detail({ name: event.target.value }), matches: null })
            }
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
          <PersonChoice
            person={row.of}
            label={label('Anggota terkait')}
            onChange={(of) => choose(row.key, of)}
          />
          {row.as === 'child' && (
            <div className="proposal-co-parent">
              <span>{t('Orang tua kedua (opsional)')}</span>
              <PersonChoice
                person={row.coParent}
                label={label('Orang tua kedua')}
                onChange={(coParent) => update(row.key, { coParent })}
              />
            </div>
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
            value={row.details.gender}
            onChange={(event) =>
              update(row.key, detail({ gender: event.target.value as MemberValues['gender'] }))
            }
          >
            <option value="unknown">{t('Belum dicatat')}</option>
            <option value="male">{t('Laki-laki')}</option>
            <option value="female">{t('Perempuan')}</option>
          </NativeSelect>
        </td>
        <td data-label={t('Tanggal lahir')} className="proposal-date">
          <DateField
            key={row.applied}
            value={row.details.dob}
            onChange={(dob) => update(row.key, { ...detail({ dob }), matches: null })}
          />
        </td>
        <td data-label={t('Meninggal')}>
          <Checkbox
            aria-label={label('Sudah meninggal dunia')}
            checked={row.details.deceased}
            onCheckedChange={(value) => update(row.key, detail({ deceased: value === true }))}
          />
        </td>
        <td className="row-actions">
          <Button
            type="button"
            variant="ghost"
            className="icon-button"
            aria-label={label('Ubah data anggota')}
            title={t('Ubah data anggota')}
            onClick={edit}
          >
            <Pencil size={16} />
          </Button>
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
