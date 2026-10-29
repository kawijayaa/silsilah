'use client';
import { Avatar as PhotoAvatar, AvatarImage, AvatarFallback } from './ui/avatar';
import { Badge } from '@/components/ui/badge';
import RelativeFinder from './RelativeFinder';
import RelationMemberPicker from './RelationMemberPicker';
import BranchManager from './BranchManager';
import PhotoStorageManager from './PhotoStorageManager';
import { photoSource } from '@/lib/photo-reference';
import { formatFamilyName, namedRelationshipLabel } from '@/lib/i18n';
import type { FamilyMeta as Meta } from '@/lib/family-meta';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { NativeSelect } from '@/components/ui/native-select';
import { Label } from '@/components/ui/label';
import { confirmAction } from './Confirmation';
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
  ArrowLeft,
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
  PanelLeftOpen,
  PanelLeftClose,
  ImagePlus,
  KeyRound,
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
} from '@/lib/types';
import { summary } from '@/lib/types';
import { explainPath, stepTerm } from '@/lib/relation-explain';
import ImportPanel from './ImportPanel';
import AccountManager from './AccountManager';
import { withFreshIdentity } from './Reauth';
import DateField from './DateField';
import { beginActivity } from './activity';
import { confirmDiscard, useProgress } from './progress';
import { educationLevels, educationYears, sortEducation } from '@/lib/profile-fields';
import ImageCropper from './ImageCropper';
import { canRequestProfileChange } from '@/lib/member-access';
import { memberAge, formatDisplayDate, formatTimestamp } from '@/lib/dates';
import ProfileRequests from './ProfileRequests';
import {
  api,
  downloadJson,
  Avatar,
  Field,
  Loading,
  GraphLoading,
  Modal,
  PersonPicker,
  ProfileDialog,
} from './shared';
const FamilyGraph = dynamic(() => import('./FamilyGraph'), {
  ssr: false,
  loading: () => (
    <div className="graph-area">
      <GraphLoading text="Menyiapkan silsilah…" />
    </div>
  ),
});
type Page = 'tree' | 'relations' | 'manage' | 'requests';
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
function ageLabel(person: Person) {
  const age = memberAge(person.dob, person.deceased, person.dod);
  return age ? `${age.min === age.max ? age.min : `${age.min}–${age.max}`} tahun` : 'Belum dicatat';
}
function dateLabel(date: string, locale: string) {
  return formatDisplayDate(date, locale) || 'Belum dicatat';
}
export default function FamilyApp({
  ownPersonId,
  memberIds,
  role,
  username,
  demo,
  defaultPerson,
  initialTarget,
  initialReference,
  initialView,
  initialMeta,
  initialPage = 'tree',
  requestId,
}: {
  initialMeta?: Meta;
  initialPage?: Page;
  requestId?: string;
  ownPersonId?: string;
  memberIds?: string[] | null;
  role: Role;
  username: string;
  demo: boolean;
  defaultPerson?: Summary;
  initialTarget?: Summary;
  initialReference?: Summary;
  initialView?: { mode?: string; depth?: number; branch?: string };
}) {
  const { t, locale } = usePreferences();

  const [pendingRequests, setPendingRequests] = useState(initialMeta?.pendingRequests || 0);
  useEffect(() => {
    // Rotates a personal device's session token; a no-op for password sessions.
    void fetch('/api/auth/renew', { method: 'POST' }).catch(() => {});
  }, []);
  useEffect(() => {
    if (role !== 'admin') return;
    let stale = false;
    const load = () =>
      api<{ pending: number }>('/api/profile-requests?summary=1')
        .then((r) => {
          if (!stale) setPendingRequests(r.pending);
        })
        .catch(() => {});
    if (!initialMeta) load();
    const timer = setInterval(load, 30000);
    window.addEventListener('focus', load);
    return () => {
      stale = true;
      clearInterval(timer);
      window.removeEventListener('focus', load);
    };
  }, [role]);
  const [page, setPage] = useState<Page>(initialPage),
    [meta, setMeta] = useState<Meta | null>(initialMeta || null),
    [graph, setGraph] = useState<GraphResult | null>(null),
    [graphBusy, setGraphBusy] = useState(false),
    [error, setError] = useState(''),
    [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const [reference, setReference] = useState<Summary>(
      initialReference || defaultPerson || initialMeta?.startingPerson || initialPerson,
    ),
    [focus, setFocus] = useState<Summary>(
      initialTarget || defaultPerson || initialMeta?.startingPerson || initialPerson,
    ),
    [selected, setSelected] = useState<string | null>(null),
    [profile, setProfile] = useState<Profile | null>(null),
    [profileBusy, setProfileBusy] = useState(false),
    [profileError, setProfileError] = useState('');
  const [linkTarget, setLinkTarget] = useState<Summary | undefined>();
  const [branchId, setBranchId] = useState(initialView?.branch || '');
  const [mode, setMode] = useState(
      initialView?.mode && initialView.mode !== 'all'
        ? initialView.mode
        : initialView?.depth
          ? 'nearby'
          : 'all',
    ),
    [depth, setDepth] = useState(
      initialView?.mode && initialView.mode !== 'all' ? initialView.depth || 2 : 0,
    ),
    [centerRequest, setCenterRequest] = useState(0),
    [path, setPath] = useState<string[]>([]),
    [revision, setRevision] = useState(0),
    [refPicker, setRefPicker] = useState(false),
    [help, setHelp] = useState(false),
    [edit, setEdit] = useState<Person | null | undefined>(undefined),
    [quickAdd, setQuickAdd] = useState<QuickAdd | undefined>(),
    [link, setLink] = useState<Person | null>(null),
    [menu, setMenu] = useState(false),
    [settings, setSettings] = useState(false),
    [sidebarHidden, setSidebarHidden] = useState(false);
  const [mobileNavigation, setMobileNavigation] = useState(false);
  // Phones start with the tree menu collapsed so the tree gets the screen; the
  // choice is remembered per device (storage can be unavailable).
  const [mobileToolbarHidden, setMobileToolbarHidden] = useState(true);
  useEffect(() => {
    try {
      if (localStorage.getItem('silsilah_mobile_toolbar') === 'shown')
        setMobileToolbarHidden(false);
    } catch {}
  }, []);
  const toggleMobileToolbar = () =>
    setMobileToolbarHidden((hidden) => {
      try {
        localStorage.setItem('silsilah_mobile_toolbar', hidden ? 'shown' : 'hidden');
      } catch {}
      return !hidden;
    });
  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)');
    const update = () => setMobileNavigation(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const navigationHidden = mobileNavigation ? !menu : sidebarHidden;
  const [relationTool, setRelationTool] = useState<'pair' | 'group'>('pair');
  const [showAllConnections, setShowAllConnections] = useState(true);
  const notify = useCallback((text: string, undo?: () => void) => {
    setToast({ text, undo });
  }, []);
  useEffect(() => {
    if (toast) {
      // Leave an undoable action on screen a little longer.
      const t = setTimeout(() => setToast(null), toast.undo ? 8000 : 5000);
      return () => clearTimeout(t);
    }
  }, [toast]);
  // Keep the visible tree view in the URL: Back undoes navigation and the link
  // can be shared. The first render keeps the URL it was opened with.
  const lastUrl = useRef<string | null>(null);
  useEffect(() => {
    if (initialPage === 'manage' || initialPage === 'requests') return;
    const params = new URLSearchParams();
    if (page === 'relations') params.set('tool', 'relations');
    params.set('target', focus.id);
    params.set('ref', reference.id);
    if (mode !== 'all') params.set('mode', mode);
    if (mode !== 'all' && depth) params.set('depth', String(depth));
    if (branchId) params.set('branch', branchId);
    const url = `/?${params}`;
    // Effects can run twice for the same state (React StrictMode); only a real
    // change of view becomes a history entry.
    const first = lastUrl.current === null;
    if (url === lastUrl.current) return;
    lastUrl.current = url;
    if (first || url === window.location.pathname + window.location.search) return;
    window.history.pushState(null, '', url);
  }, [page, focus.id, reference.id, mode, depth, branchId]);
  useEffect(() => {
    if (initialPage === 'manage' || initialPage === 'requests') return;
    const restore = async () => {
      const params = new URLSearchParams(window.location.search);
      const refId = params.get('ref'),
        targetId = params.get('target');
      try {
        const data =
          refId || targetId
            ? await api<Meta>(
                `/api/family?kind=meta&ref=${encodeURIComponent(refId || '')}&focus=${encodeURIComponent(targetId || '')}`,
              )
            : null;
        const nextMode = params.get('mode') || 'all';
        const validMode = ['all', 'nearby', 'ancestors', 'descendants'].includes(nextMode)
          ? nextMode
          : 'all';
        const nextDepth = Math.max(0, Math.min(6, Number(params.get('depth')) || 0));
        // Apply together so the URL effect sees the restored state, not a new step.
        if (data?.referencePerson) setReference(data.referencePerson);
        if (data?.focusPerson) setFocus(data.focusPerson);
        else if (data?.referencePerson) setFocus(data.referencePerson);
        setMode(validMode);
        setDepth(validMode === 'all' ? 0 : nextDepth || 2);
        setBranchId(params.get('branch') || '');
        setPage(params.get('tool') === 'relations' ? 'relations' : 'tree');
        setSelected(null);
        setPath([]);
        setCenterRequest((n) => n + 1);
      } catch (e) {
        setError((e as Error).message);
      }
    };
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);
  useEffect(() => {
    if (revision === 0 && initialMeta) return;
    let stale = false;
    const controller = new AbortController();
    const referenceId = reference.id,
      focusId = focus.id;
    api<Meta>(
      `/api/family?kind=meta&ref=${encodeURIComponent(reference.id)}&focus=${encodeURIComponent(focus.id)}`,
      {
        signal: controller.signal,
      },
    )
      .then((data) => {
        if (stale) return;
        setMeta(data);
        setPendingRequests(data.pendingRequests);
        setBranchId((current) =>
          current && !data.branches.some((branch) => branch.id === current) ? '' : current,
        );
        if (data.referencePerson || data.startingPerson)
          setReference((current) =>
            current.id === referenceId ? data.referencePerson || data.startingPerson! : current,
          );
        if (data.focusPerson || data.startingPerson)
          setFocus((current) =>
            current.id === focusId ? data.focusPerson || data.startingPerson! : current,
          );
      })
      .catch((e) => {
        if (!stale) setError(e.message);
      });
    return () => {
      stale = true;
      controller.abort();
    };
  }, [revision]);
  useEffect(() => {
    let stale = false;
    if (initialPage === 'manage' || initialPage === 'requests' || !meta) return;
    const controller = new AbortController();
    setGraphBusy(true);
    setError('');
    api<GraphResult>(
      `/api/family?focus=${encodeURIComponent(focus.id)}&ref=${encodeURIComponent(reference.id)}&mode=${mode}&depth=${depth}&branch=${encodeURIComponent(branchId)}${path.map((id) => `&p=${encodeURIComponent(id)}`).join('')}`,
      { signal: controller.signal },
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
      controller.abort();
    };
  }, [
    !!meta,
    mode === 'all' && depth === 0 ? '' : focus.id,
    reference.id,
    mode,
    depth,
    branchId,
    mode === 'all' ? '' : path.join(','),
    revision,
  ]);
  useEffect(() => {
    if (!selected) {
      setProfile(null);
      setProfileError('');
      return;
    }
    let stale = false;
    const controller = new AbortController();
    setProfile(null);
    setProfileBusy(true);
    setProfileError('');
    api<Profile>(
      `/api/family?kind=profile&id=${encodeURIComponent(selected)}&ref=${encodeURIComponent(reference.id)}`,
      {
        signal: controller.signal,
      },
    )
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
      controller.abort();
    };
  }, [selected, reference.id, revision]);
  const refresh = () => {
    setRevision((r) => r + 1);
  };
  // Members learn when an admin has reviewed one of their profile requests.
  type ReviewedRequest = {
    id: string;
    personId: string;
    personName: string;
    status: 'pending' | 'approved' | 'rejected';
    reviewedAt?: string;
    rejectionReason?: string;
  };
  const [reviewed, setReviewed] = useState<ReviewedRequest[]>([]);
  const graphLoaded = !!graph;
  useEffect(() => {
    // Not urgent: wait for the tree so this request never delays it.
    if (role !== 'family' || !graphLoaded) return;
    let stale = false;
    api<{ requests: ReviewedRequest[] }>('/api/profile-requests?compact=1')
      .then((result) => {
        if (stale) return;
        let seen = '';
        try {
          seen = localStorage.getItem('silsilah_reviews_seen') || '';
        } catch {}
        // First visit on this device: only recent outcomes are news.
        const since = seen || new Date(Date.now() - 30 * 86400000).toISOString();
        setReviewed(
          result.requests.filter(
            (request) =>
              request.status !== 'pending' && !!request.reviewedAt && request.reviewedAt > since,
          ),
        );
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [role, revision, graphLoaded]);
  const dismissReviewed = () => {
    const latest = reviewed.reduce((max, r) => (r.reviewedAt! > max ? r.reviewedAt! : max), '');
    try {
      if (latest) localStorage.setItem('silsilah_reviews_seen', latest);
    } catch {}
    setReviewed([]);
  };
  const navigate = async (next: Page) => {
    setSettings(false);
    const destination =
      next === 'manage'
        ? '/kelola'
        : next === 'requests'
          ? '/permintaan'
          : next === 'tree'
            ? '/'
            : '/?tool=relations';
    const fullNavigation =
      next === 'manage' ||
      next === 'requests' ||
      initialPage === 'manage' ||
      initialPage === 'requests';
    if (!(await confirmDiscard(fullNavigation))) return;
    if (fullNavigation) {
      window.location.href = destination;
      return;
    }
    setPage(next);
    setSettings(false);
    setMenu(false);
    setSelected(null);
  };
  const showTree = async (p: Summary) => {
    const fullNavigation = initialPage === 'manage' || initialPage === 'requests';
    if (!(await confirmDiscard(fullNavigation))) return;
    if (fullNavigation) {
      window.location.href = `/?target=${encodeURIComponent(p.id)}`;
      return;
    }

    setFocus(p);
    if (branchId && !p.branchIds?.includes(branchId)) setBranchId('');
    setCenterRequest((n) => n + 1);
    setPage('tree');
    setSelected(null);
    setPath([]);
  };
  const useReference = async (p: Summary) => {
    if (!(await confirmDiscard())) return;
    setReference(p);

    setFocus(p);
    if (branchId && !p.branchIds?.includes(branchId)) setBranchId('');
    setCenterRequest((n) => n + 1);
    setSelected(null);
    setRefPicker(false);
    setPath([]);
    notify(t(`${p.name} menjadi orang acuan.`));
  };
  async function logout() {
    if (!(await confirmDiscard(true))) return;
    try {
      await api('/api/auth', { method: 'DELETE' });
      window.location.href = '/masuk';
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function archive(person: Person) {
    if (
      !(await confirmAction(
        t(
          `Arsipkan ${person.name}? Profil akan disembunyikan, dan hubungan yang melaluinya tidak ditampilkan. Data dapat dipulihkan melalui Kelola.`,
        ),
      ))
    )
      return;
    try {
      await api('/api/people', {
        method: 'POST',
        body: JSON.stringify({ action: 'archive', id: person.id }),
      });
      setSelected(null);
      // Fall back to this family's starting member; the demo default may not exist.
      const fallback =
        meta?.startingPerson && meta.startingPerson.id !== person.id
          ? meta.startingPerson
          : initialPerson;
      if (reference.id === person.id) setReference(fallback);
      if (focus.id === person.id) setFocus(fallback);
      refresh();
      notify(t('Anggota diarsipkan.'), async () => {
        try {
          await api('/api/people', {
            method: 'POST',
            body: JSON.stringify({ action: 'restore', id: person.id }),
          });
          refresh();
          setSelected(person.id);
          notify(t('Anggota dipulihkan.'));
        } catch (e) {
          setError((e as Error).message);
        }
      });
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div className={`app-shell graph-workspace ${sidebarHidden ? 'sidebar-hidden' : ''}`}>
      <aside
        className={`sidebar ${menu ? 'mobile-open' : ''}`}
        inert={navigationHidden}
        aria-hidden={navigationHidden}
      >
        <a
          href="/"
          className="brand"
          onClick={async (e) => {
            e.preventDefault();
            if (await confirmDiscard(true)) window.location.href = '/';
          }}
        >
          <span className="brand-symbol">
            <TreePine size={26} />
          </span>
          <span>
            silsilah<span className="brand-dot">.</span>
          </span>
        </a>
        <Button
          variant="ghost"
          className="icon-button mobile-navigation-close"
          aria-label={t('Tutup navigasi')}
          onClick={() => {
            setMenu(false);
            document.querySelector<HTMLButtonElement>('.mobile-menu')?.focus();
          }}
        >
          <X size={22} />
        </Button>
        <nav aria-label={t('Navigasi utama')}>
          {(
            [
              { id: 'tree', label: t('Silsilah keluarga'), icon: Network },
              { id: 'relations', label: t('Cari hubungan'), icon: GitCompareArrows },
              ...(role === 'admin'
                ? [
                    { id: 'requests', label: t('Permintaan profil'), icon: ClipboardList },
                    { id: 'manage', label: t('Kelola keluarga'), icon: Settings2 },
                  ]
                : []),
            ] as const
          ).map((item) => (
            <Button
              variant="ghost"
              key={item.id}
              aria-label={item.label}
              className={`nav-item justify-start ${!settings && page === item.id ? 'active' : ''}`}
              onClick={() => navigate(item.id as Page)}
            >
              <item.icon size={21} />
              {item.label}
              {item.id === 'requests' && pendingRequests > 0 && (
                <Badge
                  variant="secondary"
                  className="pending-badge"
                  aria-label={t('Permintaan menunggu tinjauan')}
                >
                  {pendingRequests}
                </Badge>
              )}
              {!settings && page === item.id && <span className="nav-dot" />}
            </Button>
          ))}
          <Button
            variant="ghost"
            className={`nav-item justify-start ${settings ? 'active' : ''}`}
            aria-label={t('Pengaturan')}
            aria-pressed={settings}
            onClick={() => {
              setSettings((value) => !value);
              setMenu(false);
            }}
          >
            <Settings2 size={21} />
            {t('Pengaturan')}
            {settings && <span className="nav-dot" />}
          </Button>
        </nav>
        <div className="sidebar-bottom">
          <Button variant="ghost" className="nav-item justify-start" onClick={() => setHelp(true)}>
            <BookOpen size={20} />
            {t('Panduan singkat')}
          </Button>
          <div className="account">
            <span className="account-avatar">
              <ShieldCheck size={21} />
            </span>
            <span>
              <strong>{username}</strong>
              <small>{t(role === 'admin' ? 'Pengelola' : 'Keluarga')}</small>
            </span>
            <Button
              variant="ghost"
              aria-label={t('Keluar dari perangkat ini')}
              className="icon-button"
              onClick={logout}
            >
              <LogOut size={19} />
            </Button>
          </div>
        </div>
      </aside>
      {menu && (
        // A plain element: the shared Button's size/background utilities would
        // shrink this full-screen scrim to one button's height.
        <button
          type="button"
          className="sidebar-overlay"
          aria-hidden="true"
          tabIndex={-1}
          onClick={() => setMenu(false)}
        />
      )}
      <div
        className={`app-main ${page === 'manage' || page === 'requests' ? 'management-page' : ''}`}
      >
        <header className="workspace-header">
          <Button
            variant="ghost"
            className="icon-button sidebar-toggle"
            aria-label={t(sidebarHidden ? 'Tampilkan navigasi' : 'Sembunyikan navigasi')}
            aria-expanded={!sidebarHidden}
            onClick={() => setSidebarHidden((value) => !value)}
          >
            {sidebarHidden ? (
              <>
                <TreePine size={25} aria-hidden="true" />
                <span className="collapsed-brand" aria-hidden="true">
                  silsilah<span className="brand-dot">.</span>
                </span>
                <PanelLeftOpen size={20} aria-hidden="true" />
              </>
            ) : (
              <PanelLeftClose size={23} />
            )}
          </Button>
          <div className="workspace-title">
            <Button
              variant="ghost"
              className="icon-button mobile-menu"
              aria-label={t('Buka navigasi')}
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              <Menu size={23} />
            </Button>
            <div>
              <h1>
                {t(
                  page === 'manage'
                    ? 'Kelola keluarga'
                    : page === 'requests'
                      ? requestId
                        ? 'Detail permintaan'
                        : 'Permintaan profil'
                      : page === 'relations'
                        ? 'Cari hubungan'
                        : 'Silsilah keluarga',
                )}
              </h1>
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
                if (branchId && !p.branchIds?.includes(branchId)) setBranchId('');
              }}
            />
          </div>
          {role === 'admin' && (
            <Button
              variant="default"
              className="button primary add-button"
              aria-label={t('Tambah anggota')}
              disabled={meta?.writable === false}
              onClick={() => setEdit(null)}
            >
              <Plus size={19} />
              <span>{t('Tambah anggota')}</span>
            </Button>
          )}
        </header>
        {!!reviewed.length && (
          <div className="review-notice" role="status">
            <ClipboardList size={19} aria-hidden="true" />
            <div>
              {reviewed.map((request) => (
                <p key={request.id}>
                  {request.status === 'approved'
                    ? t(`Perubahan profil ${request.personName} disetujui.`)
                    : t(`Perubahan profil ${request.personName} ditolak.`)}
                  {request.status === 'rejected' && request.rejectionReason && (
                    <small>
                      {t('Alasan:')} {request.rejectionReason}
                    </small>
                  )}
                </p>
              ))}
            </div>
            <span className="review-notice-actions">
              {reviewed.length === 1 && (
                <Button
                  variant="ghost"
                  className="text-button"
                  onClick={() => {
                    setSelected(reviewed[0].personId);
                    dismissReviewed();
                  }}
                >
                  {t('Lihat profil')}
                </Button>
              )}
              <Button variant="ghost" className="text-button" onClick={dismissReviewed}>
                {t('Tutup')}
              </Button>
            </span>
          </div>
        )}
        {error && (
          <div className="page-error" role="alert">
            {error}
            <Button variant="ghost" className="text-button" onClick={refresh}>
              {t('Coba lagi')}
            </Button>
          </div>
        )}
        <div className="workspace-content">
          <section className="tree-section">
            <div className="mobile-toolbar-control">
              <Button
                variant="ghost"
                className="mobile-toolbar-toggle"
                aria-expanded={!mobileToolbarHidden}
                aria-controls="graph-menu-bar"
                onClick={toggleMobileToolbar}
              >
                <Settings2 size={18} aria-hidden="true" />
                <span className="mobile-toolbar-label">
                  {t(mobileToolbarHidden ? 'Tampilkan menu silsilah' : 'Sembunyikan menu silsilah')}
                  {mobileToolbarHidden && (
                    <small>
                      {[
                        t(
                          mode === 'nearby'
                            ? 'Keluarga dekat'
                            : mode === 'ancestors'
                              ? 'Leluhur'
                              : mode === 'descendants'
                                ? 'Keturunan'
                                : 'Semua anggota',
                        ),
                        mode !== 'all' && depth ? t(`${depth} generasi`) : '',
                        branchId
                          ? formatFamilyName(
                              meta?.branches.find((branch) => branch.id === branchId)?.name || '',
                              locale,
                            )
                          : '',
                        `${t('Acuan')}: ${reference.nickname || reference.name}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  )}
                </span>
                <ChevronDown
                  size={18}
                  aria-hidden="true"
                  className={mobileToolbarHidden ? '' : 'rotate-180'}
                />
              </Button>
            </div>
            <div
              id="graph-menu-bar"
              className="tree-toolbar"
              hidden={mobileNavigation && mobileToolbarHidden}
            >
              <div className="segmented" aria-label={t('Jenis tampilan')}>
                {[
                  ['all', t('Semua anggota')],
                  ['nearby', t('Keluarga dekat')],
                  ['ancestors', t('Leluhur')],
                  ['descendants', t('Keturunan')],
                ].map(([id, label]) => (
                  <Button
                    variant="ghost"
                    key={id}
                    aria-pressed={mode === id}
                    className={mode === id ? 'active' : ''}
                    onClick={() => {
                      setMode(id);
                      setDepth(id === 'all' ? 0 : depth || 2);
                      setCenterRequest((value) => value + 1);
                      setPath([]);
                    }}
                  >
                    {label}
                  </Button>
                ))}
              </div>
              <div className="tree-options">
                <Button
                  variant="outline"
                  className="button secondary connection-toggle"
                  aria-pressed={showAllConnections}
                  onClick={() => setShowAllConnections((all) => !all)}
                >
                  {showAllConnections ? t('Hanya garis keluarga ini') : t('Tampilkan semua garis')}
                </Button>
                {!!meta?.branches.length && (
                  <Label className="depth-select branch-select">
                    <span>{t('Cabang keluarga')}</span>
                    <NativeSelect
                      aria-label={t('Cabang keluarga')}
                      value={branchId}
                      onChange={(event) => {
                        setBranchId(event.target.value);
                        const branch = meta.branches.find(
                          (branch) => branch.id === event.target.value,
                        );
                        if (branch?.startingPerson && !focus.branchIds?.includes(branch.id))
                          setFocus(branch.startingPerson);
                        setPath([]);
                        setCenterRequest((value) => value + 1);
                      }}
                    >
                      <option value="">{t('Semua cabang')}</option>
                      {meta.branches.map((branch) => (
                        <option key={branch.id} value={branch.id}>
                          {formatFamilyName(branch.name, locale)}
                        </option>
                      ))}
                    </NativeSelect>
                  </Label>
                )}
                <Label className="depth-select">
                  <span>{t('Jangkauan')}</span>
                  <NativeSelect
                    aria-label={t('Jangkauan generasi')}
                    value={depth}
                    onChange={(e) => {
                      const d = Number(e.target.value);

                      setDepth(d);
                      setMode(d === 0 ? 'all' : mode === 'all' ? 'nearby' : mode);
                      setCenterRequest((value) => value + 1);
                      setPath([]);
                    }}
                  >
                    <option value={0}>{t('Semua anggota')}</option>
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <option key={n} value={n}>
                        {t(`${n} generasi`)}
                      </option>
                    ))}
                  </NativeSelect>
                </Label>
                <Button
                  variant="ghost"
                  className="reference-select justify-start"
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
                  <ChevronDown size={17} className="ml-auto" />
                </Button>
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
              <Button
                variant="ghost"
                className="text-button"
                onClick={() => {
                  setFocus(reference);
                  if (branchId && !reference.branchIds?.includes(branchId)) setBranchId('');
                  setCenterRequest((n) => n + 1);
                  setPath([]);
                }}
              >
                <Focus size={15} />
                {t('Kembali ke acuan')}
              </Button>
            </div>
            {graph?.people.length ? (
              <FamilyGraph
                graph={graph}
                loading={graphBusy}
                reference={reference.id}
                focus={focus.id}
                centerRequest={centerRequest}
                compactFamily={mode === 'nearby' && depth === 1}
                showAllConnections={showAllConnections}
                selected={selected}
                path={path}
                onSelect={setSelected}
                onLink={
                  role === 'admin'
                    ? (a, b) => {
                        api<Profile>(`/api/family?kind=profile&id=${encodeURIComponent(a)}`)
                          .then((r) => {
                            setLinkTarget(graph.people.find((p) => p.id === b));
                            setLink(r.person);
                          })
                          .catch((e) => setError(e.message));
                      }
                    : undefined
                }
              />
            ) : graph ? (
              <div className="empty-state graph-empty">
                <Network size={36} />
                <h2>{t('Belum ada anggota')}</h2>
                {role === 'admin' && (
                  <Button
                    variant="default"
                    className="button primary"
                    disabled={!meta?.writable}
                    onClick={() => setEdit(null)}
                  >
                    <Plus size={18} />
                    {t('Tambah anggota')}
                  </Button>
                )}
              </div>
            ) : (
              <div className="graph-area">
                <GraphLoading />
              </div>
            )}
            {graph?.truncated && (
              <div className="branch-notice">
                <Info size={18} />
                {t(
                  'Cabang ini besar. Pilih salah satu anggota sebagai fokus untuk menjelajahi cabang berikutnya.',
                )}
              </div>
            )}
          </section>
          {page === 'manage' && role === 'admin' && (
            <main className="management-content">
              <Management meta={meta} onRefresh={refresh} notify={notify} />
            </main>
          )}
          {page === 'requests' && role === 'admin' && (
            <main className="management-content">
              {requestId && (
                <header className="request-page-heading">
                  <a
                    className="request-back"
                    href="/permintaan"
                    onClick={async (e) => {
                      e.preventDefault();
                      if (await confirmDiscard(true)) window.location.assign('/permintaan');
                    }}
                  >
                    <ArrowLeft size={20} aria-hidden="true" />
                    {t('Permintaan profil')}
                  </a>
                </header>
              )}
              <ProfileRequests
                requestId={requestId}
                admin
                revision={meta?.revision}
                standalone
                onRefresh={() => {
                  refresh();
                  api<{ pending: number }>('/api/profile-requests?summary=1').then((r) =>
                    setPendingRequests(r.pending),
                  );
                }}
              />
            </main>
          )}
          {settings && (
            <aside className="workspace-panel settings-panel" aria-label={t('Pengaturan')}>
              <header className="tool-panel-heading">
                <h2>{t('Pengaturan')}</h2>
                <Button
                  variant="ghost"
                  className="icon-button"
                  aria-label={t('Tutup pengaturan')}
                  onClick={() => setSettings(false)}
                >
                  <X size={22} />
                </Button>
              </header>
              <div className="settings-content">
                <PreferenceControls />
              </div>
            </aside>
          )}
          {page === 'relations' && (
            <aside
              className="workspace-panel"
              hidden={settings}
              aria-label={t(
                page === 'relations'
                  ? 'Cari hubungan'
                  : page === 'requests'
                    ? 'Permintaan profil'
                    : 'Kelola keluarga',
              )}
            >
              <header className="tool-panel-heading">
                <h2>
                  {t(
                    page === 'relations'
                      ? 'Cari hubungan'
                      : page === 'requests'
                        ? 'Permintaan profil'
                        : 'Kelola keluarga',
                  )}
                </h2>
                <Button
                  variant="ghost"
                  className="icon-button"
                  aria-label={t('Tutup panel')}
                  onClick={async () => {
                    if (await confirmDiscard()) setPage('tree');
                  }}
                >
                  <X size={22} />
                </Button>
              </header>
              <div className="segmented relation-tool-tabs" aria-label={t('Jenis pencarian')}>
                <Button
                  variant="ghost"
                  className={relationTool === 'pair' ? 'active' : ''}
                  aria-pressed={relationTool === 'pair'}
                  onClick={() => setRelationTool('pair')}
                >
                  {t('Dua anggota')}
                </Button>
                <Button
                  variant="ghost"
                  className={relationTool === 'group' ? 'active' : ''}
                  aria-pressed={relationTool === 'group'}
                  onClick={() => setRelationTool('group')}
                >
                  {t('Cari kerabat')}
                </Button>
              </div>
              {page === 'relations' && relationTool === 'group' && (
                <RelativeFinder reference={reference} onProfile={setSelected} onTree={showTree} />
              )}
              {page === 'relations' && relationTool === 'pair' && (
                <Relations
                  reference={reference}
                  onProfile={(id) => setSelected(id)}
                  onPath={(result) => {
                    setFocus(result.a);
                    setReference(result.a);
                    setCenterRequest((n) => n + 1);
                    setBranchId('');
                    setPath(result.path);
                    setPage('tree');
                  }}
                />
              )}
            </aside>
          )}
        </div>
      </div>
      {selected && (
        <ProfileDialog onClose={() => setSelected(null)}>
          <Button
            variant="ghost"
            className="profile-scrim h-full w-full rounded-none p-0 hover:bg-transparent"
            tabIndex={-1}
            aria-label={t('Tutup profil melalui latar')}
            onClick={() => setSelected(null)}
          />
          <aside className="profile-panel" aria-label={t('Profil anggota')}>
            <header>
              <span className="eyebrow">{t('PROFIL ANGGOTA')}</span>
              <Button
                variant="ghost"
                className="icon-button"
                aria-label={t('Tutup profil')}
                onClick={() => setSelected(null)}
              >
                <X size={23} />
              </Button>
            </header>
            {toast && (
              <div className="profile-feedback" role="status">
                <Check size={18} aria-hidden="true" />
                <span>{toast.text}</span>
                {toast.undo && (
                  <Button
                    variant="ghost"
                    className="text-button toast-undo"
                    onClick={() => {
                      const undo = toast.undo!;
                      setToast(null);
                      undo();
                    }}
                  >
                    {t('Urungkan')}
                  </Button>
                )}
              </div>
            )}
            {profileBusy ? (
              <Loading text={t('Memuat profil…')} />
            ) : profileError ? (
              <div className="error" role="alert">
                {profileError}
                <Button variant="ghost" className="text-button" onClick={refresh}>
                  {t('Coba lagi')}
                </Button>
              </div>
            ) : (
              profile && (
                <>
                  <div className="profile-hero">
                    <Avatar person={summary(profile.person)} size="large" />
                    <h2>{profile.person.name}</h2>
                    <p>
                      {profile.person.nickname || profile.person.nicknames?.[0]
                        ? t(
                            `Dikenal sebagai ${profile.person.nickname || profile.person.nicknames?.[0]}`,
                          )
                        : t('Anggota keluarga kita')}
                    </p>
                    {profile.person.deceased && (
                      <span className="memory-tag">{t('Dalam kenangan')}</span>
                    )}
                  </div>
                  {!!profile.person.nicknames?.length && (
                    <p className="profile-nicknames">{profile.person.nicknames.join(' · ')}</p>
                  )}
                  {!!profile.person.branchIds?.length && (
                    <section className="profile-branches">
                      <h3>{t('Cabang keluarga')}</h3>
                      <div>
                        {meta?.branches
                          .filter((branch) => profile.person.branchIds?.includes(branch.id))
                          .map((branch) => (
                            <Badge variant="secondary" key={branch.id}>
                              {formatFamilyName(branch.name, locale)}
                            </Badge>
                          ))}
                      </div>
                    </section>
                  )}
                  {namedRelationshipLabel(profile.relation.label) && (
                    <div className="generation-box">
                      <span className="eyebrow">
                        {t('TERHADAP')}&nbsp;
                        {reference.name.toLocaleUpperCase('id-ID')}
                      </span>
                      <strong>
                        {selected === reference.id ? t('Orang acuan') : t(profile.relation.label)}
                      </strong>
                      {profile.relation.incomplete && (
                        <small>{t('Data hubungan belum lengkap.')}</small>
                      )}
                    </div>
                  )}
                  <div className="profile-actions">
                    <Button
                      variant="default"
                      className="button primary"
                      onClick={() => showTree(summary(profile.person))}
                    >
                      <Network size={17} />
                      {t('Lihat di silsilah')}
                    </Button>
                    <Button
                      variant="outline"
                      className="button secondary"
                      onClick={() => useReference(summary(profile.person))}
                    >
                      <Focus size={17} />
                      {t('Jadikan acuan')}
                    </Button>
                  </div>
                  <div className="profile-details">
                    <Detail
                      icon={CalendarDays}
                      label={t(profile.person.deceased ? 'Usia saat meninggal' : 'Usia')}
                      value={t(ageLabel(profile.person))}
                    />
                    <Detail
                      icon={CalendarDays}
                      label={t('Tanggal lahir')}
                      value={t(dateLabel(profile.person.dob, locale))}
                    />
                    {profile.person.deceased && (
                      <Detail
                        icon={CalendarDays}
                        label={t('Tanggal meninggal')}
                        value={
                          formatDisplayDate(profile.person.dod || '', locale) || t('Belum dicatat')
                        }
                      />
                    )}
                    <Detail
                      icon={Users}
                      label={t('Jenis kelamin')}
                      value={t(
                        profile.person.gender === 'male'
                          ? 'Laki-laki'
                          : profile.person.gender === 'female'
                            ? 'Perempuan'
                            : 'Belum dicatat',
                      )}
                    />
                    <Detail
                      icon={MapPin}
                      label={
                        profile.person.deceased ? t('Domisili terakhir') : t('Domisili saat ini')
                      }
                      value={profile.person.residence || t('Belum dicatat')}
                    />
                    <section className="contact-details">
                      <h3>{t('Kontak')}</h3>
                      {!profile.person.email &&
                        !profile.person.phone &&
                        !profile.person.socialLinks?.length && <p>{t('Belum dicatat')}</p>}
                      {profile.person.email && (
                        <p>
                          <a href={`mailto:${profile.person.email}`}>{profile.person.email}</a>
                        </p>
                      )}
                      {profile.person.phone && (
                        <p>
                          <a href={`tel:${profile.person.phone.replace(/[^+0-9]/g, '')}`}>
                            {profile.person.phone}
                          </a>{' '}
                          ·{' '}
                          <a
                            href={`https://wa.me/${profile.person.phone.replace(/[^0-9]/g, '')}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            WhatsApp
                          </a>
                        </p>
                      )}
                      {profile.person.socialLinks
                        ?.filter((s) => /^https?:\/\//i.test(s.url))
                        .map((s, i) => (
                          <p key={i}>
                            <a href={s.url} target="_blank" rel="noopener noreferrer">
                              {s.label}
                            </a>
                          </p>
                        ))}
                    </section>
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
                          sortEducation(profile.person.education).map((e, i) => (
                            <p key={i}>
                              <strong>{e.institution || t('Institusi belum dicatat')}</strong>
                              <small>
                                {[e.level, e.qualification, educationYears(e)]
                                  .filter(Boolean)
                                  .join(' · ')}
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
                        <Button
                          variant="default"
                          key={e.id}
                          onClick={() => setSelected(e.person.id)}
                        >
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
                        </Button>
                      ))}
                      {profile.partners.map((e) => (
                        <Button
                          variant="default"
                          key={e.id}
                          onClick={() => setSelected(e.person.id)}
                        >
                          <Avatar person={e.person} size="small" />
                          <span>
                            <strong>{e.person.name}</strong>
                            <small>{e.former ? t('Mantan pasangan') : t('Pasangan')}</small>
                          </span>
                          <ArrowRight size={16} />
                        </Button>
                      ))}
                    </section>
                  </div>
                  {canRequestProfileChange(
                    { role, personId: ownPersonId, memberIds },
                    profile.person.id,
                  ) &&
                    meta?.writable && (
                      <section className="family-profile-requests">
                        <Button
                          variant="outline"
                          className="button secondary full"
                          onClick={() => setEdit(profile.person)}
                        >
                          {t('Ajukan perubahan profil')}
                        </Button>
                        <ProfileRequests
                          admin={false}
                          revision={meta?.revision}
                          personId={profile.person.id}
                        />
                      </section>
                    )}
                  {role === 'admin' && (
                    <details className="profile-history">
                      <summary>{t('Riwayat perubahan')}</summary>
                      <ProfileHistory person={profile.person.id} revision={meta?.revision} />
                    </details>
                  )}
                  {role === 'admin' && meta?.writable && (
                    <div className="quick-add-actions" aria-label={t('Tambah keluarga')}>
                      {(
                        [
                          ['child', 'Tambah anak'],
                          ['parent', 'Tambah orang tua'],
                          ['partner', 'Tambah pasangan'],
                        ] as const
                      ).map(([as, label]) => (
                        <Button
                          key={as}
                          variant="outline"
                          className="button secondary"
                          onClick={() => {
                            setQuickAdd({ as, of: summary(profile.person) });
                            setEdit(null);
                          }}
                        >
                          <Plus size={16} />
                          {t(label)}
                        </Button>
                      ))}
                    </div>
                  )}
                  {role === 'admin' && meta?.writable && (
                    <div className="admin-profile-actions">
                      <Button
                        variant="outline"
                        className="button secondary"
                        onClick={() => setEdit(profile.person)}
                      >
                        <Pencil size={16} />
                        {t('Edit profil')}
                      </Button>
                      <Button
                        variant="outline"
                        className="button secondary"
                        onClick={() => {
                          setLinkTarget(undefined);
                          setLink(profile.person);
                        }}
                      >
                        <Link2 size={16} />
                        {t('Edit hubungan')}
                      </Button>
                      <Button
                        variant="outline"
                        className="button secondary danger archive-button"
                        onClick={() => archive(profile.person)}
                      >
                        <Archive size={16} />
                        {t('Arsipkan anggota')}
                      </Button>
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
          <Button variant="default" className="button primary full" onClick={() => setHelp(false)}>
            {t('Sudah mengerti')}
            <Check size={18} />
          </Button>
        </Modal>
      )}
      {edit !== undefined && (
        <Editor
          person={edit}
          quickAdd={edit ? undefined : quickAdd}
          requestMode={role === 'family'}
          onClose={() => {
            setEdit(undefined);
            setQuickAdd(undefined);
          }}
          onSaved={(id) => {
            setEdit(undefined);
            setQuickAdd(undefined);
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
          initialOther={linkTarget}
          onClose={() => {
            setLink(null);
            setLinkTarget(undefined);
          }}
          onSaved={() => {
            refresh();
            notify(t('Hubungan diperbarui.'));
          }}
        />
      )}
      {toast && !selected && (
        <div className="toast" role="status">
          <Check size={20} />
          {toast.text}
          {toast.undo && (
            <Button
              variant="ghost"
              className="text-button toast-undo"
              onClick={() => {
                const undo = toast.undo!;
                setToast(null);
                undo();
              }}
            >
              {t('Urungkan')}
            </Button>
          )}
          <Button
            variant="ghost"
            className="small-icon"
            aria-label={t('Tutup pesan')}
            onClick={() => setToast(null)}
          >
            <X size={16} />
          </Button>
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
  useProgress(!result && (a?.id !== reference.id || !!b));
  const resultElement = useRef<HTMLElement>(null);
  useEffect(() => {
    if (result)
      resultElement.current?.scrollIntoView({
        block: 'nearest',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
  }, [result]);
  // Changing either member invalidates a lookup that is still in flight.
  const request = useRef(0);
  async function calculate() {
    if (!a || !b) return;
    const current = ++request.current;
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const found = await api<RelationResult>(
        `/api/family?kind=relation&a=${encodeURIComponent(a.id)}&b=${encodeURIComponent(b.id)}`,
      );
      if (current === request.current) setResult(found);
    } catch (e) {
      if (current === request.current) setError((e as Error).message);
    }
    if (current === request.current) setBusy(false);
  }
  const relationName = result ? namedRelationshipLabel(result.label) : null;
  const choose = (which: 'a' | 'b', p: Summary) => {
    request.current++;
    setBusy(false);
    (which === 'a' ? setA : setB)(p);
    setResult(null);
  };
  return (
    <section className="relations-section relationship-tool">
      <div className="relation-picker-grid">
        <RelationMemberPicker
          label="Orang acuan"
          person={a}
          placeholder="Cari orang acuan…"
          onSelect={(p) => choose('a', p)}
        />
        <Button
          variant="ghost"
          className="swap-button"
          aria-label={t('Tukar kedua anggota')}
          onClick={() => {
            request.current++;
            setBusy(false);
            setA(b);
            setB(a);
            setResult(null);
          }}
        >
          <ArrowLeftRight size={21} />
        </Button>
        <RelationMemberPicker
          label="Anggota yang dibandingkan"
          person={b}
          placeholder="Cari anggota yang dibandingkan…"
          onSelect={(p) => choose('b', p)}
        />
      </div>
      <Button
        variant="default"
        className="button primary relation-submit"
        aria-busy={busy}
        disabled={!a || !b || busy}
        onClick={calculate}
      >
        {busy ? t('Menelusuri hubungan…') : t('Temukan hubungan')}
        <ArrowRight size={19} />
      </Button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {result && (
        <article ref={resultElement} className="relation-result" aria-live="polite">
          <span className="eyebrow">{t('CERITA YANG MENGHUBUNGKAN')}</span>
          {relationName && <h2>{t(relationName)}</h2>}
          <p>
            <strong>{result.b.name}</strong> {t('terhadap')} <strong>{result.a.name}</strong>
          </p>
          {relationName && (
            <div className="result-generation">
              <Leaf size={19} />
              {result.a.id === result.b.id ? t('Orang acuan') : t(relationName)}
            </div>
          )}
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
                    <Button variant="default" onClick={() => onProfile(p.id)}>
                      <Avatar person={p} size="small" />
                      <span>{p.name}</span>
                    </Button>
                    {i < result.people.length - 1 && (
                      <span className="path-step">
                        <ArrowRight size={15} />
                        {stepTerm(result.steps[i], result.people[i + 1].gender, locale)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
              {result.people.length > 2 && (
                <section className="path-explanation">
                  <h3>{t('Cara membacanya')}</h3>
                  <ol>
                    {explainPath(result.people, result.steps, locale).map((line, i) => (
                      <li key={i}>
                        <strong>{line.subject}</strong> {line.link} <strong>{line.object}</strong>.
                      </li>
                    ))}
                  </ol>
                </section>
              )}
              <Button variant="outline" className="button secondary" onClick={() => onPath(result)}>
                <Network size={18} />
                {t('Lihat jalur di silsilah')}
                <ArrowUpRight size={17} />
              </Button>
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
type QuickAdd = { as: 'child' | 'parent' | 'partner'; of: Summary };
const quickAddTitles = {
  child: 'Tambah anak untuk {0}',
  parent: 'Tambah orang tua untuk {0}',
  partner: 'Tambah pasangan untuk {0}',
} as const;
const comparableName = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('id-ID')
    .replace(/\s+/g, ' ')
    .trim();
function Editor({
  requestMode = false,
  person,
  quickAdd,
  onClose,
  onSaved,
}: {
  requestMode?: boolean;
  person: Person | null;
  quickAdd?: QuickAdd;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const { t, locale } = usePreferences();
  const form = useRef<HTMLFormElement>(null);
  const [linkType, setLinkType] = useState('biological');
  // Possible existing records for a new member; saving again confirms intent.
  const [duplicates, setDuplicates] = useState<Summary[] | null>(null);
  const duplicatesConfirmed = useRef(false);

  const [values, setValues] = useState({
      name: person?.name || '',
      nickname: person?.nickname || '',
      nicknames: person?.nicknames || (person?.nickname ? [person.nickname] : []),
      gender: person?.gender || 'unknown',
      dob: person?.dob || '',
      dod: person?.dod || '',
      residence: person?.residence || '',
      email: person?.email || '',
      phone: person?.phone || '',
      socialLinks: person?.socialLinks || [],
      occupation: person?.occupation || '',
      biography: person?.biography || '',
      deceased: person?.deceased || false,
      education: sortEducation(person?.education || []),
      photo: person?.photo || '',
    }),
    [nicknameText, setNicknameText] = useState(
      (person?.nicknames || (person?.nickname ? [person.nickname] : [])).join(', '),
    ),
    [expertise, setExpertise] = useState(person?.expertise.join(', ') || ''),
    [interests, setInterests] = useState(person?.interests.join(', ') || ''),
    [busy, setBusy] = useState(false),
    [photoBusy, setPhotoBusy] = useState(false),
    [cropImage, setCropImage] = useState<HTMLCanvasElement | null>(null),
    [error, setError] = useState(''),
    [dirty, setDirty] = useState(false);
  useProgress(dirty || !!cropImage);
  const set = (key: string, value: unknown) => {
    setDirty(true);
    if (key === 'name' || key === 'dob') {
      duplicatesConfirmed.current = false;
      setDuplicates(null);
    }
    setValues((v) => ({ ...v, [key]: value }));
  };
  async function photo(file?: File) {
    if (!file) return;
    if (cropImage && !(await confirmDiscard())) return;
    if (
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      file.size > 10 * 1024 * 1024
    ) {
      setError(t('Gunakan foto JPG, PNG, atau WebP hingga 10 MB.'));
      return;
    }
    setPhotoBusy(true);
    const finish = beginActivity();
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
    finish();
  }
  async function cropExistingPhoto() {
    if (!values.photo || photoBusy || busy || cropImage) return;
    setPhotoBusy(true);
    setError('');
    const finish = beginActivity();
    try {
      const response = await fetch(photoSource(values.photo));
      if (!response.ok) throw new Error('Photo unavailable');
      const blob = await response.blob();
      await photo(new File([blob], 'profile-photo', { type: blob.type }));
    } catch {
      setError(t('Foto tidak tersedia. Coba lagi.'));
    } finally {
      setPhotoBusy(false);
      finish();
    }
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (!person && !requestMode && !duplicatesConfirmed.current && values.name.trim()) {
        const year = values.dob.slice(0, 4);
        const found = await api<{ people: Summary[] }>(
          `/api/family?kind=search&q=${encodeURIComponent(values.name.trim())}`,
        );
        const matches = found.people.filter(
          (candidate) =>
            comparableName(candidate.name) === comparableName(values.name) &&
            (!year || !candidate.dob || candidate.dob.slice(0, 4) === year),
        );
        if (matches.length) {
          setDuplicates(matches);
          setBusy(false);
          return;
        }
      }
      const tags = (s: string) => [
        ...new Set(
          s
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
        ),
      ];
      const send = () =>
        api<{ id: string }>(requestMode ? '/api/profile-requests' : '/api/people', {
          method: 'POST',
          body: JSON.stringify({
            action: requestMode ? 'submit' : 'save',
            id: person?.id,
            ...(quickAdd && !person
              ? { link: { as: quickAdd.as, of: quickAdd.of.id, type: linkType } }
              : {}),
            person: {
              ...values,
              nicknames: [...new Set([...tags(nicknameText), values.nickname].filter(Boolean))],
              expertise: tags(expertise),
              interests: tags(interests),
              version: person?.version || 0,
            },
          }),
        });
      // Profile-change requests need a recent identity check on long-lived devices.
      const r = await (requestMode ? withFreshIdentity(send) : send());
      setDirty(false);
      onSaved(r.id);
    } catch (e) {
      setError((requestMode ? t('Permintaan gagal dikirim.') + ' ' : '') + (e as Error).message);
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
            : quickAdd
              ? t(quickAddTitles[quickAdd.as].replace('{0}', quickAdd.of.name))
              : t('Tambah anggota keluarga')
      }
      onClose={onClose}
      wide
      busy={busy || photoBusy}
    >
      <form ref={form} className="editor-form" onChange={() => setDirty(true)} onSubmit={save}>
        {quickAdd && !person && quickAdd.as !== 'partner' && (
          <Field label={t('Jenis hubungan orang tua / anak')}>
            <NativeSelect
              aria-label={t('Jenis hubungan orang tua / anak')}
              value={linkType}
              onChange={(e) => setLinkType(e.target.value)}
            >
              <option value="biological">{t('Biologis')}</option>
              <option value="adoptive">{t('Adopsi')}</option>
              <option value="unspecified">{t('Belum dicatat')}</option>
            </NativeSelect>
          </Field>
        )}
        {cropImage && (
          <ImageCropper
            image={cropImage}
            onDismiss={() => setCropImage(null)}
            onCancel={async () => {
              if (await confirmDiscard()) setCropImage(null);
            }}
            onApply={(photo) => {
              set('photo', photo);
              setCropImage(null);
            }}
          />
        )}
        <div className="photo-editor">
          <PhotoAvatar asChild>
            <div>
              {values.photo && (
                <AvatarImage
                  alt={t('Pratinjau foto anggota')}
                  src={photoSource(values.photo)}
                  onLoadingStatusChange={(status) => {
                    if (status === 'error') setError(t('Foto tidak tersedia. Coba lagi.'));
                  }}
                />
              )}
              <AvatarFallback>
                <ImagePlus size={31} />
              </AvatarFallback>
            </div>
          </PhotoAvatar>
          <Label className="button secondary">
            {photoBusy ? t('Menyiapkan foto…') : t('Pilih foto')}
            <Input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={photoBusy}
              onChange={(e) => {
                photo(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </Label>
          {values.photo && (
            <Button
              variant="outline"
              type="button"
              disabled={busy || photoBusy || !!cropImage}
              onClick={cropExistingPhoto}
            >
              {photoBusy ? t('Menyiapkan foto…') : t('Potong foto')}
            </Button>
          )}
          {values.photo && (
            <Button
              variant="ghost"
              type="button"
              className="text-button danger"
              disabled={busy || photoBusy || !!cropImage}
              onClick={async () => {
                if (await confirmAction(t('Hapus foto ini?'))) set('photo', '');
              }}
            >
              {t('Hapus foto')}
            </Button>
          )}
          <small>{t('Pilih foto, lalu sesuaikan potongannya.')}</small>
        </div>
        <div className="form-grid">
          <Field label={t('Nama lengkap *')}>
            <Input
              required
              maxLength={120}
              value={values.name}
              onChange={(e) => set('name', e.target.value)}
              autoFocus
            />
          </Field>
          <Field label={t('Nama panggilan lainnya (pisahkan dengan koma)')}>
            <Input
              maxLength={1600}
              value={nicknameText}
              onChange={(e) => {
                setDirty(true);
                setNicknameText(e.target.value);
              }}
              placeholder={t('Pisahkan dengan koma')}
            />
          </Field>
          <Field label={t('Nama panggilan pilihan')}>
            <NativeSelect
              aria-label={t('Nama panggilan pilihan')}
              value={values.nickname}
              onChange={(e) => set('nickname', e.target.value)}
            >
              <option value="">{t('Tanpa nama panggilan pilihan')}</option>
              {[
                ...new Set(
                  [
                    ...nicknameText
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                    values.nickname,
                  ].filter(Boolean),
                ),
              ].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </NativeSelect>
          </Field>

          <DateField value={values.dob} onChange={(value) => set('dob', value)} />
          <Field label={t('Jenis kelamin (untuk istilah hubungan)')}>
            <NativeSelect value={values.gender} onChange={(e) => set('gender', e.target.value)}>
              <option value="unknown">{t('Belum dicatat')}</option>
              <option value="male">{t('Laki-laki')}</option>
              <option value="female">{t('Perempuan')}</option>
            </NativeSelect>
          </Field>
          <Field label={values.deceased ? t('Domisili terakhir') : t('Domisili saat ini')}>
            <Input
              placeholder={t('Kota, provinsi, negara')}
              maxLength={300}
              value={values.residence}
              onChange={(e) => set('residence', e.target.value)}
            />
          </Field>
          <Field label={t('Pekerjaan')}>
            <Input
              maxLength={300}
              value={values.occupation}
              onChange={(e) => set('occupation', e.target.value)}
            />
          </Field>
        </div>
        <Label className="checkbox">
          <Checkbox
            checked={values.deceased}
            onCheckedChange={(value) => {
              set('deceased', value === true);
              if (value !== true) set('dod', '');
            }}
          />{' '}
          {t('Sudah meninggal dunia')}
        </Label>
        {values.deceased && (
          <DateField
            label={t('Tanggal meninggal')}
            value={values.dod}
            onChange={(value) => set('dod', value)}
          />
        )}
        <div className="editor-section">
          <h3>
            <GraduationCap size={20} />
            {t('Riwayat pendidikan')}
          </h3>
          {values.education.map((e, i) => (
            <div className="education-row" key={i}>
              <Field label={t(`Institusi ${i + 1}`)}>
                <Input
                  value={e.institution}
                  maxLength={300}
                  onChange={(event) => education(i, 'institution', event.target.value)}
                />
              </Field>
              <Field label={t('Jenjang / jurusan')}>
                <Input
                  value={e.qualification}
                  maxLength={300}
                  onChange={(event) => education(i, 'qualification', event.target.value)}
                />
              </Field>
              <Field label={t('Jenjang pendidikan')}>
                <NativeSelect
                  aria-label={t('Jenjang pendidikan')}
                  required
                  value={e.level || ''}
                  onChange={(event) => education(i, 'level', event.target.value)}
                >
                  <option value="">{t('Pilih jenjang')}</option>
                  {educationLevels.map((level) => (
                    <option key={level} value={level}>
                      {t(level)}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label={t('Tahun mulai')}>
                <Input
                  type="number"
                  min="1"
                  max="9999"
                  required
                  value={e.startYear || ''}
                  onChange={(event) => education(i, 'startYear', event.target.value)}
                />
              </Field>
              <Field label={t('Tahun akhir')}>
                <Input
                  type="number"
                  min={e.startYear || 1}
                  max="9999"
                  required
                  value={e.endYear || ''}
                  onChange={(event) => education(i, 'endYear', event.target.value)}
                />
              </Field>
              <Button
                variant="ghost"
                type="button"
                className="icon-button danger"
                aria-label={t(`Hapus pendidikan ${i + 1}`)}
                onClick={async () =>
                  (await confirmAction(t('Hapus riwayat pendidikan ini?'))) &&
                  set(
                    'education',
                    values.education.filter((_, j) => j !== i),
                  )
                }
              >
                <Trash2 size={18} />
              </Button>
            </div>
          ))}
          <Button
            variant="outline"
            type="button"
            className="button secondary"
            disabled={values.education.length >= 15}
            onClick={() =>
              set('education', [
                ...values.education,
                {
                  institution: '',
                  qualification: '',
                  years: '',
                  level: '',
                  startYear: '',
                  endYear: '',
                },
              ])
            }
          >
            <Plus size={16} />
            {t('Tambah pendidikan')}
          </Button>
        </div>
        <div className="form-grid">
          <Field label={t('Keahlian (pisahkan dengan koma)')}>
            <Input
              value={expertise}
              onChange={(e) => {
                setDirty(true);
                setExpertise(e.target.value);
              }}
              placeholder={t('Mengajar, arsitektur, memasak')}
            />
          </Field>
          <Field label={t('Minat (pisahkan dengan koma)')}>
            <Input
              value={interests}
              onChange={(e) => {
                setDirty(true);
                setInterests(e.target.value);
              }}
              placeholder={t('Musik, membaca, berkebun')}
            />
          </Field>
        </div>
        <div className="form-grid">
          <Field label={t('Email')}>
            <Input
              type="email"
              maxLength={254}
              value={values.email}
              onChange={(e) => set('email', e.target.value)}
            />
          </Field>
          <Field label={t('Telepon / WhatsApp')}>
            <Input
              type="tel"
              placeholder="+62…"
              maxLength={40}
              value={values.phone}
              onChange={(e) => set('phone', e.target.value)}
            />
          </Field>
        </div>
        <section className="editor-section">
          <h3>{t('Media sosial')}</h3>
          {values.socialLinks.map((social, i) => (
            <div className="social-row" key={i}>
              <Field label={t('Platform')}>
                <Input
                  value={social.label}
                  maxLength={60}
                  required
                  onChange={(e) =>
                    set(
                      'socialLinks',
                      values.socialLinks.map((s, j) =>
                        j === i ? { ...s, label: e.target.value } : s,
                      ),
                    )
                  }
                />
              </Field>
              <Field label={t('Tautan')}>
                <Input
                  type="url"
                  required
                  placeholder="https://"
                  maxLength={500}
                  value={social.url}
                  onChange={(e) =>
                    set(
                      'socialLinks',
                      values.socialLinks.map((s, j) =>
                        j === i ? { ...s, url: e.target.value } : s,
                      ),
                    )
                  }
                />
              </Field>
              <Button
                variant="ghost"
                type="button"
                className="icon-button danger"
                aria-label={t('Hapus tautan')}
                onClick={async () => {
                  if (await confirmAction(t('Hapus tautan ini?')))
                    set(
                      'socialLinks',
                      values.socialLinks.filter((_, j) => j !== i),
                    );
                }}
              >
                <Trash2 size={18} />
              </Button>
            </div>
          ))}
          <Button
            variant="outline"
            type="button"
            className="button secondary"
            disabled={values.socialLinks.length >= 10}
            onClick={() => set('socialLinks', [...values.socialLinks, { label: '', url: '' }])}
          >
            {t('Tambah media sosial')}
          </Button>
        </section>
        <Field label={t('Cerita singkat')}>
          <Textarea
            rows={3}
            maxLength={3000}
            value={values.biography}
            onChange={(e) => set('biography', e.target.value)}
          />
        </Field>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {duplicates && (
          <div className="duplicate-warning" role="alert">
            <strong>{t('Mungkin sudah tercatat:')}</strong>
            <ul>
              {duplicates.map((candidate) => (
                <li key={candidate.id}>
                  {candidate.name}
                  {candidate.dob ? ` (${candidate.dob.slice(0, 4)})` : ''}
                  {candidate.residence ? ` · ${candidate.residence}` : ''}
                </li>
              ))}
            </ul>
            <Button
              type="button"
              variant="outline"
              className="button secondary"
              disabled={busy}
              onClick={() => {
                duplicatesConfirmed.current = true;
                setDuplicates(null);
                form.current?.requestSubmit();
              }}
            >
              {t('Tetap simpan')}
            </Button>
          </div>
        )}
        <div className="form-actions">
          <Button
            variant="outline"
            type="button"
            className="button secondary"
            onClick={async () => {
              if (await confirmDiscard()) onClose();
            }}
          >
            {t('Batal')}
          </Button>
          <Button
            variant="default"
            type="submit"
            className="button primary"
            aria-busy={busy || photoBusy}
            disabled={busy || photoBusy || !!cropImage}
          >
            {busy ? t('Menyimpan…') : requestMode ? t('Kirim permintaan') : t('Simpan profil')}
            <Check size={18} />
          </Button>
        </div>
      </form>
    </Modal>
  );
}
function LinkEditor({
  initialOther,
  person,
  onClose,
  onSaved,
}: {
  initialOther?: Summary;
  person: Person;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t, locale } = usePreferences();

  const [other, setOther] = useState<Summary | null>(initialOther || null),
    [type, setType] = useState('biological'),
    [direction, setDirection] = useState('child'),
    [choice, setChoice] = useState(''),
    [profile, setProfile] = useState<Profile | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [dirty, setDirty] = useState(false),
    [removed, setRemoved] = useState<{ name: string; body: Record<string, string> } | null>(null);
  const load = () =>
    api<Profile>(`/api/family?kind=profile&id=${encodeURIComponent(person.id)}`)
      .then(setProfile)
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, [person.id]);
  async function save() {
    if (!other || !choice || other.id === person.id) return;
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
      setDirty(false);
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  async function remove(id: string) {
    if (!(await confirmAction(t('Hapus hubungan ini? Kedua orang tetap tersimpan.')))) return;
    // Keep enough to recreate the link if the admin undoes the removal.
    const parentLink = profile?.links.find((e) => e.id === id),
      partner = profile?.partners.find((e) => e.id === id);
    setBusy(true);
    setRemoved(null);
    try {
      await api('/api/people', {
        method: 'POST',
        body: JSON.stringify({ action: 'unlink', linkId: id }),
      });
      if (parentLink)
        setRemoved({
          name: parentLink.person.name,
          body: { from: parentLink.parent, to: parentLink.child, type: parentLink.type },
        });
      else if (partner)
        setRemoved({
          name: partner.person.name,
          body: { from: partner.a, to: partner.b, type: partner.former ? 'former' : 'partner' },
        });
      onSaved();
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  async function undoRemove() {
    if (!removed) return;
    setBusy(true);
    setError('');
    try {
      await api('/api/people', {
        method: 'POST',
        body: JSON.stringify({ action: 'link', ...removed.body }),
      });
      setRemoved(null);
      onSaved();
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  useProgress(dirty || !!other);
  return (
    <Modal title={t('Tambah hubungan')} onClose={onClose} busy={busy}>
      <div className="link-form">
        {removed && (
          <div className="profile-feedback" role="status">
            <Check size={18} aria-hidden="true" />
            <span>{t(`Hubungan dengan ${removed.name} dihapus.`)}</span>
            <Button
              variant="ghost"
              className="text-button toast-undo"
              disabled={busy}
              onClick={undoRemove}
            >
              {t('Urungkan')}
            </Button>
          </div>
        )}
        <div className="link-preview link-members">
          <strong>{person.name}</strong>
          <Link2 size={22} aria-hidden="true" />
          <strong>{other?.name || t('Pilih anggota keluarga')}</strong>
          {other && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-button change-member"
              onClick={() => setOther(null)}
            >
              {t('Ganti anggota')}
            </Button>
          )}
        </div>
        {!other ? (
          <PersonPicker
            onSelect={(member) => {
              if (member.id === person.id) {
                setError(t('Pilih anggota lain.'));
                return;
              }
              setError('');
              setOther(member);
            }}
          />
        ) : null}
        <Field label={t('Jenis hubungan')}>
          <p className="link-direction">
            {person.name} → {other?.name || t('Pilih anggota keluarga')}
          </p>
          <NativeSelect
            aria-label={t('Jenis hubungan')}
            required
            value={choice}
            onChange={(e) => {
              const value = e.target.value;
              setChoice(value);
              setDirty(true);
              setDirection(value === 'child' || value === 'ward' ? 'parent' : 'child');
              setType(
                value === 'guardian' || value === 'ward'
                  ? 'guardian'
                  : value === 'partner' || value === 'former'
                    ? value
                    : 'biological',
              );
            }}
          >
            <option value="">{t('Pilih hubungan')}</option>
            <option value="parent">{t('Orang tua dari')}</option>
            <option value="child">{t('Anak dari')}</option>
            <option value="partner">{t('Pasangan')}</option>
            <option value="former">{t('Mantan pasangan')}</option>
            <option value="guardian">{t('Wali dari')}</option>
            <option value="ward">{t('Anak asuh dari')}</option>
          </NativeSelect>
        </Field>
        {(choice === 'parent' || choice === 'child') && (
          <Field label={t('Jenis hubungan orang tua / anak')}>
            <NativeSelect
              aria-label={t('Jenis hubungan orang tua / anak')}
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setDirty(true);
              }}
            >
              <option value="biological">{t('Biologis')}</option>
              <option value="adoptive">{t('Adopsi')}</option>
              <option value="unspecified">{t('Belum dicatat')}</option>
            </NativeSelect>
          </Field>
        )}
        {other && choice && (
          <p className="link-sentence">
            {person.name}{' '}
            {t(
              choice === 'parent'
                ? 'adalah orang tua dari'
                : choice === 'child'
                  ? 'adalah anak dari'
                  : choice === 'guardian'
                    ? 'adalah wali dari'
                    : choice === 'ward'
                      ? 'adalah anak asuh dari'
                      : choice === 'former'
                        ? 'adalah mantan pasangan'
                        : 'adalah pasangan',
            )}{' '}
            {other.name}.
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <Button
          variant="default"
          className="button primary full"
          aria-busy={busy}
          disabled={!other || !choice || other.id === person.id || busy}
          onClick={save}
        >
          {busy ? t('Menyimpan…') : t('Simpan hubungan')}
          <Link2 size={18} />
        </Button>
        <details className="recorded-relations">
          <summary>{t('Hubungan tercatat')}</summary>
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
                <Button
                  variant="ghost"
                  className="icon-button danger"
                  aria-label={t(`Hapus hubungan ${e.name}`)}
                  disabled={busy}
                  onClick={() => remove(e.id)}
                >
                  <Trash2 size={18} />
                </Button>
              </div>
            ))}
        </details>
      </div>
    </Modal>
  );
}
/** Loads only once the collapsed section is opened. */
function ProfileHistory({ person, revision }: { person: string; revision?: number }) {
  const [open, setOpen] = useState(false);
  const marker = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const details = marker.current?.closest('details');
    if (!details) return;
    const toggle = () => setOpen(details.open);
    details.addEventListener('toggle', toggle);
    return () => details.removeEventListener('toggle', toggle);
  }, []);
  return (
    <div ref={marker}>{open && <AuditLog person={person} revision={revision} pageSize={10} />}</div>
  );
}
type AuditEntry = { id: string; at: string; actor: string; action: string; person: string };
/** Admin change history, optionally limited to one member. */
function AuditLog({
  person,
  revision,
  filter = false,
  pageSize = 30,
}: {
  person?: string;
  revision?: number;
  filter?: boolean;
  pageSize?: number;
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
  return (
    <div className="audit-log">
      {filter && (
        <Input
          type="search"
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
        <p>
          {query
            ? t('Tidak ada perubahan yang cocok.')
            : person
              ? t('Belum ada perubahan untuk anggota ini.')
              : t('Belum ada perubahan. Cerita keluarga siap dilengkapi.')}
        </p>
      ) : (
        <div className="audit-list">
          {entries.map((a) => (
            <div key={a.id}>
              <span className="audit-dot" />
              <span>
                <strong>{t(a.action)}</strong>
                <small>
                  {a.actor} · {formatTimestamp(a.at, locale)} ·{' '}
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
      {entries.length < total && !error && (
        <Button
          variant="outline"
          className="button secondary"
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

  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [archived, setArchived] = useState<Summary[]>([]),
    [archivedLoading, setArchivedLoading] = useState(true),
    [downloading, setDownloading] = useState(false);
  const [archiveError, setArchiveError] = useState('');
  const [archiveRetry, setArchiveRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setArchivedLoading(true);
    setArchiveError('');
    api<{ people: Summary[] }>('/api/family?kind=archived', { signal: controller.signal })
      .then((r) => {
        if (!controller.signal.aborted) setArchived(r.people);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setArchiveError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setArchivedLoading(false);
      });
    return () => controller.abort();
  }, [meta?.revision, archiveRetry]);
  async function restore(id: string) {
    setBusy(true);
    setError('');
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
      <BranchManager
        branches={meta?.branches || []}
        writable={!!meta?.writable}
        onRefresh={onRefresh}
        notify={notify}
      />
      <AccountManager writable={!!meta?.writable} notify={notify} />
      {meta?.sharedLogin !== undefined && (
        <SharedLogin
          enabled={meta.sharedLogin}
          writable={!!meta.writable}
          onRefresh={onRefresh}
          notify={notify}
        />
      )}
      <ImportPanel writable={!!meta?.writable} onRefresh={onRefresh} notify={notify} />
      {meta?.storage === 'Supabase' && <PhotoStorageManager onRefresh={onRefresh} />}
      <div className="management-grid">
        <Card className="management-card">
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
          <Button
            variant="outline"
            className="button secondary full"
            disabled={downloading}
            aria-busy={downloading}
            onClick={async () => {
              setDownloading(true);
              try {
                await downloadJson('/api/family?kind=export', 'silsilah.json');
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setDownloading(false);
              }
            }}
          >
            <Download size={18} />
            {t('Unduh salinan JSON')}
          </Button>
          <small>
            {t('Simpan file ini secara pribadi. Gunakan impor JSON untuk memulihkannya.')}
          </small>
        </Card>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <Card className="management-card">
        <h2>
          <Archive size={21} />
          {t('Anggota yang diarsipkan')}
        </h2>
        {archivedLoading ? (
          <Loading text={t('Memuat keluarga…')} />
        ) : archiveError ? (
          <div>
            <p className="error" role="alert">
              {archiveError}
            </p>
            <Button
              variant="outline"
              className="button secondary"
              onClick={() => setArchiveRetry((value) => value + 1)}
            >
              {t('Coba lagi')}
            </Button>
          </div>
        ) : !archived.length ? (
          <p>{t('Belum ada anggota yang diarsipkan.')}</p>
        ) : (
          archived.map((p) => (
            <div className="existing-link" key={p.id}>
              <span>
                <strong>{p.name}</strong>
                <small>{p.nickname}</small>
              </span>
              <Button
                variant="outline"
                className="button secondary"
                disabled={busy || !meta?.writable}
                aria-busy={busy}
                onClick={() => restore(p.id)}
              >
                <RefreshCw size={16} />
                {t('Pulihkan')}
              </Button>
            </div>
          ))
        )}
      </Card>
      <Card className="management-card">
        <h2>
          <BookOpen size={21} />
          {t('Riwayat perubahan')}
        </h2>
        <AuditLog revision={meta?.revision} filter />
      </Card>
    </section>
  );
}

function SharedLogin({
  enabled,
  writable,
  onRefresh,
  notify,
}: {
  enabled: boolean;
  writable: boolean;
  onRefresh: () => void;
  notify: (s: string) => void;
}) {
  const { t } = usePreferences();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function run(body: object, message: string, done: string) {
    if (!(await confirmAction(t(message)))) return;
    setBusy(true);
    setError('');
    try {
      await api('/api/access', { method: 'POST', body: JSON.stringify(body) });
      onRefresh();
      notify(t(done));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="management-card">
      <h2>
        <KeyRound size={21} />
        {t('Login keluarga bersama')}
      </h2>
      <p>
        {t(
          enabled
            ? 'Login keluarga bersama aktif. Setelah setiap anggota memiliki undangan perangkat, matikan agar tidak ada yang dapat mengaku sebagai orang lain.'
            : 'Login keluarga bersama dimatikan. Anggota masuk dengan akun pribadi, undangan perangkat, atau sidik jari.',
        )}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="invite-actions">
        <Button
          variant="outline"
          className="button secondary"
          disabled={!writable || busy}
          aria-busy={busy}
          onClick={() =>
            run(
              { action: 'shared-login', enabled: !enabled },
              enabled
                ? 'Matikan login keluarga bersama? Semua yang masuk dengan akun bersama akan keluar.'
                : 'Aktifkan kembali login keluarga bersama?',
              enabled ? 'Login keluarga bersama dimatikan.' : 'Login keluarga bersama diaktifkan.',
            )
          }
        >
          {t(enabled ? 'Matikan login bersama' : 'Aktifkan login bersama')}
        </Button>
        <Button
          variant="outline"
          className="button secondary danger"
          disabled={!writable || busy}
          onClick={() =>
            run(
              { action: 'revoke' },
              'Keluarkan semua anggota keluarga dari semua perangkat? Setiap perangkat pribadi harus diundang ulang.',
              'Semua sesi keluarga diakhiri.',
            )
          }
        >
          {t('Akhiri semua sesi keluarga')}
        </Button>
      </div>
    </Card>
  );
}
