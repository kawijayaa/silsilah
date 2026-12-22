'use client';
import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  ArrowLeft,
  Focus,
  Info,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Shrink,
  TreePine,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { FamilyMeta } from '@/lib/family-meta';
import { formatFamilyName } from '@/lib/i18n';
import { expandableMode } from '@/lib/tree-view';
import type { ManageSection } from '@/lib/manage-sections';
import type { Person, Role, Summary } from '@/lib/types';
import { MemberAccount } from './AccountManager';
import FamilyList from './family/FamilyList';
import HelpDialog from './family/HelpDialog';
import LinkEditor from './family/LinkEditor';
import ProfilePanel from './family/ProfilePanel';
import RelationLookup from './family/RelationLookup';
import ReviewNotice from './family/ReviewNotice';
import Sidebar from './family/Sidebar';
import ToastMessage from './family/ToastMessage';
import TreeToolbar from './family/TreeToolbar';
import { ownUrlPage, isNarrowMode, type Page, type Profile, type Toast } from './family/types';
import { useTreeView, type InitialTreeView } from './family/useTreeView';
import ManagePage from './ManagePage';
import MemberEditor, { type QuickAdd } from './MemberEditor';
import AccessNotice from './AccessNotice';
import MyAccess from './MyAccess';
import MemberProposals from './MemberProposals';
import { usePreferences } from './Preferences';
import ProfileRequests from './ProfileRequests';
import { confirmDiscard } from './progress';
import RelativeFinder from './RelativeFinder';
import { api, Avatar, GraphLoading, Modal, PersonPicker } from './shared';

const FamilyGraph = dynamic(() => import('./FamilyGraph'), {
  ssr: false,
  loading: () => (
    <div className="graph-area">
      <GraphLoading text="Menyiapkan silsilah…" />
    </div>
  ),
});
const shortName = (person: Summary) => person.nickname || person.name.split(' ')[0];
const pageUrls: Record<Page, string> = {
  tree: '/',
  relations: '/?tool=relations',
  manage: '/kelola',
  requests: '/permintaan',
  proposals: '/usulan',
  account: '/akun',
};
const pageTitles: Record<Page, string> = {
  tree: 'Silsilah keluarga',
  relations: 'Cari hubungan',
  manage: 'Kelola keluarga',
  requests: 'Permintaan',
  proposals: 'Permintaan saya',
  account: 'Akun saya',
};
/** What is open above the page. Only one editor is open at a time. */
type Editor =
  | {
      kind: 'member';
      person: Person | null;
      quickAdd?: QuickAdd;
      suggest?: boolean;
      contactsHidden?: boolean;
    }
  | { kind: 'link'; person: Person; other?: Summary }
  | { kind: 'account'; person: Person };

