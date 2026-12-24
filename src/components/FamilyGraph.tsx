'use client';
import { memberAge } from '@/lib/dates';
import { namedRelationshipLabel } from '@/lib/i18n';
import { graphFamily } from '@/lib/graph-family';
import { parentRoutes, roundedPath, type ParentRoute } from '@/lib/parent-routes';
import { lateralLanes } from '@/lib/graph-lanes';
import { drawnTree } from '@/lib/shorten-lines';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { usePreferences } from './Preferences';
import { Fragment, memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  BaseEdge,
  type EdgeProps,
  ReactFlow,
  Background,
  BackgroundVariant,
  Handle,
  Position,
  useReactFlow,
  ReactFlowProvider,
  useNodesState,
  useStore,
  type NodeProps,
  type Node,
  type Edge,
  type Viewport,
  MiniMap,
  getViewportForBounds,
  Panel,
} from '@xyflow/react';
import {
  layoutFullTree,
  birthDateKey,
  CARD_WIDTH,
  CARD_HEIGHT,
  type Point,
} from '@/lib/graph-layout';
import { ChevronDown, ChevronUp, Copy, Maximize, Minus, Plus } from 'lucide-react';
import GraphOptions from './family/GraphOptions';
import { graphViewSvg, svgToPng } from './graph-export';
import type { GraphResult, GraphPerson } from '@/lib/types';
import { Avatar, GraphLoading } from './shared';
import '@xyflow/react/dist/style.css';
type CardData = GraphPerson &
  Record<string, unknown> & {
    reference: boolean;
    highlighted: boolean;
    selected: boolean;
    /** Relatives added from this card, so they can be put away again. */
    openedUp: boolean;
    openedDown: boolean;
    /** Some children are already drawn, so hidden ones are "more". */
    hasChildren: boolean;
    /** The other card showing the same person. */
    twin?: string;
    open: (id: string) => void;
    toggle?: (key: string) => void;
    jump: (nodeId: string) => void;
    startLink?: (event: React.PointerEvent, id: string) => void;
  };
const shortName = (person: { name: string; nickname: string; nicknames?: string[] }) =>
  person.nickname || person.nicknames?.[0] || person.name.split(' ')[0];
