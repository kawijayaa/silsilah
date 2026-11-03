'use client';
import { useEffect, useState } from 'react';
import {
  Archive,
  ArrowRight,
  ClipboardList,
  Database,
  Download,
  GitBranch,
  History,
  LayoutDashboard,
  RefreshCw,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { FamilyMeta as Meta } from '@/lib/family-meta';
import type { Summary } from '@/lib/types';
import { formatDisplayDate } from '@/lib/dates';
import {
  manageHref,
  manageSections,
  sectionFromPath,
  type ManageSection,
} from '@/lib/manage-sections';
import AccountManager from './AccountManager';
import AuditLog from './AuditLog';
import BranchManager from './BranchManager';
import ImportPanel from './ImportPanel';
import SectionHeader from './SectionHeader';
import { api, downloadJson, Loading } from './shared';
import { confirmDiscard } from './progress';
import { usePreferences } from './Preferences';

const sectionInfo: Record<ManageSection, { label: string; icon: typeof Users }> = {
  '': { label: 'Ringkasan', icon: LayoutDashboard },
  akun: { label: 'Akun', icon: Users },
  cabang: { label: 'Cabang keluarga', icon: GitBranch },
  arsip: { label: 'Arsip anggota', icon: Archive },
  data: { label: 'Impor & ekspor', icon: Database },
  riwayat: { label: 'Riwayat perubahan', icon: History },
};

/** A plain link that navigates inside /kelola without reloading the page. */
function useSectionLink(go: (section: ManageSection) => void) {
  return (section: ManageSection) => ({
    href: manageHref(section),
    onClick: (event: React.MouseEvent<HTMLAnchorElement>) => {
      // Let the browser handle new-tab and new-window clicks.
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
      event.preventDefault();
      go(section);
    },
  });
}

export default function ManagePage({
  meta,
  initialSection,
  onRefresh,
  notify,
}: {
  meta: Meta | null;
  initialSection: ManageSection;
  onRefresh: () => void;
  notify: (text: string) => void;
}) {
  const { t } = usePreferences();
  const [section, setSection] = useState<ManageSection>(initialSection);
  useEffect(() => {
    const restore = () => setSection(sectionFromPath(window.location.pathname) ?? '');
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);
  // On phones the subpage tabs scroll sideways; keep the current one in view.
  useEffect(() => {
    document
      .querySelector('.manage-nav [aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [section]);
  async function go(next: ManageSection) {
    if (next === section || !(await confirmDiscard())) return;
    window.history.pushState(null, '', manageHref(next));
    setSection(next);
    document.querySelector('.management-content')?.scrollTo({ top: 0 });
  }
  const link = useSectionLink(go);
  const writable = !!meta?.writable;
  return (
    <div className="manage-layout">
      <nav className="manage-nav" aria-label={t('Bagian pengelolaan')}>
        {manageSections.map((id) => {
          const { label, icon: Icon } = sectionInfo[id];
          return (
            <a
              key={id || 'overview'}
              {...link(id)}
              className="manage-nav-item"
              aria-current={section === id ? 'page' : undefined}
            >
              <Icon size={17} aria-hidden="true" />
              {t(label)}
            </a>
          );
        })}
      </nav>
      <div className="manage-body">
        {meta?.writable === false && (
          <p className="notice-banner">
            {t(
              'Demo ini hanya dapat dibaca. Hubungkan Supabase sesuai README untuk mengaktifkan penyimpanan.',
            )}
          </p>
        )}
        {section === '' && <Overview meta={meta} link={link} />}
        {section === 'akun' && <AccountManager writable={writable} notify={notify} />}
        {section === 'cabang' && (
          <BranchManager
            branches={meta?.branches || []}
            writable={writable}
            onRefresh={onRefresh}
            notify={notify}
          />
        )}
        {section === 'arsip' && (
          <ArchivedMembers
            revision={meta?.revision}
            writable={writable}
            onRefresh={onRefresh}
            notify={notify}
          />
        )}
        {section === 'data' && (
          <>
            <SectionHeader
              title={t('Impor & ekspor')}
              description={t('Simpan salinan data keluarga atau tambahkan anggota dari file JSON.')}
            />
            <div className="manage-grid">
              <Backup count={meta?.count || 0} />
              <ImportPanel writable={writable} onRefresh={onRefresh} notify={notify} />
            </div>
          </>
        )}
        {section === 'riwayat' && (
          <>
            <SectionHeader
              title={t('Riwayat perubahan')}
              description={t('Setiap perubahan oleh pengelola, terbaru di atas.')}
            />
            <AuditLog revision={meta?.revision} filter table />
          </>
        )}
      </div>
    </div>
  );
}

function Overview({ meta, link }: { meta: Meta | null; link: ReturnType<typeof useSectionLink> }) {
  const { t } = usePreferences();
  const [accounts, setAccounts] = useState<number | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    api<{ accounts: unknown[] }>('/api/accounts', { signal: controller.signal })
      .then((result) => setAccounts(result.accounts.length))
      .catch(() => {});
    return () => controller.abort();
  }, []);
  const tiles: {
    label: string;
    value: number | null | undefined;
    icon: typeof Users;
    href: ReturnType<typeof link> | { href: string };
  }[] = [
    { label: 'Anggota aktif', value: meta?.count, icon: Users, href: { href: '/' } },
    {
      label: 'Permintaan menunggu',
      value: meta?.pendingRequests,
      icon: ClipboardList,
      href: { href: '/permintaan' },
    },
    { label: 'Akun', value: accounts, icon: Users, href: link('akun') },
    {
      label: 'Cabang keluarga',
      value: meta?.branches.length,
      icon: GitBranch,
      href: link('cabang'),
    },
    { label: 'Diarsipkan', value: meta?.archived, icon: Archive, href: link('arsip') },
  ];
  return (
    <>
      <SectionHeader
        title={t('Ringkasan')}
        description={t('Keadaan silsilah keluarga dan perubahan terakhir.')}
      />
      <div className="stat-grid">
        {tiles.map((tile) => (
          <a key={tile.label} className="stat-tile" {...tile.href}>
            <span className="stat-label">
              <tile.icon size={16} aria-hidden="true" />
              {t(tile.label)}
            </span>
            <strong>{tile.value ?? '…'}</strong>
          </a>
        ))}
      </div>
      <section className="panel">
        <header className="panel-header">
          <h3>{t('Aktivitas terbaru')}</h3>
          <a className="panel-link" {...link('riwayat')}>
            {t('Lihat semua')}
            <ArrowRight size={15} aria-hidden="true" />
          </a>
        </header>
        <AuditLog revision={meta?.revision} pageSize={6} more={false} />
      </section>
    </>
  );
}

function Backup({ count }: { count: number }) {
  const { t } = usePreferences();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  return (
    <section className="panel">
      <header className="panel-header">
        <h3>
          <Download size={18} aria-hidden="true" />
          {t('Salinan data keluarga')}
        </h3>
      </header>
      <p className="muted">
        {t(
          'Simpan salinan anggota, foto, hubungan, dan riwayat sebelum melakukan perubahan besar.',
        )}
      </p>
      <div className="backup-stat">
        <strong>{count}</strong>
        <span>{t('anggota aktif')}</span>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <Button
        variant="outline"
        className="button secondary full"
        disabled={busy}
        aria-busy={busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            await downloadJson('/api/family?kind=export', 'silsilah.json');
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Download size={18} />
        {t('Unduh salinan JSON')}
      </Button>
      <small className="muted">
        {t('Simpan file ini secara pribadi. Gunakan impor JSON untuk memulihkannya.')}
      </small>
    </section>
  );
}

function ArchivedMembers({
  revision,
  writable,
  onRefresh,
  notify,
}: {
  revision?: number;
  writable: boolean;
  onRefresh: () => void;
  notify: (text: string) => void;
}) {
  const { t, locale } = usePreferences();
  const [people, setPeople] = useState<Summary[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0),
    [restoring, setRestoring] = useState<string | null>(null),
    [query, setQuery] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api<{ people: Summary[] }>('/api/family?kind=archived', { signal: controller.signal })
      .then((r) => {
        if (!controller.signal.aborted) setPeople(r.people);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [revision, retry]);
  async function restore(id: string) {
    setRestoring(id);
    setError('');
    try {
      await api('/api/people', { method: 'POST', body: JSON.stringify({ action: 'restore', id }) });
      onRefresh();
      notify(t('Anggota dipulihkan.'));
    } catch (e) {
      setError((e as Error).message);
    }
    setRestoring(null);
  }
  const needle = query.trim().toLowerCase();
  const visible = needle
    ? people.filter((p) => `${p.name} ${p.nickname}`.toLowerCase().includes(needle))
    : people;
  return (
    <>
      <SectionHeader
        title={t('Arsip anggota')}
        description={t(
          'Anggota yang diarsipkan disembunyikan dari silsilah. Memulihkan mengembalikan profil dan hubungannya.',
        )}
      />
      {error && (
        <div className="error" role="alert">
          {error}
          <Button
            variant="outline"
            className="button secondary"
            onClick={() => setRetry((value) => value + 1)}
          >
            {t('Coba lagi')}
          </Button>
        </div>
      )}
      {loading ? (
        <Loading text={t('Memuat keluarga…')} />
      ) : !people.length ? (
        !error && <p className="table-empty">{t('Belum ada anggota yang diarsipkan.')}</p>
      ) : (
        <>
          {people.length > 8 && (
            <Input
              type="search"
              className="table-filter"
              value={query}
              placeholder={t('Saring nama…')}
              aria-label={t('Saring anggota yang diarsipkan')}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">{t('Nama')}</th>
                  <th scope="col">{t('Nama panggilan')}</th>
                  <th scope="col">{t('Tanggal lahir')}</th>
                  <th scope="col">
                    <span className="sr-only">{t('Tindakan')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((p) => (
                  <tr key={p.id} className="archived-row">
                    <td data-label={t('Nama')}>
                      <strong>{p.name}</strong>
                    </td>
                    <td data-label={t('Nama panggilan')}>{p.nickname || '—'}</td>
                    <td data-label={t('Tanggal lahir')}>
                      {p.dob ? formatDisplayDate(p.dob, locale) : '—'}
                    </td>
                    <td className="row-actions">
                      <Button
                        variant="outline"
                        className="button secondary"
                        disabled={!!restoring || !writable}
                        aria-busy={restoring === p.id}
                        aria-label={`${t('Pulihkan')} ${p.name}`}
                        onClick={() => restore(p.id)}
                      >
                        <RefreshCw size={15} />
                        {t('Pulihkan')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
