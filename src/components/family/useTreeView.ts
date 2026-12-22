'use client';
import { useEffect, useRef, useState } from 'react';
import type { FamilyMeta } from '@/lib/family-meta';
import type { GraphResult, Summary } from '@/lib/types';
import { api } from '../shared';
import { toTreeMode, type Page, type TreeMode } from './types';

export type InitialTreeView = { mode?: string; depth?: number; branch?: string };
const DEFAULT_DEPTH = 2;
const metaUrl = (ref?: string | null, focus?: string | null) =>
  `/api/family?kind=meta&ref=${encodeURIComponent(ref || '')}&focus=${encodeURIComponent(focus || '')}`;

/** The tree's view (who, which mode, how deep), its URL and the graph it shows. */
export function useTreeView({
  enabled,
  page,
  setPage,
  revision,
  initialMeta,
  initialReference,
  initialFocus,
  initialView,
  onMeta,
  onRestore,
}: {
  /** False on pages with their own URL, which show no graph. */
  enabled: boolean;
  page: Page;
  setPage: (page: Page) => void;
  revision: number;
  initialMeta?: FamilyMeta;
  initialReference: Summary | null;
  initialFocus: Summary | null;
  initialView?: InitialTreeView;
  onMeta: (meta: FamilyMeta) => void;
  onRestore: () => void;
}) {
  const [reference, setReference] = useState(initialReference);
  const [focus, setFocus] = useState(initialFocus);
  const [mode, setMode] = useState<TreeMode>(() =>
    initialView?.mode ? toTreeMode(initialView.mode) : initialView?.depth ? 'nearby' : 'all',
  );
  const [depth, setDepth] = useState(
    initialView?.mode ? (initialView.depth ?? DEFAULT_DEPTH) : initialView?.depth || DEFAULT_DEPTH,
  );
  const [branchId, setBranchId] = useState(initialView?.branch || '');
  const [path, setPath] = useState<string[]>([]);
  const [centerRequest, setCenterRequest] = useState(0);
  const [graph, setGraph] = useState<GraphResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(!!initialMeta);

  const recenter = () => {
    setPath([]);
    setCenterRequest((n) => n + 1);
  };
  /** Centre the tree on a person, leaving a branch filter that would hide them. */
  const showPerson = (person: Summary) => {
    setFocus(person);
    if (branchId && !person.branchIds?.includes(branchId)) setBranchId('');
    recenter();
  };

  // Keep the visible view in the URL so Back undoes navigation and links can be
  // shared. The entry the page opened with keeps its URL and stores its view in
  // the history state instead.
  const params = new URLSearchParams();
  if (page === 'relations') params.set('tool', 'relations');
  if (focus) params.set('target', focus.id);
  if (reference) params.set('ref', reference.id);
  if (mode !== 'all') {
    params.set('mode', mode);
    params.set('depth', String(depth));
  }
  if (branchId) params.set('branch', branchId);
  const query = params.toString();
  const lastQuery = useRef<string | null>(null);
  useEffect(() => {
    if (!enabled || query === lastQuery.current) return;
    const first = lastQuery.current === null;
    lastQuery.current = query;
    if (first) window.history.replaceState({ ...window.history.state, silsilahView: query }, '');
    else window.history.pushState(null, '', `/?${query}`);
  }, [query]);
  useEffect(() => {
    if (!enabled) return;
    let latest = 0;
    const restore = async (event: PopStateEvent) => {
      const current = ++latest;
      const search =
        (event.state as { silsilahView?: string } | null)?.silsilahView ??
        window.location.search.slice(1);
      const next = new URLSearchParams(search);
      try {
        const meta = await api<FamilyMeta>(metaUrl(next.get('ref'), next.get('target')));
        if (current !== latest) return;
        const nextReference = meta.referencePerson || meta.startingPerson;
        const nextFocus = meta.focusPerson || nextReference;
        const nextMode = toTreeMode(next.get('mode'));
        const nextDepth = next.has('depth')
          ? Math.max(0, Math.min(6, Number(next.get('depth')) || 0))
          : DEFAULT_DEPTH;
        const nextBranch = next.get('branch') || '';
        const nextPage = next.get('tool') === 'relations' ? 'relations' : 'tree';
        // Record the restored view so the URL effect does not add a new entry.
        const restored = new URLSearchParams();
        if (nextPage === 'relations') restored.set('tool', 'relations');
        if (nextFocus) restored.set('target', nextFocus.id);
        if (nextReference) restored.set('ref', nextReference.id);
        if (nextMode !== 'all') {
          restored.set('mode', nextMode);
          restored.set('depth', String(nextDepth));
        }
        if (nextBranch) restored.set('branch', nextBranch);
        lastQuery.current = restored.toString();
        setReference(nextReference);
        setFocus(nextFocus);
        setMode(nextMode);
        setDepth(nextDepth);
        setBranchId(nextBranch);
        setPage(nextPage);
        recenter();
        onRestore();
      } catch (e) {
        if (current === latest) setError((e as Error).message);
      }
    };
    window.addEventListener('popstate', restore);
    return () => {
      latest = -1;
      window.removeEventListener('popstate', restore);
    };
  }, []);

  useEffect(() => {
    if (revision === 0 && initialMeta) return;
    const controller = new AbortController();
    const referenceId = reference?.id,
      focusId = focus?.id;
    api<FamilyMeta>(metaUrl(referenceId, focusId), { signal: controller.signal })
      .then((meta) => {
        if (controller.signal.aborted) return;
        onMeta(meta);
        setReady(true);
        setBranchId((current) =>
          meta.branches.some((branch) => branch.id === current) ? current : '',
        );
        // Skip a person the user has changed while this was loading.
        setReference((current) =>
          current?.id === referenceId ? meta.referencePerson || meta.startingPerson : current,
        );
        setFocus((current) =>
          current?.id === focusId ? meta.focusPerson || meta.startingPerson : current,
        );
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [revision]);

  const wholeTree = mode === 'all';
  useEffect(() => {
    if (!enabled || !ready) return;
    const controller = new AbortController();
    setBusy(true);
    setError('');
    const search = new URLSearchParams({
      focus: focus?.id || '',
      ref: reference?.id || '',
      mode,
      depth: String(depth),
      branch: branchId,
    });
    for (const id of path) search.append('p', id);
    api<GraphResult>(`/api/family?${search}`, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        setGraph(result);
        setBusy(false);
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        setError(e.message);
        setBusy(false);
      });
    return () => controller.abort();
  }, [
    ready,
    // The whole tree only moves its viewport when the focus or path changes.
    wholeTree ? '' : focus?.id,
    wholeTree ? '' : path.join(','),
    wholeTree ? 0 : depth,
    reference?.id,
    mode,
    branchId,
    revision,
  ]);

  return {
    reference,
    focus,
    mode,
    depth,
    branchId,
    path,
    centerRequest,
    graph,
    busy,
    error,
    clearError: () => setError(''),
    showPerson,
    makeReference: (person: Summary) => {
      setReference(person);
      showPerson(person);
    },
    showPath: (from: Summary, ids: string[]) => {
      setReference(from);
      setFocus(from);
      setBranchId('');
      recenter();
      setPath(ids);
    },
    changeMode: (next: TreeMode) => {
      setMode(next);
      recenter();
    },
    changeDepth: (next: number) => {
      setDepth(next);
      recenter();
    },
    changeBranch: (id: string, startingPerson?: Summary | null) => {
      setBranchId(id);
      if (startingPerson && !focus?.branchIds?.includes(id)) setFocus(startingPerson);
      recenter();
    },
    /** Stop pointing at someone who left the tree. */
    leave: (id: string, fallback: Summary | null) => {
      if (reference?.id === id) setReference(fallback);
      if (focus?.id === id) setFocus(fallback);
    },
  };
}
export type TreeView = ReturnType<typeof useTreeView>;