/** Opens or closes the relatives on one side of a card. */
function MoreRelatives({ data, side }: { data: CardData; side: 'up' | 'down' }) {
  const { t } = usePreferences();
  const { hidden, toggle } = data;
  if (!toggle) return null;
  const name = shortName(data);
  const opened = side === 'up' ? data.openedUp : data.openedDown;
  const children = hidden?.children || 0;
  let label = '',
    description = '';
  if (opened) {
    label = t('Tutup');
    description = t(side === 'up' ? `Tutup orang tua ${name}` : `Tutup keluarga ${name}`);
  } else if (side === 'up') {
    if (!hidden?.parents) return null;
    label = t(`Orang tua ${name}`);
    description = t(`Tampilkan orang tua ${name}`);
  } else {
    if (!children && !hidden?.partners) return null;
    label = !children
      ? t('Pasangan')
      : hidden?.partners
        ? t(`Pasangan & ${children} anak`)
        : t(data.hasChildren ? `${children} anak lagi` : `${children} anak`);
    description = `${label}: ${name}`;
  }
  const Icon = opened ? Minus : side === 'up' ? ChevronUp : ChevronDown;
  return (
    <button
      type="button"
      className={`more-relatives ${side} nopan nodrag`}
      aria-label={description}
      aria-expanded={opened}
      title={description}
      onClick={(event) => {
        event.stopPropagation();
        toggle(`${side}:${data.id}`);
      }}
    >
      <span>
        <Icon size={16} aria-hidden="true" />
        <span>{label}</span>
      </span>
    </button>
  );
}
const MemberCard = memo(function MemberCard({ data }: NodeProps<Node<CardData>>) {
  const { t, kin } = usePreferences();
  const age = memberAge(data.dob, data.deceased, data.dod);
  const years = age && (age.min === age.max ? `${age.min}` : `${age.min}–${age.max}`);
  const late = data.deceased && (data.gender === 'female' ? 'Almh.' : 'Alm.');
  const relationName = namedRelationshipLabel(data.generation);
  const person = data.repeatOf || data.id;
  const nickname = data.nickname || data.nicknames?.[0];

  return (
    <>
      <div
        onPointerDown={(event) => data.startLink?.(event, data.id)}
        onMouseDownCapture={(event) => {
          if (data.startLink) event.stopPropagation();
        }}
        role="button"
        tabIndex={0}
        aria-label={
          t(`Buka profil ${data.name}`) +
          (data.repeatOf ? ` (${t('Juga tampil di tempat lain')})` : '')
        }
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            data.open(person);
          }
        }}
        className={`member-card ${data.deceased ? 'deceased' : ''} ${data.startLink ? 'relation-draggable' : ''} ${data.reference ? 'reference' : ''} ${data.highlighted ? 'highlighted' : ''} ${data.selected ? 'selected' : ''} ${data.repeatOf ? 'repeated' : ''}`}
      >
        <Handle id="parent-in" type="target" position={Position.Top} />
        {[Position.Left, Position.Right].map((side) => (
          <Fragment key={side}>
            <Handle id={`partner-${side}-in`} type="target" position={side} />
            <Handle id={`partner-${side}-out`} type="source" position={side} />
          </Fragment>
        ))}
        <div className="member-top">
          <Avatar person={data.repeatOf ? { ...data, id: person } : data} />
          {relationName && (
            <Badge
              variant="secondary"
              title={kin(relationName, data)}
              className={`level-badge ${data.level === 0 ? 'same' : ''}`}
            >
              {kin(relationName, data)}
            </Badge>
          )}
        </div>
        <div className={`member-identity ${nickname ? 'with-nickname' : ''}`}>
          <strong title={data.name}>{data.name}</strong>
          {nickname && <span>{nickname}</span>}
        </div>
        {!data.repeatOf && (
          <div className="member-bottom">
            <span>
              {data.dob
                ? (data.dobApprox ? '±' : '') + data.dob.slice(0, 4)
                : data.deceased && data.dod
                  ? '…'
                  : t('Tahun belum dicatat')}
              {data.deceased && data.dod ? ` – ${data.dod.slice(0, 4)}` : ''}
              {/* On the second line: the years already fill the first. */}
              {(age || late) && (
                <small className="member-age">
                  {t([late, years && `${years} tahun`].filter(Boolean).join(' · '))}
                </small>
              )}
            </span>
          </div>
        )}
        <Handle id="parent-out" type="source" position={Position.Bottom} />
      </div>
      {!data.repeatOf && (
        <>
          <MoreRelatives data={data} side="up" />
          <MoreRelatives data={data} side="down" />
        </>
      )}
      {data.twin && (
        <button
          type="button"
          className={`repeat-marker ${data.repeatOf ? 'inside' : ''} nopan nodrag`}
          title={t(`Lihat kartu ${data.name} yang lain`)}
          onClick={(event) => {
            event.stopPropagation();
            data.jump(data.twin!);
          }}
        >
          <Copy size={16} aria-hidden="true" />
          <span>{t('Juga tampil di tempat lain')}</span>
        </button>
      )}
    </>
  );
});
const nodeTypes = { member: MemberCard };
/** A per-device on/off preference; storage can be unavailable. */
function useStoredFlag(key: string, initial: boolean) {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    try {
      const stored = localStorage.getItem(key);
      if (stored === 'on' || stored === 'off') setValue(stored === 'on');
    } catch {}
  }, [key]);
  const toggle = () =>
    setValue((current) => {
      try {
        localStorage.setItem(key, current ? 'off' : 'on');
      } catch {}
      return !current;
    });
  return [value, toggle] as const;
}
function ParentEdge(props: EdgeProps) {
  const route = props.data?.route as ParentRoute | undefined;
  // Drawn from the plan rather than from the handles, which sit half a pixel off it.
  if (!route) return null;
  const { points, centerY } = route;
  const [turn, arrival] = points.slice(-3);
  return (
    <BaseEdge
      id={props.id}
      path={roundedPath(points)}
      style={props.style}
      markerEnd={props.markerEnd}
      markerStart={props.markerStart}
      label={props.label}
      labelStyle={props.labelStyle}
      labelX={(turn.x + arrival.x) / 2}
      labelY={centerY}
    />
  );
}
function PartnerEdge(props: EdgeProps) {
  if (props.data?.route) return <ParentEdge {...props} />;
  const routeY = props.data?.routeY as number | undefined;
  const direction = props.sourceX < props.targetX ? 1 : -1;
  // Side handles sit in the 24px card gap. Leave/enter inside
  // that gap, then travel above the row instead of through intervening cards.
  const sourceStub = props.sourceX + direction * 8;
  const targetStub = props.targetX - direction * 8;
  const path =
    routeY === undefined
      ? `M ${props.sourceX} ${props.sourceY} L ${props.targetX} ${props.targetY}`
      : `M ${props.sourceX} ${props.sourceY} H ${sourceStub} V ${routeY} H ${targetStub} V ${props.targetY} H ${props.targetX}`;
  return (
    <BaseEdge
      id={props.id}
      path={path}
      style={props.style}
      label={props.label}
      labelStyle={props.labelStyle}
      labelX={(props.sourceX + props.targetX) / 2}
      // Cards cover the middle of the gap, so a label sits just above the couple.
      labelY={routeY ?? props.sourceY - CARD_HEIGHT / 2 - 12}
    />
  );
}
const edgeTypes = { parent: ParentEdge, partner: PartnerEdge };

