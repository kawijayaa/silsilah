'use client';
import { useEffect, useRef, useState } from 'react';
import {
  modeFromWord,
  modeWord,
  openedFromWord,
  openedWord,
  RELATIONS_PAGE,
  upgradeAddress,
  viewAddress,
} from '@/lib/addresses';
import type { FamilyMeta } from '@/lib/family-meta';
import type { GraphResult, Summary } from '@/lib/types';
import { api } from '../shared';
import { hasDepth, toTreeMode, type Page, type TreeMode } from './types';

export type InitialTreeView = {
  mode?: string;
  depth?: number;
  branch?: string;
  /** Cards opened to show more relatives, as `up:<id>` or `down:<id>`. */
  open?: string[];
  /** On the relationship page, who is compared with the reference person. */
  compared?: string;
};
const DEFAULT_DEPTH = 2;
const metaUrl = (ref?: string | null, focus?: string | null) =>
  `/api/keluarga?jenis=info&acuan=${encodeURIComponent(ref || '')}&fokus=${encodeURIComponent(focus || '')}`;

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
    toTreeMode(initialView?.mode, {
      depth: !!initialView?.depth,
      branch: !!initialView?.branch,
    }),
  );
  const [depth, setDepth] = useState(
    initialView?.mode ? (initialView.depth ?? DEFAULT_DEPTH) : initialView?.depth || DEFAULT_DEPTH,
  );
  const [branchId, setBranchId] = useState(initialView?.branch || '');
  const [opened, setOpened] = useState<string[]>(initialView?.open || []);
  const [compared, setCompared] = useState(initialView?.compared || '');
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
    if (person.id !== focus?.id) setOpened([]);
    if (branchId && !person.branchIds?.includes(branchId)) setBranchId('');
    recenter();
  };

  // Keep the visible view in the URL so Back undoes navigation and links can be
  // shared. The entry the page opened with keeps its URL and stores its view in
  // the history state instead.
  const query = viewAddress({
    relations: page === 'relations',
    compared,
    focus: focus?.id,
    reference: reference?.id,
    // "My family" is where the tree opens, so it needs no parameters of its own.
    mode: mode === 'family' ? undefined : mode,
    depth: hasDepth(mode) ? depth : undefined,
    branch: branchId,
    opened,
  }).toString();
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
      const address = new URLSearchParams(search);
      const next = upgradeAddress(address) || address;
      try {
        const meta = await api<FamilyMeta>(metaUrl(next.get('acuan'), next.get('fokus')));
        if (current !== latest) return;
        const nextReference = meta.referencePerson || meta.startingPerson;
        const nextFocus = meta.focusPerson || nextReference;
        const nextMode = toTreeMode(modeFromWord(next.get('tampilan')), {
          depth: next.has('generasi'),
          branch: next.has('cabang'),
        });
        const nextOpened = next.getAll('buka').map(openedFromWord);
        const nextDepth = next.has('generasi')
          ? Math.max(0, Math.min(6, Number(next.get('generasi')) || 0))
          : DEFAULT_DEPTH;
        const nextBranch = next.get('cabang') || '';
        const nextPage = next.get('halaman') === RELATIONS_PAGE ? 'relations' : 'tree';
        const nextCompared = (nextPage === 'relations' && next.get('dengan')) || '';
        // Record the restored view so the URL effect does not add a new entry.
        lastQuery.current = viewAddress({
          relations: nextPage === 'relations',
          compared: nextCompared,
          focus: nextFocus?.id,
          reference: nextReference?.id,
          mode: nextMode === 'family' ? undefined : nextMode,
          depth: hasDepth(nextMode) ? nextDepth : undefined,
          branch: nextBranch,
          opened: nextOpened,
        }).toString();
        setReference(nextReference);
        setFocus(nextFocus);
        setMode(nextMode);
        setDepth(nextDepth);
        setBranchId(nextBranch);
        setOpened(nextOpened);
        setCompared(nextCompared);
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

  // The list and the whole tree show the same members.
  const wholeTree = mode === 'all' || mode === 'list';
  const graphMode = wholeTree ? 'all' : mode;
  useEffect(() => {
    if (!enabled || !ready) return;
    const controller = new AbortController();
    setBusy(true);
    setError('');
    const search = new URLSearchParams({
      fokus: focus?.id || '',
      acuan: reference?.id || '',
      tampilan: modeWord(graphMode),
      generasi: String(depth),
      cabang: branchId,
    });
    for (const key of opened) search.append('buka', openedWord(key));
    for (const id of path) search.append('jalur', id);
    api<GraphResult>(`/api/keluarga?${search}`, { signal: controller.signal })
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
    hasDepth(mode) ? depth : 0,
    opened.join('\n'),
    reference?.id,
    graphMode,
    branchId,
    revision,
  ]);

  return {
    reference,
    focus,
    mode,
    depth,
    branchId,
    opened,
    compared,
    path,
    centerRequest,
    graph,
    busy,
    error,
    clearError: () => setError(''),
    showPerson,
    /** Ask how someone is related to the reference person; '' starts a new question. */
    compare: setCompared,
    makeReference: (person: Summary) => {
      setReference(person);
      showPerson(person);
    },
    showPath: (from: Summary, ids: string[]) => {
      setReference(from);
      setFocus(from);
      setBranchId('');
      setOpened([]);
      if (mode === 'list') setMode('family');
      recenter();
      setPath(ids);
    },
    changeMode: (next: TreeMode) => {
      setMode(next);
      setOpened([]);
      // The one-branch view picks a branch by itself; do not keep it as a filter.
      if (next === 'family' || mode === 'branch') setBranchId('');
      if (next === 'branch' && (mode === 'family' || !branchId))
        setBranchId(focus?.branchIds?.[0] || '');
      recenter();
    },
    changeDepth: (next: number) => {
      setDepth(next);
      recenter();
    },
    changeBranch: (id: string, startingPerson?: Summary | null) => {
      setBranchId(id);
      setOpened([]);
      if (startingPerson && !focus?.branchIds?.includes(id)) setFocus(startingPerson);
      recenter();
    },
    /** Show or hide the relatives behind one card, without moving the view. */
    toggleOpen: (key: string) =>
      setOpened((keys) =>
        keys.includes(key) ? keys.filter((item) => item !== key) : [...keys, key],
      ),
    closeAll: () => {
      setOpened([]);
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