export default function FamilyApp({
  ownPersonId,
  memberIds,
  role,
  username,
  defaultPerson,
  initialTarget,
  initialReference,
  initialView,
  initialMeta,
  initialPage = 'tree',
  manageSection = '',
  requestId,
  proposalRelative,
}: {
  proposalRelative?: Summary;
  manageSection?: ManageSection;
  initialMeta?: FamilyMeta;
  initialPage?: Page;
  requestId?: string;
  ownPersonId?: string;
  memberIds?: string[] | null;
  role: Role;
  username: string;
  defaultPerson?: Summary;
  initialTarget?: Summary;
  initialReference?: Summary;
  initialView?: InitialTreeView;
}) {
  const { t, locale } = usePreferences();
  const hasTree = !ownUrlPage(initialPage);
  const [page, setPage] = useState<Page>(initialPage);
  const [meta, setMeta] = useState<FamilyMeta | null>(initialMeta || null);
  const [revision, setRevision] = useState(0);
  const [pendingRequests, setPendingRequests] = useState(initialMeta?.pendingRequests || 0);
  const [selected, setSelected] = useState<string | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [actionError, setActionError] = useState('');
  const [refPicker, setRefPicker] = useState(false);
  const [help, setHelp] = useState(false);
  const [menu, setMenu] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [relationTool, setRelationTool] = useState<'pair' | 'group'>('pair');

  const select = (id: string | null) => {
    setActionError('');
    setSelected(id);
  };
  const refresh = () => {
    setActionError('');
    setRevision((r) => r + 1);
  };
  const notify = useCallback((text: string, undo?: () => void) => setToast({ text, undo }), []);
  const firstPerson = defaultPerson || initialMeta?.startingPerson || null;
  const view = useTreeView({
    enabled: hasTree,
    page,
    setPage,
    revision,
    initialMeta,
    initialReference: initialReference || firstPerson,
    initialFocus: initialTarget || firstPerson,
    initialView,
    onMeta: (next) => {
      setMeta(next);
      setPendingRequests(next.pendingRequests);
    },
    onRestore: () => select(null),
  });
  const { reference, graph } = view;

  useEffect(() => {
    // Rotates a personal device's session token; a no-op for password sessions.
    void fetch('/api/auth/renew', { method: 'POST' }).catch(() => {});
  }, []);
  const loadPending = useCallback(
    () =>
      api<{ pending: number }>('/api/profile-requests?summary=1', { silent: true })
        .then((r) => setPendingRequests(r.pending))
        .catch(() => {}),
    [],
  );
  useEffect(() => {
    if (role !== 'admin') return;
    const timer = setInterval(loadPending, 30000);
    window.addEventListener('focus', loadPending);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', loadPending);
    };
  }, [role, loadPending]);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)');
    const update = () => setMobile(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (!toast) return;
    // Leave an undoable action on screen a little longer.
    const timer = setTimeout(() => setToast(null), toast.undo ? 8000 : 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  const navigate = async (next: Page) => {
    const fullNavigation = ownUrlPage(next) || !hasTree;
    if (!(await confirmDiscard(fullNavigation))) return;
    if (fullNavigation) {
      window.location.href = pageUrls[next];
      return;
    }
    setPage(next);
    setMenu(false);
    select(null);
  };
  const showInTree = async (person: Summary) => {
    if (!(await confirmDiscard(!hasTree))) return;
    if (!hasTree) {
      window.location.href = `/?target=${encodeURIComponent(person.id)}`;
      return;
    }
    view.showPerson(person);
    // Asked for the tree, so leave the list.
    if (view.mode === 'list') view.changeMode('family');
    setPage('tree');
    select(null);
  };
  const makeReference = async (person: Summary) => {
    if (!(await confirmDiscard())) return;
    view.makeReference(person);
    select(null);
    setRefPicker(false);
    notify(t(`${person.name} menjadi orang acuan.`));
  };
  async function logout() {
    if (!(await confirmDiscard(true))) return;
    try {
      await api('/api/auth', { method: 'DELETE' });
      window.location.href = '/masuk';
    } catch (e) {
      setActionError((e as Error).message);
    }
  }
  const setArchived = (id: string, archived: boolean) =>
    api('/api/people', {
      method: 'POST',
      body: JSON.stringify({ action: archived ? 'archive' : 'restore', id }),
    });
  async function archive(person: Person) {
    setActionError('');
    try {
      await setArchived(person.id, true);
      const start = meta?.startingPerson;
      view.leave(person.id, start && start.id !== person.id ? start : null);
      select(null);
      refresh();
      notify(t('Anggota diarsipkan.'), async () => {
        try {
          await setArchived(person.id, false);
          refresh();
          select(person.id);
          notify(t('Anggota dipulihkan.'));
        } catch (e) {
          setActionError((e as Error).message);
        }
      });
    } catch (e) {
      setActionError((e as Error).message);
    }
  }
  async function linkDropped(from: string, to: string) {
    setActionError('');
    try {
      const { person } = await api<Profile>(
        `/api/family?kind=profile&id=${encodeURIComponent(from)}`,
      );
      setEditor({ kind: 'link', person, other: graph?.people.find((p) => p.id === to) });
    } catch (e) {
      setActionError((e as Error).message);
    }
  }
  const pageError = actionError || view.error;
  const profileOpen = !!selected && !editor;
  const addMember = () => setEditor({ kind: 'member', person: null });

  return (
    <div className={`app-shell graph-workspace ${sidebarHidden ? 'sidebar-hidden' : ''}`}>
      <Sidebar
        role={role}
        username={username}
        page={page}
        pendingRequests={pendingRequests}
        open={menu}
        hidden={mobile ? !menu : sidebarHidden}
        onNavigate={navigate}
        onClose={() => setMenu(false)}
        onHelp={() => setHelp(true)}
        onLogout={logout}
      />
      <div className={`app-main ${hasTree ? '' : 'management-page'}`}>
        <header className="workspace-header">
          <Button
            size="icon"
            variant="ghost"
            className="sidebar-toggle"
            aria-label={t(sidebarHidden ? 'Tampilkan navigasi' : 'Sembunyikan navigasi')}
            aria-expanded={!sidebarHidden}
            onClick={() => setSidebarHidden((value) => !value)}
          >
            {sidebarHidden ? (
              <>
                <TreePine size={25} aria-hidden="true" />
                <span className="collapsed-brand" aria-hidden="true">
                  silsilah
                </span>
                <PanelLeftOpen size={20} aria-hidden="true" />
              </>
            ) : (
              <PanelLeftClose size={23} />
            )}
          </Button>
          <div className="workspace-title">
            <Button
              size="icon"
              variant="ghost"
              className="mobile-menu"
              aria-label={t('Buka navigasi')}
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              <Menu size={23} />
            </Button>
            <div>
              <h1>{t(requestId ? 'Detail permintaan' : pageTitles[page])}</h1>
              {hasTree && (
                <span>
                  {meta?.count ?? '…'} {t('anggota tercatat')}
                </span>
              )}
            </div>
          </div>
          <div className="workspace-search">
            <PersonPicker
              onSelect={(person) => {
                view.showPerson(person);
                select(person.id);
              }}
            />
          </div>
          {role === 'admin' && (
            <Button
              className="add-button"
              aria-label={t('Tambah anggota')}
              disabled={meta?.writable === false}
              onClick={addMember}
            >
              <Plus size={19} />
              <span>{t('Tambah anggota')}</span>
            </Button>
          )}
        </header>
        {/* Not urgent: wait for the tree so this request never delays it. */}
        {role === 'family' && graph && <ReviewNotice revision={revision} onProfile={select} />}
        {pageError && !profileOpen && (
          <div className="page-error" role="alert">
            {pageError}
            <Button
              size="text"
              variant="link"

              onClick={() => {
                view.clearError();
                refresh();
              }}
            >
              {t('Coba lagi')}
            </Button>
          </div>
        )}
        {role === 'family' && page !== 'account' && <AccessNotice />}
        <div className="workspace-content">
          {hasTree ? (
            <section className="tree-section">
              <TreeToolbar
                view={view}
                branches={meta?.branches || []}
                mobile={mobile}
                onPickReference={() => setRefPicker(true)}
              />
              <div className="tree-info">
                <span role="status">
                  {view.mode === 'family' && view.focus && (
                    <strong>{`${formatFamilyName(shortName(view.focus), locale)} · `}</strong>
                  )}
                  {graph
                    ? t(`${graph.shown} dari ${graph.count} anggota ditampilkan`)
                    : t('Memuat silsilah…')}
                  {graph && view.busy && t(' · Memuat…')}
                </span>
                {view.opened.length > 0 && (
                  <Button size="text" variant="link" onClick={view.closeAll}>
                    <Shrink size={15} />
                    {t('Ringkas lagi')}
                  </Button>
                )}
                {reference && (
                  <Button
                    size="text"
                    variant="link"

                    onClick={() => view.showPerson(reference)}
                  >
                    <Focus size={15} />
                    {t('Kembali ke acuan')}
                  </Button>
                )}
              </div>
              {graph?.people.length && view.mode === 'list' ? (
                <FamilyList
                  graph={graph}
                  reference={reference?.id || ''}
                  focus={view.focus?.id || ''}
                  centerRequest={view.centerRequest}
                  selected={selected}
                  onSelect={select}
                />
              ) : graph?.people.length ? (
                <FamilyGraph
                  graph={graph}
                  loading={view.busy}
                  reference={reference?.id || ''}
                  focus={view.focus?.id || ''}
                  centerRequest={view.centerRequest}
                  fitFamily={view.mode === 'family' || isNarrowMode(view.mode)}
                  opened={view.opened}
                  onToggle={expandableMode(view.mode) ? view.toggleOpen : undefined}
                  selected={selected}
                  path={view.path}
                  onSelect={select}
                  onLink={role === 'admin' ? linkDropped : undefined}
                />
              ) : graph ? (
                <div className="empty-state graph-empty">
                  <h2>{t('Belum ada anggota')}</h2>
                  {role === 'admin' && (
                    <Button disabled={!meta?.writable} onClick={addMember}>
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
          ) : (
            <main className="management-content">
              {page === 'manage' && role === 'admin' && (
                <ManagePage
                  meta={meta}
                  initialSection={manageSection}
                  onRefresh={refresh}
                  notify={notify}
                />
              )}
              {page === 'account' && role === 'family' && <MyAccess />}
              {page === 'proposals' && role === 'family' && (
                <MemberProposals
                  relative={proposalRelative}
                  writable={meta?.writable !== false}
                  linked={!!memberIds?.length}
                />
              )}
              {page === 'requests' && role === 'admin' && (
                <>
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
                        {t('Semua permintaan')}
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
                      loadPending();
                    }}
                  />
                </>
              )}
            </main>
          )}
          {page === 'relations' && (
            <aside className="workspace-panel" aria-label={t('Cari hubungan')}>
              <header className="tool-panel-heading">
                <div className="segmented" role="group" aria-label={t('Jenis pencarian')}>
                  {(
                    [
                      ['pair', 'Dua anggota'],
                      ['group', 'Cari kerabat'],
                    ] as const
                  ).map(([id, label]) => (
                    <Button
                      variant="bare"
                      key={id}
                      className={relationTool === id ? 'active' : ''}
                      aria-pressed={relationTool === id}
                      onClick={() => setRelationTool(id)}
                    >
                      {t(label)}
                    </Button>
                  ))}
                </div>
                <Button
                  size="icon"
                  variant="ghost"

                  aria-label={t('Tutup panel')}
                  onClick={async () => {
                    if (await confirmDiscard()) setPage('tree');
                  }}
                >
                  <X size={22} />
                </Button>
              </header>
              {relationTool === 'group' ? (
                reference && (
                  <RelativeFinder reference={reference} onProfile={select} onTree={showInTree} />
                )
              ) : (
                <RelationLookup
                  reference={reference}
                  onProfile={select}
                  onPath={(result) => {
                    view.showPath(result.a, result.path);
                    setPage('tree');
                  }}
                />
              )}
            </aside>
          )}
        </div>
      </div>
      {profileOpen && (
        <ProfilePanel
          id={selected}
          reference={reference}
          revision={revision}
          meta={meta}
          role={role}
          ownPersonId={ownPersonId}
          memberIds={memberIds}
          toast={toast}
          error={actionError}
          onToastClose={() => setToast(null)}
          onClose={() => select(null)}
          onSelect={select}
          onShowInTree={showInTree}
          onUseReference={makeReference}
          onEdit={(person) => setEditor({ kind: 'member', person })}
          onSuggest={(person, contactsHidden) =>
            setEditor({ kind: 'member', person, suggest: true, contactsHidden })
          }
          onQuickAdd={(quickAdd) => setEditor({ kind: 'member', person: null, quickAdd })}
          onLink={(person) => setEditor({ kind: 'link', person })}
          onCreateAccount={(person) => setEditor({ kind: 'account', person })}
          onArchive={archive}
        />
      )}
      {refPicker && (
        <Modal title={t('Pilih orang acuan')} onClose={() => setRefPicker(false)}>
          <p className="modal-description">
            {t('Sebutan hubungan pada setiap kartu dihitung terhadap orang ini.')}
          </p>
          <PersonPicker autoFocus onSelect={makeReference} />
          {reference && (
            <div className="selected-reference">
              <Avatar person={reference} />
              <span>
                <small>{t('Acuan saat ini')}</small>
                <strong>{reference.name}</strong>
              </span>
            </div>
          )}
        </Modal>
      )}
      {help && <HelpDialog onClose={() => setHelp(false)} />}
      {editor?.kind === 'member' && (
        <MemberEditor
          person={editor.person}
          quickAdd={editor.quickAdd}
          requestMode={role === 'family'}
          suggest={editor.suggest}
          contactsHidden={editor.contactsHidden}
          onAdded={editor.quickAdd && refresh}
          onExisting={(id) => {
            setEditor(null);
            select(id);
          }}
          onClose={() => setEditor(null)}
          onSaved={(id, status) => {
            setEditor(null);
            refresh();
            // Stay with the relative so adding several children needs no way back.
            select(editor.quickAdd?.of.id || id);
            notify(
              t(
                role === 'family'
                  ? status === 'approved'
                    ? 'Perubahan langsung diterapkan.'
                    : 'Permintaan dikirim untuk ditinjau.'
                  : editor.person
                    ? 'Profil diperbarui.'
                    : 'Anggota baru ditambahkan.',
              ),
            );
          }}
        />
      )}
      {editor?.kind === 'account' && (
        <MemberAccount
          person={editor.person}
          writable={!!meta?.writable}
          notify={notify}
          onClose={() => setEditor(null)}
        />
      )}
      {editor?.kind === 'link' && (
        <LinkEditor
          person={editor.person}
          initialOther={editor.other}
          onClose={() => setEditor(null)}
          onSaved={() => {
            refresh();
            notify(t('Hubungan diperbarui.'));
          }}
        />
      )}
      {toast && !profileOpen && !editor && (
        <ToastMessage className="toast" toast={toast} onClose={() => setToast(null)} />
      )}
    </div>
  );
}