const NONE: string[] = [];
/** Below this a card drops everything but the name and relationship, set larger. */
const SMALL_ZOOM = 0.6;
/** The smallest zoom the tree may choose by itself: names stay about 13px. */
const READABLE_ZOOM = 0.8;
const motion = (duration = 250) =>
  matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : duration;
/** One press of a zoom or pan button. */
const STEP_MS = 150;
/** Outlasts the card and line animations in tree.css. */
const SETTLE_MS = 500;
const MIN_ZOOM = 0.00001;
const MAX_ZOOM = 1.6;
type Box = { left: number; right: number; top: number; bottom: number };
const corner = (box: Box) => ({ x: box.right - CARD_WIDTH, y: box.bottom - CARD_HEIGHT });
function boxOf(points: Point[]): Box {
  const xs = points.map((point) => point.x),
    ys = points.map((point) => point.y);
  return {
    left: Math.min(...xs),
    right: Math.max(...xs) + CARD_WIDTH,
    top: Math.min(...ys),
    bottom: Math.max(...ys) + CARD_HEIGHT,
  };
}

function Graph({
  graph,
  reference,
  self,
  focus,
  centerRequest,
  fitFamily = false,
  opened = NONE,
  onToggle,
  selected,
  path,
  onSelect,
  onLink,
  loading = false,
}: {
  graph: GraphResult;
  loading?: boolean;
  reference: string;
  /** The reader's own member, whose card says "you". */
  self?: string;
  focus: string;
  centerRequest: number;
  /** Open on as much of the close family as stays readable, not on one card. */
  fitFamily?: boolean;
  /** Cards whose extra relatives are shown, as `up:<id>` or `down:<id>`. */
  opened?: string[];
  onToggle?: (key: string) => void;
  selected: string | null;
  path: string[];
  onLink?: (a: string, b: string) => void;
  onSelect: (id: string) => void;
}) {
  const { t, locale, dark } = usePreferences();

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<CardData>>([]);
  const [layoutVersion, setLayoutVersion] = useState(0);
  /** Cards are moving to new places after one was opened or closed. */
  const [settling, setSettling] = useState(false);
  const [layoutBusy, setLayoutBusy] = useState(false),
    [layoutError, setLayoutError] = useState('');
  const family = useMemo(() => graphFamily(graph, selected || focus), [graph, focus, selected]);
  // What is drawn: the same relationships, with a second card for a partner who
  // also has a place under their own parents, near or far. Ids of people never change.
  const { graph: drawn, copies } = useMemo(() => drawnTree(graph, reference), [graph, reference]);
  const personOf = (id: string) => copies.get(id) || id;
  const flow = useReactFlow();
  const canvasWidth = useStore((state) => state.width);
  const canvasHeight = useStore((state) => state.height);
  const zoom = useStore((state) => Math.max(state.transform[2], 0.00001));
  const canvas = useRef<HTMLDivElement>(null);
  const [showMinimap, toggleMinimap] = useStoredFlag('silsilah_graph_minimap', false);
  const [showAllConnections, setShowAllConnections] = useState(true);
  const [exporting, setExporting] = useState(false),
    [exportError, setExportError] = useState('');
  async function exportView(print: boolean) {
    // Open the print window synchronously so popup blockers allow it.
    const printWindow = print ? window.open('', '_blank') : null;
    if (print && !printWindow) {
      setExportError(t('Izinkan jendela baru untuk mencetak silsilah.'));
      return;
    }
    setExporting(true);
    setExportError('');
    try {
      const svg = await graphViewSvg(
        canvas.current!,
        flow.getNodes() as Node<CardData>[],
        flow.getViewport(),
        { width: canvasWidth, height: canvasHeight },
        CARD_WIDTH,
        CARD_HEIGHT,
      );
      const url = URL.createObjectURL(await svgToPng(svg, canvasWidth, canvasHeight));
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      if (printWindow) {
        printWindow.document.title = t('Silsilah keluarga');
        const image = printWindow.document.createElement('img');
        image.style.width = '100%';
        image.onload = () => {
          printWindow.focus();
          printWindow.print();
        };
        image.src = url;
        printWindow.document.body.style.margin = '0';
        printWindow.document.body.append(image);
      } else {
        const link = document.createElement('a');
        link.href = url;
        link.download = 'silsilah.png';
        link.click();
      }
    } catch {
      printWindow?.close();
      setExportError(t('Gambar silsilah gagal dibuat. Coba lagi.'));
    } finally {
      setExporting(false);
    }
  }
  const suppressClick = useRef(0);
  const [connector, setConnector] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const cleanupDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => cleanupDrag.current?.(), []);
  function startLink(event: React.PointerEvent, id: string) {
    // Touch and pen pan the tree; "Edit hubungan" covers linking there.
    if (!onLink || event.pointerType !== 'mouse' || event.button !== 0 || !event.isPrimary) return;
    event.stopPropagation();
    cleanupDrag.current?.();
    const pointerId = event.pointerId;
    const startX = event.clientX,
      startY = event.clientY;
    const bounds = canvas.current!.getBoundingClientRect();
    const sourceBounds = event.currentTarget.getBoundingClientRect();
    let moved = false;
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      if (Math.hypot(e.clientX - startX, e.clientY - startY) < 6 && !moved) return;
      moved = true;
      setConnector({
        x1: sourceBounds.left + sourceBounds.width / 2 - bounds.left,
        y1: sourceBounds.top + sourceBounds.height / 2 - bounds.top,
        x2: e.clientX - bounds.left,
        y2: e.clientY - bounds.top,
      });
    };
    const cleanup = () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', cancel);
      document.removeEventListener('keydown', key);
      window.removeEventListener('blur', cancel);
      setConnector(null);
      cleanupDrag.current = null;
    };
    const cancel = () => {
      if (moved) suppressClick.current = Date.now() + 400;
      cleanup();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancel();
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      const dropped = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest('.react-flow__node')
        ?.getAttribute('data-id');
      const target = dropped && (latest.current.copies.get(dropped) || dropped);
      cleanup();
      if (moved) {
        suppressClick.current = Date.now() + 400;
        if (target && target !== id) onLink(id, target);
      }
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', cancel);
    document.addEventListener('keydown', key);
    window.addEventListener('blur', cancel);
    cleanupDrag.current = cleanup;
  }
  const [routes, setRoutes] = useState<ReturnType<typeof parentRoutes>>(new Map());
  const [partnerRoutes, setPartnerRoutes] = useState<Map<string, number>>(new Map());
  const latest = useRef({ drawn, copies, reference, selected, path, opened });
  latest.current = { drawn, copies, reference, selected, path, opened };
  /** The card whose button was pressed: it stays put while relatives appear around it. */
  const anchor = useRef<string | null>(null);
  const toggle = (key: string) => {
    anchor.current = key.slice(key.indexOf(':') + 1);
    onToggle?.(key);
  };
  function jump(nodeId: string) {
    const node = flow.getNode(nodeId);
    if (!node) return;
    flow.setCenter(node.position.x + CARD_WIDTH / 2, node.position.y + CARD_HEIGHT / 2, {
      zoom: Math.max(flow.getZoom(), READABLE_ZOOM),
      duration: motion(),
    });
  }
  const cardData = (
    person: GraphPerson,
    current: typeof latest.current,
    withChildren: Set<string>,
    twins: Map<string, string>,
  ): CardData => {
    const id = person.repeatOf || person.id;
    return {
      ...person,
      ...(id === self && id === current.reference ? { generation: 'Anda' } : {}),
      reference: id === current.reference,
      highlighted: current.path.includes(id),
      selected: id === current.selected,
      openedUp: current.opened.includes(`up:${id}`),
      openedDown: current.opened.includes(`down:${id}`),
      hasChildren: withChildren.has(id),
      twin: person.repeatOf || twins.get(id),
      open: onSelect,
      toggle: onToggle && toggle,
      jump,
      startLink: onLink ? (event, node) => startLink(event, copies.get(node) || node) : undefined,
    };
  };
  const cardExtras = () => {
    const { drawn, copies } = latest.current;
    return [
      new Set(drawn.parents.map((link) => copies.get(link.parent) || link.parent)),
      new Map([...copies].map(([copy, id]) => [id, copy])),
    ] as const;
  };
  const names = useMemo(() => new Map(drawn.people.map((p) => [p.id, p.name])), [drawn.people]);
  const birthDates = useMemo(
    () => new Map(drawn.people.map((p) => [p.id, birthDateKey(p.dob)])),
    [drawn.people],
  );
  const nodePositions = useMemo(
    () => new Map(nodes.map((node) => [node.id, node.position])),
    [nodes],
  );
  const leftPartner = (a: string, b: string) =>
    nodePositions.has(a) && nodePositions.has(b)
      ? nodePositions.get(a)!.x < nodePositions.get(b)!.x
      : ((birthDates.get(a) || '').localeCompare(birthDates.get(b) || '') || a.localeCompare(b)) <=
        0;
  const reverseVertical = (a: string, b: string) =>
    (nodePositions.get(a)?.y ?? 0) > (nodePositions.get(b)?.y ?? 0);
  const sameRow = (a: string, b: string) =>
    nodePositions.has(a) &&
    nodePositions.has(b) &&
    nodePositions.get(a)!.y === nodePositions.get(b)!.y;
  const onPath = (a: string, b: string) => path.includes(personOf(a)) && path.includes(personOf(b));
  const connectionStyle = (id: string, a: string, b: string) => {
    const traced = onPath(a, b);
    const nearby = family.edgeIds.has(id);
    return {
      // One quiet colour for every line; only what the reader asked about stands out.
      stroke: traced
        ? 'var(--reference)'
        : nearby && selected
          ? 'var(--link)'
          : 'var(--graph-line)',
      strokeWidth: traced
        ? 'var(--graph-path-width)'
        : nearby && (selected || !showAllConnections)
          ? 'var(--graph-active-width)'
          : 'var(--graph-line-width)',
    };
  };
  const edges: Edge[] = useMemo(
    () => [
      ...drawn.parents.map((e) => ({
        id: e.id,
        source: reverseVertical(e.parent, e.child) ? e.child : e.parent,
        target: reverseVertical(e.parent, e.child) ? e.parent : e.child,
        sourceHandle: sameRow(e.parent, e.child)
          ? leftPartner(e.parent, e.child)
            ? 'partner-right-out'
            : 'partner-left-out'
          : 'parent-out',
        targetHandle: sameRow(e.parent, e.child)
          ? leftPartner(e.parent, e.child)
            ? 'partner-left-in'
            : 'partner-right-in'
          : 'parent-in',
        ariaLabel: t(
          `Hubungan orang tua dan anak: ${names.get(e.parent)} dan ${names.get(e.child)}`,
        ),
        type: sameRow(e.parent, e.child) ? 'partner' : 'parent',
        data: { route: routes.get(e.id), routeY: partnerRoutes.get(e.id) },
        hidden: !showAllConnections && !family.edgeIds.has(e.id) && !onPath(e.parent, e.child),
        style: {
          ...connectionStyle(e.id, e.parent, e.child),
          strokeDasharray:
            e.type === 'adoptive'
              ? 'var(--graph-adoptive-dash)'
              : e.type === 'guardian'
                ? 'var(--graph-care-dash)'
                : undefined,
        },
        label: e.type === 'adoptive' ? t('Adopsi') : e.type === 'guardian' ? t('Wali') : undefined,
        labelStyle: { fontSize: 14, fill: 'var(--muted)' },
      })),
      ...drawn.partners.map((e) => ({
        id: e.id,
        source: routes.has(e.id) && reverseVertical(e.a, e.b) ? e.b : e.a,
        target: routes.has(e.id) && reverseVertical(e.a, e.b) ? e.a : e.b,
        ariaLabel: t(`Hubungan pasangan: ${names.get(e.a)} dan ${names.get(e.b)}`),
        type: 'partner',
        data: { routeY: partnerRoutes.get(e.id), route: routes.get(e.id) },
        hidden: !showAllConnections && !family.edgeIds.has(e.id) && !onPath(e.a, e.b),
        sourceHandle: routes.has(e.id)
          ? 'parent-out'
          : leftPartner(e.a, e.b)
            ? 'partner-right-out'
            : 'partner-left-out',
        targetHandle: routes.has(e.id)
          ? 'parent-in'
          : leftPartner(e.a, e.b)
            ? 'partner-left-in'
            : 'partner-right-in',
        style: {
          ...connectionStyle(e.id, e.a, e.b),
          strokeDasharray: 'var(--graph-partner-dash)',
        },
        label: e.former ? t('Mantan pasangan') : undefined,
        labelStyle: { fontSize: 14, fill: 'var(--muted)' },
      })),
    ],
    [
      drawn.parents,
      drawn.partners,
      names,
      birthDates,
      path,
      t,
      dark,
      routes,
      partnerRoutes,
      selected,
      nodePositions,
      family,
      showAllConnections,
    ],
  );
  useEffect(() => {
    let cancelled = false;
    setLayoutBusy(true);
    setLayoutError('');
    // Geometry depends on family data and reference, not connection visibility. Reserve all
    // routing lanes once so showing a connection never rebuilds/moves the tree.
    // Run inside the promise so a layout exception reaches the error state
    // below instead of escaping the effect and leaving the spinner up.
    const layout = new Promise<Map<string, Point>>((resolve) =>
      resolve(layoutFullTree(drawn, drawn.parents, reference)),
    );
    layout
      .then((rawPositions: Map<string, Point>) => {
        const positions = rawPositions;
        if (cancelled) return;
        setRoutes(parentRoutes(drawn, positions));
        setPartnerRoutes(lateralLanes(drawn, positions, CARD_WIDTH).edges);
        const arrival = arrivals(positions);
        keepInPlace(positions);
        const [withChildren, twins] = cardExtras();
        setNodes(
          latest.current.drawn.people.map((p) => ({
            id: p.id,
            type: 'member',
            width: CARD_WIDTH,
            height: CARD_HEIGHT,
            handles: [
              ...[Position.Left, Position.Right].flatMap((side) =>
                (['source', 'target'] as const).map((type) => ({
                  id: `partner-${side}-${type === 'source' ? 'out' : 'in'}`,
                  type,
                  position: side,
                  x: side === Position.Left ? 0 : CARD_WIDTH,
                  y: CARD_HEIGHT / 2,
                  width: 1,
                  height: 1,
                })),
              ),
              {
                id: 'parent-in',
                type: 'target',
                position: Position.Top,
                x: CARD_WIDTH / 2,
                y: 0,
                width: 1,
                height: 1,
              },
              {
                id: 'parent-out',
                type: 'source',
                position: Position.Bottom,
                x: CARD_WIDTH / 2,
                y: CARD_HEIGHT,
                width: 1,
                height: 1,
              },
            ],
            position: positions.get(p.id) || { x: 0, y: 0 },
            ...arrival?.(p.id),
            data: cardData(p, latest.current, withChildren, twins),
          })),
        );
        setSettling(!!arrival);
        setLayoutBusy(false);
        setLayoutVersion((version) => version + 1);
      })
      .catch(() => {
        if (!cancelled) {
          setLayoutBusy(false);
          setLayoutError(t('Silsilah gagal ditata. Muat ulang halaman.'));
        }
      });
    return () => {
      cancelled = true;
    };
    // Selection is updated without recomputing layout below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    reference,
    drawn.people.map((p) => `${p.id}:${p.dob}:${p.birthOrder || ''}`).join(','),
    drawn.parents.map((p) => `${p.id}:${p.parent}:${p.child}:${p.type}`).join(','),
    drawn.partners.map((p) => `${p.id}:${p.a}:${p.b}`).join(','),
  ]);
  useEffect(() => {
    const byId = new Map(drawn.people.map((p) => [p.id, p]));
    const [withChildren, twins] = cardExtras();
    setNodes((ns) =>
      ns.map((n) => {
        const person = byId.get(n.id);
        return person ? { ...n, data: cardData(person, latest.current, withChildren, twins) } : n;
      }),
    );
  }, [drawn, reference, selected, path, opened]);
  useEffect(() => {
    if (!settling) return;
    // Cards leave the page when panned out of sight; without this they would arrive again.
    const timer = setTimeout(() => {
      setSettling(false);
      setNodes((ns) => ns.map((n) => ({ ...n, className: undefined, style: undefined })));
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [settling, layoutVersion, setNodes]);
  /**
   * After opening or closing a card, how each card reaches its new place: known ones
   * slide from where they were on screen, new ones fade in. The card itself stays put.
   */
  function arrivals(positions: Map<string, Point>) {
    const id = anchor.current;
    const before = id && flow.getNode(id)?.position,
      after = id && positions.get(id);
    if (!before || !after) return null;
    const old = new Map(flow.getNodes().map((node) => [node.id, node.position]));
    return (card: string): Pick<Node, 'className' | 'style'> => {
      const from = old.get(card),
        to = positions.get(card);
      if (!from || !to) return { className: 'card-new' };
      const x = from.x - to.x - (before.x - after.x),
        y = from.y - to.y - (before.y - after.y);
      if (!x && !y) return {};
      return {
        className: 'card-moved',
        style: { '--from-x': `${x}px`, '--from-y': `${y}px` } as React.CSSProperties,
      };
    };
  }
  /** Phones lose the lower edge of the canvas to the zoom bar. */
  const visibleHeight = canvasHeight - (canvasWidth <= 760 ? 72 : 0);
  /** After opening a card, hold it still and then bring the new relatives into view. */
  function keepInPlace(positions: Map<string, Point>) {
    const id = anchor.current;
    const before = id && flow.getNode(id)?.position,
      after = id && positions.get(id);
    if (!before || !after) return;
    const { x, y, zoom } = flow.getViewport();
    const held = {
      x: x + (before.x - after.x) * zoom,
      y: y + (before.y - after.y) * zoom,
      zoom,
    };
    flow.setViewport(held);
    const added = [...positions]
      .filter(([other]) => !flow.getNode(other))
      .map(([, point]) => point);
    if (!added.length) return;
    // Show the card with as many new relatives as fit, and always the nearest of them.
    const nearest = [...added].sort(
      (a, b) => Math.hypot(a.x - after.x, a.y - after.y) - Math.hypot(b.x - after.x, b.y - after.y),
    );
    let box = boxOf([after]);
    for (const point of nearest) {
      const next = boxOf([after, { x: box.left, y: box.top }, point, corner(box)]);
      if (
        point !== nearest[0] &&
        ((next.right - next.left) * zoom > canvasWidth - 16 ||
          (next.bottom - next.top) * zoom > visibleHeight - 24)
      )
        break;
      box = next;
    }
    // When both do not fit, the end with the new relatives wins.
    const shift = (from: number, to: number, start: number, size: number, newLast: boolean) => {
      const before = from * zoom + start,
        past = to * zoom + start - size;
      if (newLast && past > 0) return -past;
      return before < 0 ? -before : past > 0 ? -Math.min(past, before) : 0;
    };
    const moved = {
      x:
        held.x +
        shift(
          box.left - 8 / zoom,
          box.right + 8 / zoom,
          held.x,
          canvasWidth,
          nearest[0].x > after.x,
        ),
      y:
        held.y +
        shift(
          box.top - 20 / zoom,
          box.bottom + 4 / zoom,
          held.y,
          visibleHeight,
          nearest[0].y > after.y,
        ),
      zoom,
    };
    if (moved.x !== held.x || moved.y !== held.y)
      requestAnimationFrame(() => flow.setViewport(moved, { duration: motion() }));
  }
  /** The widest circle of close family that fits, always including the person. */
  function familyViewport() {
    const at = (ids: Iterable<string>) =>
      [...ids].map((id) => nodePositions.get(id)).filter((point) => point !== undefined);
    const own = at([focus]);
    if (!own.length) return null;
    const partners = drawn.partners
      .filter((link) => link.a === focus || link.b === focus)
      .map((link) => (link.a === focus ? link.b : link.a));
    const children = drawn.parents.filter((link) => link.parent === focus).map((l) => l.child);
    const parents = drawn.parents.filter((link) => link.child === focus).map((l) => l.parent);
    const nearest = at(partners).sort(
      (a, b) => Math.abs(a.x - own[0].x) - Math.abs(b.x - own[0].x),
    )[0];
    const couple = nearest ? [...own, nearest] : own;
    const circles = [
      [...nodePositions.values()],
      [...own, ...at([...partners, ...children, ...parents])],
      [...couple, ...at(children)],
      [...couple, ...at(parents)],
      couple,
      own,
    ].map(boxOf);
    const width = canvasWidth - 16,
      height = visibleHeight - 32;
    const fits = (from: number, to: number, size: number, zoom: number) =>
      (to - from) * zoom <= size;
    // Prefer full size when the closest circle already fits at that size.
    const zoom = Math.max(
      READABLE_ZOOM,
      Math.min(
        1,
        ...[0, 1]
          .map((index) => circles[index])
          .filter((box) => fits(box.top, box.bottom, height, READABLE_ZOOM))
          .slice(0, 1)
          .flatMap((box) => [
            height / (box.bottom - box.top),
            ...(fits(box.left, box.right, width, READABLE_ZOOM)
              ? [width / (box.right - box.left)]
              : []),
          ]),
      ),
    );
    const across = circles.find((box) => fits(box.left, box.right, width, zoom)) || boxOf(own);
    const down = circles.find((box) => fits(box.top, box.bottom, height, zoom)) || boxOf(own);
    return {
      x: canvasWidth / 2 - ((across.left + across.right) / 2) * zoom,
      y: visibleHeight / 2 - ((down.top + down.bottom) / 2) * zoom,
      zoom,
    };
  }
  const centered = useRef('');
  const placedByHand = useRef(false);
  const placedLayout = useRef(0);
  useEffect(() => {
    if (layoutBusy) return;
    // Opening a card already placed the view; only an explicit request recenters it.
    const request = `${focus}:${centerRequest}`;
    // That stays so when the canvas then changes size, as when "Ringkas lagi" appears.
    if (centered.current !== request) placedByHand.current = false;
    else if (anchor.current) placedByHand.current = true;
    // The canvas can resize before the new relatives arrive; keep the anchor for them.
    if (placedLayout.current !== layoutVersion) anchor.current = null;
    placedLayout.current = layoutVersion;
    centered.current = request;
    if (placedByHand.current) return;
    const frame = requestAnimationFrame(() => {
      const duration = motion();
      const viewport = fitFamily && familyViewport();
      if (viewport) {
        flow.setViewport(viewport, { duration });
        return;
      }
      // A branch need not contain the focused person: start from its oldest generation.
      const node =
        flow.getNode(focus) ||
        [...flow.getNodes()].sort(
          (a, b) => a.position.y - b.position.y || a.position.x - b.position.x,
        )[0];
      if (node)
        flow.setCenter(
          node.position.x + CARD_WIDTH / 2,
          node.position.y + CARD_HEIGHT / 2 + (canvasHeight - visibleHeight) / 2,
          { zoom: 1, duration },
        );
    });
    return () => cancelAnimationFrame(frame);
  }, [focus, centerRequest, layoutBusy, layoutVersion, flow, canvasWidth, canvasHeight, fitFamily]);
  /** Where the last button press is heading, so quick presses add up instead of being cut short. */
  const heading = useRef({ viewport: { x: 0, y: 0, zoom: 1 }, until: 0 });
  const step = (change: (from: Viewport) => Viewport) => {
    const now = performance.now();
    const viewport = change(
      now < heading.current.until ? heading.current.viewport : flow.getViewport(),
    );
    const duration = motion(STEP_MS);
    heading.current = { viewport, until: now + duration };
    flow.setViewport(viewport, { duration, interpolate: 'linear' });
  };
  const pan = (x: number, y: number) => step((from) => ({ ...from, x: from.x + x, y: from.y + y }));
  /** Zooms around the middle of the canvas. */
  const zoomBy = (factor: number) =>
    step((from) => {
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, from.zoom * factor));
      const ratio = zoom / from.zoom;
      return {
        x: canvasWidth / 2 - (canvasWidth / 2 - from.x) * ratio,
        y: canvasHeight / 2 - (canvasHeight / 2 - from.y) * ratio,
        zoom,
      };
    });
  return (
    <div
      ref={canvas}
      style={
        {
          // React Flow zooms an HTML ancestor. Compensate through inherited CSS
          // variables so strokes/dashes keep their screen size without rebuilding edges.
          '--graph-line-width': `${2 / zoom}px`,
          '--graph-active-width': `${3.5 / zoom}px`,
          '--graph-path-width': `${4.5 / zoom}px`,
          '--graph-adoptive-dash': `${5 / zoom} ${4 / zoom}`,
          '--graph-care-dash': `${2 / zoom} ${4 / zoom}`,
          '--graph-partner-dash': `${6 / zoom} ${5 / zoom}`,
        } as React.CSSProperties
      }
      className={`graph-area ${connector ? 'relation-dragging' : ''} ${zoom < SMALL_ZOOM ? 'zoomed-out' : ''} ${settling ? 'settling' : ''}`}
      data-target={focus}
      data-layout-version={layoutVersion}
    >
      {connector && (
        <svg className="relation-connector" aria-hidden="true">
          <line {...connector} />
        </svg>
      )}
      <ReactFlow
        edgeTypes={edgeTypes}
        nodes={nodes}
        onNodesChange={onNodesChange}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodeClick={(_, n) => {
          if (Date.now() > suppressClick.current) onSelect(personOf(n.id));
        }}
        nodesFocusable={false}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable
        minZoom={MIN_ZOOM}
        onlyRenderVisibleElements
        maxZoom={MAX_ZOOM}
        defaultViewport={{ x: 0, y: 0, zoom: 1 }}
        proOptions={{ hideAttribution: false }}
        aria-label={t('Graf silsilah keluarga interaktif')}
        ariaLabelConfig={{
          'node.a11yDescription.default': t('Tekan Enter untuk membuka profil anggota.'),
          'node.a11yDescription.keyboardDisabled': t('Pilih anggota untuk membuka profil.'),
          'edge.a11yDescription.default': t('Garis hubungan keluarga.'),
          'minimap.ariaLabel': t('Peta kecil silsilah keluarga'),
        }}
        defaultEdgeOptions={{ interactionWidth: 15 }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          color={dark ? '#3b5549' : '#cfdbd0'}
          gap={22}
          size={1}
        />
        {showMinimap && (
          <MiniMap
            pannable
            zoomable
            style={{ width: 180, height: 120 }}
            nodeStrokeWidth={0}
            nodeBorderRadius={4}
            nodeComponent={({ x, y, width, height, color }) => (
              <rect
                x={x}
                y={y}
                width={width || CARD_WIDTH}
                height={height || CARD_HEIGHT}
                fill={color}
                rx={4}
              />
            )}
            nodeColor={(n) => (personOf(n.id) === reference ? '#bb8954' : '#9db7a5')}
            maskColor={dark ? 'rgba(15,27,22,.7)' : 'rgba(247,249,244,.65)'}
            ariaLabel={t('Peta kecil silsilah keluarga')}
          />
        )}
        <Panel position="bottom-left">
          <div className="graph-controls">
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('Perbesar silsilah')}
              title={t('Perbesar')}
              onClick={() => zoomBy(1.2)}
            >
              <Plus size={21} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('Perkecil silsilah')}
              title={t('Perkecil')}
              onClick={() => zoomBy(1 / 1.2)}
            >
              <Minus size={21} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('Sesuaikan tampilan')}
              title={t('Sesuaikan tampilan')}
              disabled={!nodes.length}
              onClick={() =>
                flow.setViewport(
                  getViewportForBounds(
                    flow.getNodesBounds(nodes),
                    canvasWidth,
                    canvasHeight,
                    0.00001,
                    1,
                    0.15,
                  ),
                  { duration: motion() },
                )
              }
            >
              <Maximize size={20} />
            </Button>
            <GraphOptions
              canExport={!exporting && !!nodes.length}
              showMinimap={showMinimap}
              showAllConnections={showAllConnections}
              canLink={!!onLink}
              onToggleMinimap={toggleMinimap}
              onToggleConnections={() => setShowAllConnections((all) => !all)}
              onExport={exportView}
              onPan={pan}
            />
          </div>
        </Panel>
      </ReactFlow>
      {(loading || layoutBusy) && !anchor.current && (
        <GraphLoading text={loading ? 'Memuat silsilah…' : 'Menata cabang keluarga…'} />
      )}
      {layoutError && (
        <div className="graph-status error" role="alert">
          {t(layoutError)}
        </div>
      )}
      {exportError && (
        <div className="graph-status error" role="alert">
          {exportError}
        </div>
      )}
    </div>
  );
}
export default function FamilyGraph(props: Parameters<typeof Graph>[0]) {
  return (
    <ReactFlowProvider>
      <Graph {...props} />
    </ReactFlowProvider>
  );
}
