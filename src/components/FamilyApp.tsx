'use client';
import { usePreferences, PreferenceControls } from './Preferences';
import { useCallback, useEffect, useState, useRef } from 'react';
import dynamic from 'next/dynamic';
import {
  TreePine,
  Network,
  Users,
  GitCompareArrows,
  Settings2,
  ClipboardList,
  LogOut,
  ArrowRight,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronDown,
  Plus,
  X,
  MapPin,
  GraduationCap,
  BriefcaseBusiness,
  Heart,
  Lightbulb,
  CalendarDays,
  Leaf,
  ShieldCheck,
  BookOpen,
  Pencil,
  Archive,
  RefreshCw,
  Download,
  Link2,
  Trash2,
  Check,
  Info,
  Focus,
  Search,
  Menu,
  ImagePlus,
} from 'lucide-react';
import type {
  Education,
  GraphResult,
  Person,
  Relation,
  Role,
  Summary,
  ParentLink,
  Partnership,
  Audit,
} from '@/lib/types';
import { summary } from '@/lib/types';
import { generationLabel } from '@/lib/kinship';
import ImportPanel from './ImportPanel';
import AccountManager from './AccountManager';
import DateField from './DateField';
import ImageCropper from './ImageCropper';
import { formatDate, formatTimestamp } from '@/lib/dates';
import ProfileRequests from './ProfileRequests';
import { api, Avatar, Field, Loading, Modal, PersonPicker, ProfileDialog } from './shared';
const FamilyGraph = dynamic(() => import('./FamilyGraph'), {
  ssr: false,
  loading: () => <Loading text="Menyiapkan silsilah…" />,
});
type Page = 'tree' | 'directory' | 'relations' | 'manage' | 'requests';
type Meta = {
  count: number;
  archived: number;
  revision: number;
  role: Role;
  writable: boolean;
  storage: string;
  audit: Audit[];
  startingPerson: Summary | null;
  referencePerson: Summary | null;
  focusPerson: Summary | null;
};
type Profile = {
  person: Person;
  relation: Relation;
  links: (ParentLink & { person: Summary })[];
  partners: (Partnership & { person: Summary })[];
};
type RelationResult = Relation & { people: Summary[]; a: Summary; b: Summary };
const initialPerson: Summary = {
  id: 'siti',
  name: 'Siti Nurhaliza',
  nickname: 'Siti',
  dob: '1987-04-21',
  residence: 'Bandung, Jawa Barat',
  gender: 'female',
  deceased: false,
  hasPhoto: false,
  version: 1,
};
function dateLabel(date: string, _locale: string) {
  return formatDate(date) || 'Belum dicatat';
}
export default function FamilyApp({
  ownPersonId,
  role,
  username,
  demo,
  defaultPerson,
}: {
  ownPersonId?: string;
  role: Role;
  username: string;
  demo: boolean;
  defaultPerson?: Summary;
}) {
  const { t, locale } = usePreferences();

  const [page, setPage] = useState<Page>('tree'),
    [meta, setMeta] = useState<Meta | null>(null),
    [graph, setGraph] = useState<GraphResult | null>(null),
    [graphBusy, setGraphBusy] = useState(false),
    [error, setError] = useState(''),
    [toast, setToast] = useState('');
  const [reference, setReference] = useState<Summary>(defaultPerson || initialPerson),
    [focus, setFocus] = useState<Summary>(defaultPerson || initialPerson),
    [selected, setSelected] = useState<string | null>(null),
    [profile, setProfile] = useState<Profile | null>(null),
    [profileBusy, setProfileBusy] = useState(false),
    [profileError, setProfileError] = useState('');
  const [mode, setMode] = useState('all'),
    [depth, setDepth] = useState(0),
    [centerRequest, setCenterRequest] = useState(0),
    [path, setPath] = useState<string[]>([]),
    [revision, setRevision] = useState(0),
    [refPicker, setRefPicker] = useState(false),
    [help, setHelp] = useState(false),
    [edit, setEdit] = useState<Person | null | undefined>(undefined),
    [link, setLink] = useState<Person | null>(null),
    [menu, setMenu] = useState(false);
  const notify = useCallback((text: string) => {
    setToast(text);
  }, []);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(''), 5000);
      return () => clearTimeout(t);
    }
  }, [toast]);
  useEffect(() => {
    let stale = false;
    api<Meta>(`/api/family?kind=meta&ref=${reference.id}&focus=${focus.id}`)
      .then((data) => {
        if (stale) return;
        setMeta(data);
        if (data.referencePerson || data.startingPerson)
          setReference(data.referencePerson || data.startingPerson!);
        if (data.focusPerson || data.startingPerson)
          setFocus(data.focusPerson || data.startingPerson!);
      })
      .catch((e) => {
        if (!stale) setError(e.message);
      });
    return () => {
      stale = true;
    };
  }, [revision, reference.id, focus.id]);
  useEffect(() => {
    let stale = false;
    setGraphBusy(true);
    setError('');
    api<GraphResult>(
      `/api/family?focus=${focus.id}&ref=${reference.id}&mode=${mode}&depth=${depth}&path=${path.join(',')}`,
    )
      .then((g) => {
        if (!stale) {
          setGraph(g);
          setGraphBusy(false);
        }
      })
      .catch((e) => {
        if (!stale) {
          setError(e.message);
          setGraphBusy(false);
        }
      });
    return () => {
      stale = true;
    };
  }, [focus.id, reference.id, mode, depth, path, revision]);
  useEffect(() => {
    if (!selected) {
      setProfile(null);
      setProfileError('');
      return;
    }
    let stale = false;
    setProfile(null);
    setProfileBusy(true);
    setProfileError('');
    api<Profile>(`/api/family?kind=profile&id=${selected}&ref=${reference.id}`)
      .then((p) => {
        if (!stale) {
          setProfile(p);
          setProfileBusy(false);
        }
      })
      .catch((e) => {
        if (!stale) {
          setProfileError(e.message);
          setProfileBusy(false);
        }
      });
    return () => {
      stale = true;
    };
  }, [selected, reference.id, revision]);
  const refresh = () => {
    setRevision((r) => r + 1);
  };
  const navigate = (next: Page) => {
    setPage(next);
    setMenu(false);
    setSelected(null);
  };
  const showTree = (p: Summary) => {
    setFocus(p);
    setCenterRequest((n) => n + 1);
    setPage('tree');
    setSelected(null);
    setPath([]);
  };
  const useReference = (p: Summary) => {
    setReference(p);
    setFocus(p);
    setCenterRequest((n) => n + 1);
    setSelected(null);
    setRefPicker(false);
    setPath([]);
    notify(t(`${p.name} menjadi orang acuan.`));
  };
  async function logout() {
    try {
      await api('/api/auth', { method: 'DELETE' });
      window.location.href = '/masuk';
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function archive(person: Person) {
    if (
      !confirm(
        t(
          `Arsipkan ${person.name}? Profil akan disembunyikan, dan hubungan yang melaluinya tidak ditampilkan. Data dapat dipulihkan melalui Kelola.`,
        ),
      )
    )
      return;
    try {
      await api('/api/people', {
        method: 'POST',
        body: JSON.stringify({ action: 'archive', id: person.id }),
      });
      setSelected(null);
      if (reference.id === person.id) setReference(initialPerson);
      if (focus.id === person.id) setFocus(initialPerson);
      refresh();
      notify(t('Anggota diarsipkan.'));
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div className="app-shell graph-workspace">
      <aside className={`sidebar ${menu ? 'mobile-open' : ''}`}>
        <a href="/" className="brand">
          <span className="brand-symbol">
            <TreePine size={26} />
          </span>
          <span>
            silsilah<span className="brand-dot">.</span>
          </span>
        </a>
        <nav aria-label={t('Navigasi utama')}>
          {(
            [
              { id: 'tree', label: t('Silsilah keluarga'), icon: Network },
              { id: 'directory', label: t('Daftar anggota'), icon: Users },
              { id: 'relations', label: t('Cari hubungan'), icon: GitCompareArrows },
              ...(role === 'admin'
                ? [
                    { id: 'requests', label: t('Permintaan profil'), icon: ClipboardList },
                    { id: 'manage', label: t('Kelola keluarga'), icon: Settings2 },
                  ]
                : []),
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              className={`nav-item ${page === item.id ? 'active' : ''}`}
              onClick={() => navigate(item.id as Page)}
            >
              <item.icon size={21} />
              {item.label}
              {page === item.id && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="nav-item" onClick={() => setHelp(true)}>
            <BookOpen size={20} />
            {t('Panduan singkat')}
          </button>
          <div className="account">
            <span className="account-avatar">
              <ShieldCheck size={21} />
            </span>
            <span>
              <strong>{username}</strong>
              <small>{role === 'admin' ? 'Admin' : 'Family'}</small>
            </span>
            <button
              aria-label={t('Keluar dari perangkat ini')}
              className="icon-button"
              onClick={logout}
            >
              <LogOut size={19} />
            </button>
          </div>
        </div>
      </aside>
      {menu && (
        <button
          className="sidebar-overlay"
          aria-label={t('Tutup navigasi')}
          onClick={() => setMenu(false)}
        />
      )}
      <div className="app-main">
        <header className="workspace-header">
          <div className="workspace-title">
            <button
              className="icon-button mobile-menu"
              aria-label={t('Buka navigasi')}
              onClick={() => setMenu(!menu)}
            >
              <Menu size={23} />
            </button>
            <div>
              <h1>{t('Silsilah keluarga')}</h1>
              <span>
                {meta?.count ?? '…'} {t('anggota tercatat')}
              </span>
            </div>
          </div>
          <div className="workspace-search">
            <PersonPicker
              onSelect={(p) => {
                setFocus(p);
                setCenterRequest((n) => n + 1);
                setSelected(p.id);
              }}
            />
          </div>
          <PreferenceControls />
          {role === 'admin' && (
            <button
              className="button primary add-button"
              aria-label={t('Tambah anggota')}
              disabled={meta?.writable === false}
              onClick={() => setEdit(null)}
            >
              <Plus size={19} />
              <span>{t('Tambah anggota')}</span>
            </button>
          )}
        </header>
        {error && (
          <div className="page-error" role="alert">
            {error}
            <button className="text-button" onClick={refresh}>
              {t('Coba lagi')}
            </button>
          </div>
        )}
        <div className="workspace-content">
          <section className="tree-section">
            <div className="tree-toolbar">
              <div className="segmented" aria-label={t('Jenis tampilan')}>
                {[
                  ['all', t('Semua anggota')],
                  ['nearby', t('Keluarga dekat')],
                  ['ancestors', t('Leluhur')],
                  ['descendants', t('Keturunan')],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    aria-pressed={mode === id}
                    className={mode === id ? 'active' : ''}
                    onClick={() => {
                      setMode(id);
                      setDepth(id === 'all' ? 0 : depth || 2);
                      setPath([]);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="tree-options">
                <label className="depth-select">
                  {t('Jangkauan')}
                  <select
                    aria-label={t('Jangkauan generasi')}
                    value={depth}
                    onChange={(e) => {
                      const d = Number(e.target.value);
                      setDepth(d);
                      setMode(d === 0 ? 'all' : mode === 'all' ? 'nearby' : mode);
                      setPath([]);
                    }}
                  >
                    <option value={0}>{t('Semua anggota')}</option>
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <option key={n} value={n}>
                        {t(`${n} generasi`)}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="reference-select"
                  disabled={meta?.count === 0}
                  onClick={() => setRefPicker(true)}
                >
                  <span className="reference-tiny" />
                  <span>
                    <small>{t('Acuan')}</small>
                    <strong>
                      {meta?.count === 0 ? '—' : reference.nickname || reference.name}
                    </strong>
                  </span>
                  <ChevronDown size={17} />
                </button>
              </div>
            </div>
            <div className="tree-info">
              <span>
                <span className="status-dot" />
                {graph
                  ? t(`${graph.shown} dari ${graph.count} anggota ditampilkan`)
                  : t('Memuat silsilah…')}
                {graphBusy && t(' · Memuat…')}
              </span>
              <button
                className="text-button"
                onClick={() => {
                  setFocus(reference);
                  setCenterRequest((n) => n + 1);
                  setPath([]);
                }}
              >
                <Focus size={15} />
                {t('Kembali ke acuan')}
              </button>
            </div>
            {graph?.people.length ? (
              <FamilyGraph
                graph={graph}
                reference={reference.id}
                focus={focus.id}
                centerRequest={centerRequest}
                selected={selected}
                path={path}
                onSelect={setSelected}
              />
            ) : graph ? (
              <div className="empty-state graph-empty">
                <Network size={36} />
                <h2>{t('Belum ada anggota')}</h2>
                {role === 'admin' && (
                  <button
                    className="button primary"
                    disabled={!meta?.writable}
                    onClick={() => setEdit(null)}
                  >
                    <Plus size={18} />
                    {t('Tambah anggota')}
                  </button>
                )}
              </div>
            ) : (
              <Loading text={t('Memuat keluarga…')} />
            )}
            {graph?.truncated && (
              <div className="branch-notice">
                <Info size={18} />
                {t(
                  'Cabang ini besar. Pilih salah satu anggota sebagai fokus untuk menjelajahi cabang berikutnya.',
                )}
              </div>
            )}
            <footer className="tree-footer">
              <button className="text-button" onClick={() => navigate('directory')}>
                {t('Lihat sebagai daftar')}
                <ArrowRight size={16} />
              </button>
            </footer>
          </section>
          {page !== 'tree' && (
            <aside
              className="workspace-panel"
              aria-label={t(
                page === 'directory'
                  ? 'Daftar anggota'
                  : page === 'relations'
                    ? 'Cari hubungan'
                    : page === 'requests'
                      ? 'Permintaan profil'
                      : 'Kelola keluarga',
              )}
            >
              <header className="tool-panel-heading">
                <h2>
                  {t(
                    page === 'directory'
                      ? 'Daftar anggota'
                      : page === 'relations'
                        ? 'Cari hubungan'
                        : page === 'requests'
                          ? 'Permintaan profil'
                          : 'Kelola keluarga',
                  )}
                </h2>
                <button
                  className="icon-button"
                  aria-label={t('Tutup panel')}
                  onClick={() => setPage('tree')}
                >
                  <X size={22} />
                </button>
              </header>
              {page === 'directory' && (
                <Directory
                  revision={revision}
                  onSelect={(p) => setSelected(p.id)}
                  onTree={showTree}
                />
              )}
              {page === 'relations' && (
                <Relations
                  reference={reference}
                  onProfile={(id) => setSelected(id)}
                  onPath={(result) => {
                    setFocus(result.a);
                    setReference(result.a);
                    setCenterRequest((n) => n + 1);
                    setPath(result.path);
                    setPage('tree');
                  }}
                />
              )}
              {page === 'requests' && role === 'admin' && (
                <ProfileRequests admin revision={meta?.revision} onRefresh={refresh} standalone />
              )}
              {page === 'manage' && role === 'admin' && (
                <Management meta={meta} onRefresh={refresh} notify={notify} />
              )}
            </aside>
          )}
        </div>
      </div>
      {selected && (
        <ProfileDialog onClose={() => setSelected(null)}>
          <button
            className="profile-scrim"
            tabIndex={-1}
            aria-label={t('Tutup profil melalui latar')}
            onClick={() => setSelected(null)}
          />
          <aside className="profile-panel" aria-label={t('Profil anggota')}>
            <header>
              <span className="eyebrow">{t('PROFIL ANGGOTA')}</span>
              <button
                className="icon-button"
                aria-label={t('Tutup profil')}
                onClick={() => setSelected(null)}
              >
                <X size={23} />
              </button>
            </header>
            {profileBusy ? (
              <Loading text={t('Memuat profil…')} />
            ) : profileError ? (
              <div className="error" role="alert">
                {profileError}
                <button className="text-button" onClick={refresh}>
                  {t('Coba lagi')}
                </button>
              </div>
            ) : (
              profile && (
                <>
                  <div className="profile-hero">
                    <Avatar person={summary(profile.person)} size="large" />
                    <h2>{profile.person.name}</h2>
                    <p>
                      {profile.person.nickname
                        ? t(`Dikenal sebagai ${profile.person.nickname}`)
                        : t('Anggota keluarga kita')}
                    </p>
                    {profile.person.deceased && (
                      <span className="memory-tag">{t('Dalam kenangan')}</span>
                    )}
                  </div>
                  <div className="generation-box">
                    <span className="eyebrow">
                      {t('TERHADAP')}&nbsp;
                      {reference.name.toLocaleUpperCase('id-ID')}
                    </span>
                    <strong>
                      {selected === reference.id
                        ? t('Orang acuan')
                        : t(generationLabel(profile.relation))}
                    </strong>
                    <span>{t(profile.relation.label)}</span>
                    {profile.relation.incomplete && (
                      <small>{t('Data hubungan belum lengkap.')}</small>
                    )}
                  </div>
                  <div className="profile-actions">
                    <button
                      className="button primary"
                      onClick={() => showTree(summary(profile.person))}
                    >
                      <Network size={17} />
                      {t('Lihat di silsilah')}
                    </button>
                    <button
                      className="button secondary"
                      onClick={() => useReference(summary(profile.person))}
                    >
                      <Focus size={17} />
                      {t('Jadikan acuan')}
                    </button>
                  </div>
                  <div className="profile-details">
                    <Detail
                      icon={CalendarDays}
                      label={t('Tanggal lahir')}
                      value={t(dateLabel(profile.person.dob, locale))}
                    />
                    <Detail
                      icon={MapPin}
                      label={
                        profile.person.deceased ? t('Domisili terakhir') : t('Domisili saat ini')
                      }
                      value={profile.person.residence || t('Belum dicatat')}
                    />
                    <Detail
                      icon={BriefcaseBusiness}
                      label={t('Pekerjaan')}
                      value={profile.person.occupation || t('Belum dicatat')}
                    />
                    <section className="profile-field">
                      <GraduationCap size={19} />
                      <div>
                        <span>{t('Riwayat pendidikan')}</span>
                        {profile.person.education.length ? (
                          profile.person.education.map((e, i) => (
                            <p key={i}>
                              <strong>{e.institution || t('Institusi belum dicatat')}</strong>
                              <small>
                                {[e.qualification, e.years].filter(Boolean).join(' · ')}
                              </small>
                            </p>
                          ))
                        ) : (
                          <p>{t('Belum dicatat')}</p>
                        )}
                      </div>
                    </section>
                    <Tags
                      label={t('Keahlian')}
                      values={profile.person.expertise}
                      icon={Lightbulb}
                    />
                    <Tags label={t('Minat')} values={profile.person.interests} icon={Heart} />
                    {profile.person.biography && (
                      <section className="biography">
                        <h3>{t('Cerita singkat')}</h3>
                        <p>{profile.person.biography}</p>
                      </section>
                    )}
                    <section className="relatives">
                      <h3>{t('Keluarga dekat')}</h3>
                      {!profile.links.length && !profile.partners.length && (
                        <p>{t('Hubungan belum dicatat.')}</p>
                      )}
                      {profile.links.map((e) => (
                        <button key={e.id} onClick={() => setSelected(e.person.id)}>
                          <Avatar person={e.person} size="small" />
                          <span>
                            <strong>{e.person.name}</strong>
                            <small>
                              {e.parent === selected ? t('Anak') : t('Orang tua')}
                              {e.type === 'adoptive'
                                ? t(' · Adopsi')
                                : e.type === 'guardian'
                                  ? t(' · Perwalian')
                                  : e.type === 'unspecified'
                                    ? t(' · Jenis belum dicatat')
                                    : ''}
                            </small>
                          </span>
                          <ArrowRight size={16} />
                        </button>
                      ))}
                      {profile.partners.map((e) => (
                        <button key={e.id} onClick={() => setSelected(e.person.id)}>
                          <Avatar person={e.person} size="small" />
                          <span>
                            <strong>{e.person.name}</strong>
                            <small>{e.former ? t('Mantan pasangan') : t('Pasangan')}</small>
                          </span>
                          <ArrowRight size={16} />
                        </button>
                      ))}
                    </section>
                  </div>
                  {role === 'family' && profile.person.id === ownPersonId && meta?.writable && (
                    <>
                      <button
                        className="button secondary full"
                        onClick={() => setEdit(profile.person)}
                      >
                        {t('Ajukan perubahan profil')}
                      </button>
                      <ProfileRequests admin={false} revision={meta?.revision} />
                    </>
                  )}
                  {role === 'admin' && meta?.writable && (
                    <div className="admin-profile-actions">
                      <button className="button secondary" onClick={() => setEdit(profile.person)}>
                        <Pencil size={16} />
                        {t('Edit profil')}
                      </button>
                      <button className="button secondary" onClick={() => setLink(profile.person)}>
                        <Link2 size={16} />
                        {t('Edit hubungan')}
                      </button>
                      <button
                        className="text-button danger"
                        onClick={() => archive(profile.person)}
                      >
                        <Archive size={16} />
                        {t('Arsipkan anggota')}
                      </button>
                    </div>
                  )}
                </>
              )
            )}
          </aside>
        </ProfileDialog>
      )}
      {refPicker && (
        <Modal title={t('Pilih orang acuan')} onClose={() => setRefPicker(false)}>
          <p className="modal-description">
            {t('Tingkat generasi semua anggota dihitung terhadap orang ini.')}
          </p>
          <PersonPicker autoFocus onSelect={useReference} />
          <div className="selected-reference">
            <Avatar person={reference} />
            <span>
              <small>{t('Acuan saat ini')}</small>
              <strong>{reference.name}</strong>
            </span>
          </div>
        </Modal>
      )}
      {help && (
        <Modal title={t('Mengenal silsilah keluarga')} onClose={() => setHelp(false)}>
          <div className="help-list">
            <p>
              <Search size={23} />
              <span>
                <strong>{t('Cari seseorang')}</strong>
                {t(
                  'Ketik nama atau nama panggilan pada kotak pencarian. Semua cabang keluarga ikut dicari.',
                )}
              </span>
            </p>
            <p>
              <Network size={23} />
              <span>
                <strong>{t('Jelajahi silsilah')}</strong>
                {t(
                  'Klik kartu untuk membaca profil. Pilih Leluhur atau Keturunan dan atur jangkauan untuk melihat lebih banyak generasi.',
                )}
              </span>
            </p>
            <p>
              <Focus size={23} />
              <span>
                <strong>{t('Ganti orang acuan')}</strong>
                {t(
                  'Pilih “Jadikan acuan” pada profil. Orang tua berada satu generasi di atas, anak satu di bawah, dan saudara segenerasi.',
                )}
              </span>
            </p>
            <p>
              <GitCompareArrows size={23} />
              <span>
                <strong>{t('Temukan hubungan')}</strong>
                {t(
                  'Pilih dua nama pada Cari hubungan untuk melihat hubungan, tingkat generasi, dan jalurnya.',
                )}
              </span>
            </p>
            <p>
              <ShieldCheck size={23} />
              <span>
                <strong>{t('Akses keluarga')}</strong>
                {t(
                  'Anggota memakai login bersama untuk melihat. Pengelola memakai akun pribadi untuk mengubah data. Keluar hanya mengakhiri akses di perangkat ini.',
                )}
              </span>
            </p>
          </div>
          <button className="button primary full" onClick={() => setHelp(false)}>
            {t('Sudah mengerti')}
            <Check size={18} />
          </button>
        </Modal>
      )}
      {edit !== undefined && (
        <Editor
          person={edit}
          requestMode={role === 'family'}
          onClose={() => setEdit(undefined)}
          onSaved={(id) => {
            setEdit(undefined);
            refresh();
            setSelected(id);
            notify(
              role === 'family'
                ? t('Permintaan dikirim untuk ditinjau.')
                : edit
                  ? t('Profil diperbarui.')
                  : t('Anggota baru ditambahkan.'),
            );
          }}
        />
      )}
      {link && (
        <LinkEditor
          person={link}
          onClose={() => setLink(null)}
          onSaved={() => {
            refresh();
            notify(t('Hubungan diperbarui.'));
          }}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          <Check size={20} />
          {toast}
          <button className="small-icon" aria-label={t('Tutup pesan')} onClick={() => setToast('')}>
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
function Detail({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof CalendarDays;
  label: string;
  value: string;
}) {
  return (
    <section className="profile-field">
      <Icon size={19} />
      <div>
        <span>{label}</span>
        <p>{value}</p>
      </div>
    </section>
  );
}
function Tags({
  icon: Icon,
  label,
  values,
}: {
  icon: typeof Heart;
  label: string;
  values: string[];
}) {
  const { t, locale } = usePreferences();

  return (
    <section className="profile-field">
      <Icon size={19} />
      <div>
        <span>{label}</span>
        {values.length ? (
          <div className="tags">
            {values.map((v, i) => (
              <span key={i}>{v}</span>
            ))}
          </div>
        ) : (
          <p>{t('Belum dicatat')}</p>
        )}
      </div>
    </section>
  );
}
function Directory({
  revision,
  onSelect,
  onTree,
}: {
  revision: number;
  onSelect: (p: Summary) => void;
  onTree: (p: Summary) => void;
}) {
  const { t, locale } = usePreferences();

  const [query, setQuery] = useState(''),
    [offset, setOffset] = useState(0),
    [people, setPeople] = useState<Summary[]>([]),
    [total, setTotal] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    let stale = false;
    setBusy(true);
    setError('');
    const timer = setTimeout(
      () =>
        api<{ people: Summary[]; total: number }>(
          `/api/family?kind=search&q=${encodeURIComponent(query)}&offset=${offset}`,
        )
          .then((r) => {
            if (!stale) {
              setPeople(r.people);
              setTotal(r.total);
              setBusy(false);
            }
          })
          .catch((e) => {
            if (!stale) {
              setError(e.message);
              setBusy(false);
            }
          }),
      180,
    );
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query, offset, revision]);
  return (
    <section className="directory-section">
      <div className="directory-toolbar">
        <div className="search-field">
          <Search size={20} />
          <input
            aria-label={t('Cari dalam daftar anggota')}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOffset(0);
            }}
            placeholder={t('Cari nama atau nama panggilan…')}
          />
          {query && (
            <button
              className="small-icon"
              aria-label={t('Hapus pencarian daftar')}
              onClick={() => {
                setQuery('');
                setOffset(0);
              }}
            >
              <X size={18} />
            </button>
          )}
        </div>
        <span aria-live="polite">
          {t(`${total} ${query ? 'anggota ditemukan' : 'anggota keluarga'}`)}
        </span>
      </div>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : busy ? (
        <Loading text={t('Mencari anggota keluarga…')} />
      ) : (
        <>
          <div className="directory-grid">
            {people.map((p) => (
              <article key={p.id} className="directory-card">
                <button className="directory-person" onClick={() => onSelect(p)}>
                  <Avatar person={p} />
                  <span>
                    <strong>{p.name}</strong>
                    <small>
                      {p.nickname || t('Anggota keluarga')}
                      {p.deceased ? t(' · Alm.') : ''}
                    </small>
                  </span>
                  <ArrowUpRight size={18} />
                </button>
                <div className="directory-meta">
                  <span>
                    <CalendarDays size={15} />
                    {p.dob ? t(dateLabel(p.dob, locale)) : t('Tanggal belum dicatat')}
                  </span>
                  <span>
                    <MapPin size={15} />
                    {p.residence || t('Domisili belum dicatat')}
                  </span>
                </div>
                <button className="text-button" onClick={() => onTree(p)}>
                  <Network size={16} />
                  {t('Lihat di silsilah')}
                  <ArrowRight size={15} />
                </button>
              </article>
            ))}
          </div>
          {!people.length && (
            <div className="empty-state">
              <Users size={35} />
              <h3>{t('Nama belum ditemukan')}</h3>
              <p>{t('Coba nama panggilan atau ejaan lain.')}</p>
            </div>
          )}
          <div className="pagination">
            <span>
              {total
                ? t(`${offset + 1}–${Math.min(offset + 20, total)} dari ${total}`)
                : t('Tidak ada hasil')}
            </span>
            <button
              className="button secondary"
              disabled={!offset}
              onClick={() => setOffset(Math.max(0, offset - 20))}
            >
              {t('Sebelumnya')}
            </button>
            <button
              className="button secondary"
              disabled={offset + 20 >= total}
              onClick={() => setOffset(offset + 20)}
            >
              {t('Berikutnya')}
              <ArrowRight size={16} />
            </button>
          </div>
        </>
      )}
    </section>
  );
}
function Relations({
  reference,
  onProfile,
  onPath,
}: {
  reference: Summary;
  onProfile: (id: string) => void;
  onPath: (r: RelationResult) => void;
}) {
  const { t, locale } = usePreferences();

  const [a, setA] = useState<Summary | null>(reference),
    [b, setB] = useState<Summary | null>(null),
    [result, setResult] = useState<RelationResult | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const resultElement = useRef<HTMLElement>(null);
  useEffect(() => {
    if (result)
      resultElement.current?.scrollIntoView({
        block: 'nearest',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
  }, [result]);
  async function calculate() {
    if (!a || !b) return;
    setBusy(true);
    setError('');
    setResult(null);
    try {
      setResult(await api<RelationResult>(`/api/family?kind=relation&a=${a.id}&b=${b.id}`));
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  const choose = (which: 'a' | 'b', p: Summary) => {
    (which === 'a' ? setA : setB)(p);
    setResult(null);
  };
  return (
    <section className="relations-section">
      <div className="relation-picker-grid">
        <div>
          <span className="eyebrow">{t('ORANG ACUAN')}</span>
          {a && (
            <div className="chosen-person">
              <Avatar person={a} />
              <span>
                <strong>{a.name}</strong>
                <small>{a.nickname}</small>
              </span>
            </div>
          )}
          <PersonPicker onSelect={(p) => choose('a', p)} placeholder={t('Cari orang acuan…')} />
        </div>
        <button
          className="swap-button"
          aria-label={t('Tukar kedua anggota')}
          onClick={() => {
            setA(b);
            setB(a);
            setResult(null);
          }}
        >
          <ArrowLeftRight size={21} />
        </button>
        <div>
          <span className="eyebrow">{t('ANGGOTA YANG DIBANDINGKAN')}</span>
          {b ? (
            <div className="chosen-person">
              <Avatar person={b} />
              <span>
                <strong>{b.name}</strong>
                <small>{b.nickname || t('Anggota keluarga')}</small>
              </span>
            </div>
          ) : (
            <div className="chosen-person placeholder">
              <Users size={28} />
              <span>{t('Pilih anggota keluarga')}</span>
            </div>
          )}
          <PersonPicker
            onSelect={(p) => choose('b', p)}
            placeholder={t('Cari anggota yang dibandingkan…')}
          />
        </div>
      </div>
      <button
        className="button primary relation-submit"
        disabled={!a || !b || busy}
        onClick={calculate}
      >
        {busy ? t('Menelusuri hubungan…') : t('Temukan hubungan')}
        <ArrowRight size={19} />
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {result && (
        <article ref={resultElement} className="relation-result" aria-live="polite">
          <span className="eyebrow">{t('CERITA YANG MENGHUBUNGKAN')}</span>
          <h2>{t(result.label)}</h2>
          <p>
            <strong>{result.b.name}</strong> {t('terhadap')} <strong>{result.a.name}</strong>
          </p>
          <div className="result-generation">
            <Leaf size={19} />
            {result.a.id === result.b.id ? t('Orang acuan') : t(generationLabel(result))}
          </div>
          <small>
            {t(result.basis)}
            {result.incomplete ? t(' · Data belum lengkap; jalur tambahan mungkin ada.') : ''}
          </small>
          {result.path.length > 0 && (
            <>
              <h3>{t('Jalur hubungan')}</h3>
              <div className="relation-path">
                {result.people.map((p, i) => (
                  <div className="path-item" key={`${p.id}-${i}`}>
                    <button onClick={() => onProfile(p.id)}>
                      <Avatar person={p} size="small" />
                      <span>{p.name}</span>
                    </button>
                    {i < result.people.length - 1 && (
                      <span className="path-step">
                        <ArrowRight size={15} />
                        {t(result.steps[i])}
                      </span>
                    )}
                  </div>
                ))}
              </div>
              <button className="button secondary" onClick={() => onPath(result)}>
                <Network size={18} />
                {t('Lihat jalur di silsilah')}
                <ArrowUpRight size={17} />
              </button>
            </>
          )}
          {!result.path.length && (
            <p className="muted">
              {t('Hubungan mungkin belum dicatat. Pengelola dapat melengkapinya.')}
            </p>
          )}
        </article>
      )}
      {!result && (
        <div className="relation-explainer">
          <Info size={20} />
          <p>
            <strong>{t('Generasi dihitung dari hubungan, bukan usia.')}</strong>{' '}
          </p>
        </div>
      )}
    </section>
  );
}
function Editor({
  requestMode = false,
  person,
  onClose,
  onSaved,
}: {
  requestMode?: boolean;
  person: Person | null;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const { t, locale } = usePreferences();

  const [values, setValues] = useState({
      name: person?.name || '',
      nickname: person?.nickname || '',
      gender: person?.gender || 'unknown',
      dob: person?.dob || '',
      residence: person?.residence || '',
      occupation: person?.occupation || '',
      biography: person?.biography || '',
      deceased: person?.deceased || false,
      education: person?.education || [],
      photo: person?.photo || '',
    }),
    [expertise, setExpertise] = useState(person?.expertise.join(', ') || ''),
    [interests, setInterests] = useState(person?.interests.join(', ') || ''),
    [busy, setBusy] = useState(false),
    [photoBusy, setPhotoBusy] = useState(false),
    [cropImage, setCropImage] = useState<HTMLCanvasElement | null>(null),
    [error, setError] = useState('');
  const set = (key: string, value: unknown) => setValues((v) => ({ ...v, [key]: value }));
  async function photo(file?: File) {
    if (!file) return;
    if (
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      file.size > 10 * 1024 * 1024
    ) {
      setError(t('Gunakan foto JPG, PNG, atau WebP hingga 10 MB.'));
      return;
    }
    setPhotoBusy(true);
    setError('');
    try {
      const image = await createImageBitmap(file);
      if (image.width * image.height > 20000000) {
        image.close();
        throw new Error('Image exceeds the pixel limit');
      }
      const scale = Math.min(1, 2048 / Math.max(image.width, image.height)),
        canvas = document.createElement('canvas');
      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
      setCropImage(canvas);
      image.close();
    } catch {
      setError(t('Foto tidak dapat dibaca. Coba gambar lain.'));
    }
    setPhotoBusy(false);
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const tags = (s: string) => [
        ...new Set(
          s
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
        ),
      ];
      const r = await api<{ id: string }>(requestMode ? '/api/profile-requests' : '/api/people', {
        method: 'POST',
        body: JSON.stringify({
          action: requestMode ? 'submit' : 'save',
          id: person?.id,
          person: {
            ...values,
            expertise: tags(expertise),
            interests: tags(interests),
            version: person?.version || 0,
          },
        }),
      });
      onSaved(r.id);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const education = (index: number, key: keyof Education, value: string) =>
    set(
      'education',
      values.education.map((e, i) => (i === index ? { ...e, [key]: value } : e)),
    );
  return (
    <Modal
      title={
        requestMode
          ? t('Ajukan perubahan profil')
          : person
            ? t('Edit profil anggota')
            : t('Tambah anggota keluarga')
      }
      onClose={onClose}
      wide
    >
      <form className="editor-form" onSubmit={save}>
        <p className="modal-description">
          {t('Hanya nama wajib diisi. Informasi ini dapat dibaca semua pengguna akses keluarga.')}
        </p>
        <div className="form-grid">
          <Field label={t('Nama lengkap *')}>
            <input
              required
              maxLength={120}
              value={values.name}
              onChange={(e) => set('name', e.target.value)}
              autoFocus
            />
          </Field>
          <Field label={t('Nama panggilan')}>
            <input
              maxLength={80}
              value={values.nickname}
              onChange={(e) => set('nickname', e.target.value)}
            />
          </Field>
          <DateField value={values.dob} onChange={(value) => set('dob', value)} />
          <Field label={t('Jenis kelamin (untuk istilah hubungan)')}>
            <select value={values.gender} onChange={(e) => set('gender', e.target.value)}>
              <option value="unknown">{t('Belum dicatat')}</option>
              <option value="male">{t('Laki-laki')}</option>
              <option value="female">{t('Perempuan')}</option>
            </select>
          </Field>
          <Field label={values.deceased ? t('Domisili terakhir') : t('Domisili saat ini')}>
            <input
              placeholder={t('Kota, provinsi, negara')}
              maxLength={300}
              value={values.residence}
              onChange={(e) => set('residence', e.target.value)}
            />
          </Field>
          <Field label={t('Pekerjaan')}>
            <input
              maxLength={300}
              value={values.occupation}
              onChange={(e) => set('occupation', e.target.value)}
            />
          </Field>
        </div>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={values.deceased}
            onChange={(e) => set('deceased', e.target.checked)}
          />{' '}
          {t('Sudah meninggal dunia')}
        </label>
        <div className="editor-section">
          <h3>
            <GraduationCap size={20} />
            {t('Riwayat pendidikan')}
          </h3>
          {values.education.map((e, i) => (
            <div className="education-row" key={i}>
              <Field label={t(`Institusi ${i + 1}`)}>
                <input
                  value={e.institution}
                  maxLength={300}
                  onChange={(event) => education(i, 'institution', event.target.value)}
                />
              </Field>
              <Field label={t('Jenjang / jurusan')}>
                <input
                  value={e.qualification}
                  maxLength={300}
                  onChange={(event) => education(i, 'qualification', event.target.value)}
                />
              </Field>
              <Field label={t('Tahun')}>
                <input
                  value={e.years}
                  maxLength={60}
                  onChange={(event) => education(i, 'years', event.target.value)}
                />
              </Field>
              <button
                type="button"
                className="icon-button danger"
                aria-label={t(`Hapus pendidikan ${i + 1}`)}
                onClick={() =>
                  set(
                    'education',
                    values.education.filter((_, j) => j !== i),
                  )
                }
              >
                <Trash2 size={18} />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="button secondary"
            disabled={values.education.length >= 15}
            onClick={() =>
              set('education', [
                ...values.education,
                { institution: '', qualification: '', years: '' },
              ])
            }
          >
            <Plus size={16} />
            {t('Tambah pendidikan')}
          </button>
        </div>
        <div className="form-grid">
          <Field label={t('Keahlian (pisahkan dengan koma)')}>
            <input
              value={expertise}
              onChange={(e) => setExpertise(e.target.value)}
              placeholder={t('Mengajar, arsitektur, memasak')}
            />
          </Field>
          <Field label={t('Minat (pisahkan dengan koma)')}>
            <input
              value={interests}
              onChange={(e) => setInterests(e.target.value)}
              placeholder={t('Musik, membaca, berkebun')}
            />
          </Field>
        </div>
        <Field label={t('Cerita singkat')}>
          <textarea
            rows={3}
            maxLength={3000}
            value={values.biography}
            onChange={(e) => set('biography', e.target.value)}
          />
        </Field>
        {cropImage && (
          <ImageCropper
            image={cropImage}
            onCancel={() => setCropImage(null)}
            onApply={(photo) => {
              set('photo', photo);
              setCropImage(null);
            }}
          />
        )}
        <div className="photo-editor">
          <div>
            {values.photo ? (
              <img alt={t('Pratinjau foto anggota')} src={values.photo} />
            ) : (
              <ImagePlus size={31} />
            )}
          </div>
          <label className="button secondary">
            {photoBusy ? t('Menyiapkan foto…') : t('Pilih foto')}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={photoBusy}
              onChange={(e) => {
                photo(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
          {values.photo && (
            <button type="button" className="text-button danger" onClick={() => set('photo', '')}>
              {t('Hapus foto')}
            </button>
          )}
          <small>{t('Pilih foto, lalu sesuaikan potongannya.')}</small>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <button type="button" className="button secondary" onClick={onClose}>
            {t('Batal')}
          </button>
          <button
            type="submit"
            className="button primary"
            disabled={busy || photoBusy || !!cropImage}
          >
            {busy ? t('Menyimpan…') : requestMode ? t('Kirim permintaan') : t('Simpan profil')}
            <Check size={18} />
          </button>
        </div>
      </form>
    </Modal>
  );
}
function LinkEditor({
  person,
  onClose,
  onSaved,
}: {
  person: Person;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t, locale } = usePreferences();

  const [other, setOther] = useState<Summary | null>(null),
    [type, setType] = useState('biological'),
    [direction, setDirection] = useState('parent'),
    [profile, setProfile] = useState<Profile | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const load = () =>
    api<Profile>(`/api/family?kind=profile&id=${person.id}`)
      .then(setProfile)
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, [person.id]);
  async function save() {
    if (!other) return;
    setBusy(true);
    setError('');
    try {
      await api('/api/people', {
        method: 'POST',
        body: JSON.stringify({
          action: 'link',
          from: direction === 'child' ? person.id : other.id,
          to: direction === 'child' ? other.id : person.id,
          type,
        }),
      });
      setOther(null);
      onSaved();
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  async function remove(id: string) {
    if (!confirm(t('Hapus hubungan ini? Kedua orang tetap tersimpan.'))) return;
    setBusy(true);
    try {
      await api('/api/people', {
        method: 'POST',
        body: JSON.stringify({ action: 'unlink', linkId: id }),
      });
      onSaved();
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  const partner = type === 'partner' || type === 'former';
  return (
    <Modal title={t(`Hubungan ${person.nickname || person.name}`)} onClose={onClose}>
      <div className="link-form">
        <p className="modal-description">
          {t(
            'Pilih orang yang sudah tercatat. Untuk anggota baru, tambahkan profilnya terlebih dahulu.',
          )}
        </p>
        <Field label={t('Jenis hubungan')}>
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="biological">{t('Orang tua / anak biologis')}</option>
            <option value="adoptive">{t('Orang tua / anak adopsi')}</option>
            <option value="unspecified">{t('Orang tua / anak (jenis belum dicatat)')}</option>
            <option value="guardian">{t('Wali / anak asuh')}</option>
            <option value="partner">{t('Pasangan')}</option>
            <option value="former">{t('Mantan pasangan')}</option>
          </select>
        </Field>
        {!partner && (
          <Field label={t('Anggota yang dicari adalah')}>
            <select value={direction} onChange={(e) => setDirection(e.target.value)}>
              <option value="parent">
                {t('Orang tua / wali dari')}
                {person.name}
              </option>
              <option value="child">
                {t('Anak / anak asuh dari')}
                {person.name}
              </option>
            </select>
          </Field>
        )}
        <PersonPicker onSelect={setOther} />
        {other && (
          <div className="link-preview">
            <strong>{other.name}</strong>
            <span>
              {partner
                ? t(`adalah ${type === 'former' ? 'mantan pasangan' : 'pasangan'} ${person.name}`)
                : direction === 'child'
                  ? t(`adalah anak dari ${person.name}`)
                  : t(`adalah orang tua / wali dari ${person.name}`)}
            </span>
          </div>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="button primary full" disabled={!other || busy} onClick={save}>
          {busy ? t('Menyimpan…') : t('Simpan hubungan')}
          <Link2 size={18} />
        </button>
        <h3>{t('Hubungan tercatat')}</h3>
        {profile &&
          [
            ...profile.links.map((e) => ({
              id: e.id,
              name: e.person.name,
              label: e.parent === person.id ? t('Anak') : t('Orang tua / wali'),
            })),
            ...profile.partners.map((e) => ({
              id: e.id,
              name: e.person.name,
              label: e.former ? t('Mantan pasangan') : t('Pasangan'),
            })),
          ].map((e) => (
            <div className="existing-link" key={e.id}>
              <span>
                <strong>{e.name}</strong>
                <small>{e.label}</small>
              </span>
              <button
                className="icon-button danger"
                aria-label={t(`Hapus hubungan ${e.name}`)}
                disabled={busy}
                onClick={() => remove(e.id)}
              >
                <Trash2 size={18} />
              </button>
            </div>
          ))}
      </div>
    </Modal>
  );
}
function Management({
  meta,
  onRefresh,
  notify,
}: {
  meta: Meta | null;
  onRefresh: () => void;
  notify: (s: string) => void;
}) {
  const { t, locale } = usePreferences();

  const [password, setPassword] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [archived, setArchived] = useState<Summary[]>([]);
  useEffect(() => {
    api<{ people: Summary[] }>('/api/family?kind=archived')
      .then((r) => setArchived(r.people))
      .catch((e) => setError(e.message));
  }, [meta?.revision]);
  async function access(action: string) {
    if (
      !confirm(
        action === 'rotate'
          ? t(
              'Ganti kata sandi dan keluarkan semua perangkat keluarga? Bagikan kata sandi baru kepada keluarga setelah berhasil.',
            )
          : t(
              'Keluarkan semua perangkat keluarga? Mereka dapat masuk kembali memakai kata sandi yang sama.',
            ),
      )
    )
      return;
    setBusy(true);
    setError('');
    try {
      await api('/api/access', { method: 'POST', body: JSON.stringify({ action, password }) });
      setPassword('');
      onRefresh();
      notify(
        action === 'rotate'
          ? t('Kata sandi diganti. Semua sesi keluarga diakhiri.')
          : t('Semua sesi keluarga diakhiri.'),
      );
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  async function restore(id: string) {
    setBusy(true);
    try {
      await api('/api/people', { method: 'POST', body: JSON.stringify({ action: 'restore', id }) });
      onRefresh();
      notify(t('Anggota dipulihkan.'));
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  return (
    <section className="management-section">
      {meta?.writable === false && (
        <p className="error">
          {t(
            'Demo ini hanya dapat dibaca. Hubungkan Supabase sesuai README untuk mengaktifkan penyimpanan.',
          )}
        </p>
      )}
      <AccountManager writable={!!meta?.writable} notify={notify} />
      <ImportPanel writable={!!meta?.writable} onRefresh={onRefresh} notify={notify} />
      <div className="management-grid">
        <article className="management-card">
          <span className="card-icon">
            <ShieldCheck size={25} />
          </span>
          <h2>{t('Akses keluarga')}</h2>
          <p>{t('Login bersama untuk melihat. Akun pengelola tetap terpisah.')}</p>
          <Field label={t('Kata sandi keluarga baru')}>
            <input
              type="password"
              autoComplete="new-password"
              minLength={10}
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t('Minimal 10 karakter')}
            />
          </Field>
          <button
            className="button primary full"
            disabled={busy || password.length < 10 || !meta?.writable}
            onClick={() => access('rotate')}
          >
            {t('Ganti kata sandi keluarga')}
          </button>
          <button
            className="text-button danger"
            disabled={busy || !meta?.writable}
            onClick={() => access('revoke')}
          >
            {t('Keluar dari semua perangkat keluarga')}
          </button>
          <small>
            {t(
              'Untuk mengakhiri akses seseorang, ganti kata sandi lalu bagikan kembali kepada anggota lainnya.',
            )}
          </small>
        </article>
        <article className="management-card">
          <span className="card-icon">
            <Download size={25} />
          </span>
          <h2>{t('Salinan data keluarga')}</h2>
          <p>
            {t(
              'Simpan salinan anggota, foto, hubungan, dan riwayat sebelum melakukan perubahan besar.',
            )}
          </p>
          <div className="backup-stat">
            <strong>{meta?.count || 0}</strong>
            <span>{t('anggota aktif')}</span>
          </div>
          <a className="button secondary full" href="/api/family?kind=export">
            <Download size={18} />
            {t('Unduh salinan JSON')}
          </a>
          <small>
            {t('Simpan file ini secara pribadi. Gunakan impor JSON untuk memulihkannya.')}
          </small>
        </article>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <article className="management-card">
        <h2>
          <Archive size={21} />
          {t('Anggota yang diarsipkan')}
        </h2>
        {!archived.length ? (
          <p>{t('Belum ada anggota yang diarsipkan.')}</p>
        ) : (
          archived.map((p) => (
            <div className="existing-link" key={p.id}>
              <span>
                <strong>{p.name}</strong>
                <small>{p.nickname}</small>
              </span>
              <button
                className="button secondary"
                disabled={busy || !meta?.writable}
                onClick={() => restore(p.id)}
              >
                <RefreshCw size={16} />
                {t('Pulihkan')}
              </button>
            </div>
          ))
        )}
      </article>
      <article className="management-card">
        <h2>
          <BookOpen size={21} />
          {t('Riwayat perubahan')}
        </h2>
        {!meta?.audit.length ? (
          <p>{t('Belum ada perubahan. Cerita keluarga siap dilengkapi.')}</p>
        ) : (
          <div className="audit-list">
            {meta.audit.map((a) => (
              <div key={a.id}>
                <span className="audit-dot" />
                <span>
                  <strong>{t(a.action)}</strong>
                  <small>
                    {a.actor} · {formatTimestamp(a.at)} ·{' '}
                    {new Date(a.at).toLocaleTimeString(locale === 'en' ? 'en-GB' : 'id-ID', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </small>
                </span>
              </div>
            ))}
          </div>
        )}
      </article>
    </section>
  );
}
