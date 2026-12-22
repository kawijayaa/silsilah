'use client';
import { useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatTimestamp } from '@/lib/dates';
import type { Summary } from '@/lib/types';
import MemberEditor from './MemberEditor';
import { usePreferences } from './Preferences';
import SectionHeader from './SectionHeader';
import { api } from './shared';

type Relation = 'child' | 'parent' | 'partner';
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
  linked,
}: {
  relative?: Summary;
  writable: boolean;
  /** Whether an admin has linked this account to a member; others can only look. */
  linked: boolean;
}) {
  const { t, locale } = usePreferences();
  // A profile's "propose a relative" link opens the form with that person filled in.
  const [adding, setAdding] = useState<{ of?: Summary } | null>(
    relative && linked ? { of: relative } : null,
  );
  const [notice, setNotice] = useState('');
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reload, setReload] = useState(0);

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

  return (
    <div className="member-proposals">
      <SectionHeader
        description={t('Anggota baru ditambahkan setelah permintaan disetujui pengelola.')}
      >
        <Button
          disabled={!writable || !linked}
          onClick={() => {
            setNotice('');
            setAdding({});
          }}
        >
          <UserPlus size={16} />
          {t('Ajukan anggota baru')}
        </Button>
      </SectionHeader>
      {!linked && (
        <p className="scam-note">
          {t('Minta pengelola menautkan akun ini ke profil Anda terlebih dahulu.')}
        </p>
      )}
      {notice && (
        <p className="success" role="status">
          {notice}
        </p>
      )}
      {adding && (
        <MemberEditor
          person={null}
          requestMode
          propose={adding}
          onClose={() => setAdding(null)}
          onSaved={(_id, status) => {
            setAdding(null);
            setNotice(
              t(
                status === 'approved'
                  ? 'Anggota baru langsung ditambahkan.'
                  : 'Permintaan dikirim untuk ditinjau.',
              ),
            );
            setReload((value) => value + 1);
          }}
        />
      )}
      <section aria-label={t('Permintaan saya')}>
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
