'use client';
import { memberAge } from '@/lib/dates';
import { namedRelationshipLabel } from '@/lib/i18n';
import { graphFamily } from '@/lib/graph-family';
import { parentRoutes, roundedPath } from '@/lib/parent-routes';
import { lateralLanes } from '@/lib/graph-lanes';
import { FAMILY_LINE_COLORS, MUTED_LINE_OPACITY, familyConnectionColors } from '@/lib/graph-colors';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { usePreferences } from './Preferences';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  BaseEdge,
  getSmoothStepPath,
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
import {
  Plus,
  Minus,
  Maximize,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Map as MapIcon,
  ListTree,
  ImageDown,
  Printer,
} from 'lucide-react';
import { graphViewSvg, svgToPng } from './graph-export';
import type { GraphResult, GraphPerson } from '@/lib/types';
import { Avatar, GraphLoading } from './shared';
import '@xyflow/react/dist/style.css';
type CardData = GraphPerson &
  Record<string, unknown> & {
    reference: boolean;
    highlighted: boolean;
    selected: boolean;
    open: (id: string) => void;
    startLink?: (event: React.PointerEvent, id: string) => void;
  };
const MemberCard = memo(function MemberCard({ data }: NodeProps<Node<CardData>>) {
  const { t } = usePreferences();
  const age = memberAge(data.dob, data.deceased, data.dod);
  const relationName = namedRelationshipLabel(data.generation);

  return (
    <div
      onPointerDown={(event) => data.startLink?.(event, data.id)}
      onMouseDownCapture={(event) => {
        if (data.startLink) event.stopPropagation();
      }}
      onTouchStartCapture={(event) => {
        if (data.startLink) event.stopPropagation();
      }}
      role="button"
      tabIndex={0}
      aria-label={t(`Buka profil ${data.name}`)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          data.open(data.id);
        }
      }}
      className={`member-card ${data.deceased ? 'deceased' : ''} ${data.startLink ? 'relation-draggable nopan' : ''} ${data.reference ? 'reference' : ''} ${data.highlighted ? 'highlighted' : ''} ${data.selected ? 'selected' : ''}`}
    >
      <Handle id="parent-in" type="target" position={Position.Top} />
      {[Position.Left, Position.Right].map((side) => (
        <span key={side}>
          <Handle id={`partner-${side}-in`} type="target" position={side} />
          <Handle id={`partner-${side}-out`} type="source" position={side} />
        </span>
      ))}
      <div className="member-top">
        <Avatar person={data} />
        <div className="member-identity">
          <strong title={data.name} style={{ fontSize: data.name.length > 80 ? 14 : 16 }}>
            {data.name}
          </strong>
          <span>
            {data.nickname ||
              data.nicknames?.[0] ||
              (data.deceased ? t('Dalam kenangan') : t('Anggota keluarga'))}
          </span>
        </div>
        {data.reference && <span className="reference-dot" aria-label={t('Orang acuan')} />}
      </div>
      <div className="member-bottom">
        <span>
          {data.dob ? data.dob.slice(0, 4) : t('Tahun belum dicatat')}
          {data.deceased && data.dod ? ` – ${data.dod.slice(0, 4)}` : ''}
          {data.deceased ? t(' · Alm.') : ''}
          {age && (
            <small className="member-age">
              {data.deceased ? `${t('Usia saat meninggal')}: ` : ''}
              {t(`${age.min === age.max ? age.min : `${age.min}–${age.max}`} tahun`)}
            </small>
          )}
        </span>
        {relationName && (
          <Badge
            variant="secondary"
            title={t(relationName)}
            className={`level-badge ${data.level === 0 ? 'same' : ''}`}
          >
            {t(relationName)}
          </Badge>
        )}
      </div>
      <Handle id="parent-out" type="source" position={Position.Bottom} />
    </div>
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
  const route = props.data?.route as
    { centerY: number; detourX?: number; departureY?: number } | undefined;
  const [normal, labelX, labelY] = getSmoothStepPath({
    ...props,
    offset: 8,
    borderRadius: 4,
    centerY: props.targetY > props.sourceY + 16 ? route?.centerY : undefined,
  });
  const detour = route?.detourX !== undefined && props.targetY > props.sourceY + 16;
  // Handles sit half a pixel off the planned column; don't draw that as a kink.
  const trunkX =
    detour && Math.abs(route.detourX! - props.targetX) < 1 ? props.targetX : route?.detourX;
  const path = detour
    ? roundedPath([
        { x: props.sourceX, y: props.sourceY },
        { x: props.sourceX, y: route.departureY ?? props.sourceY + 8 },
        { x: trunkX!, y: route.departureY ?? props.sourceY + 8 },
        { x: trunkX!, y: route.centerY },
        { x: props.targetX, y: route.centerY },
        { x: props.targetX, y: props.targetY },
      ])
    : normal;
  return (
    <BaseEdge
      id={props.id}
      path={path}
      style={props.style}
      markerEnd={props.markerEnd}
      markerStart={props.markerStart}
      label={props.label}
      labelStyle={props.labelStyle}
      labelX={detour ? (route!.detourX! + props.targetX) / 2 : labelX}
      labelY={detour ? route!.centerY : labelY}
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
      labelY={routeY ?? (props.sourceY + props.targetY) / 2}
    />
  );
}
const edgeTypes = { parent: ParentEdge, partner: PartnerEdge };

function Graph({
  graph,
  reference,
  focus,
  centerRequest,
  compactFamily = false,
  selected,
  path,
  onSelect,
  showAllConnections,
  onLink,
  loading = false,
}: {
  graph: GraphResult;
  loading?: boolean;
  reference: string;
  focus: string;
  centerRequest: number;
  compactFamily?: boolean;
  selected: string | null;
  path: string[];
  onLink?: (a: string, b: string) => void;
  onSelect: (id: string) => void;
  showAllConnections: boolean;
}) {
  const { t, locale, dark } = usePreferences();

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<CardData>>([]);
  const [layoutVersion, setLayoutVersion] = useState(0);
  const [layoutBusy, setLayoutBusy] = useState(false),
    [layoutError, setLayoutError] = useState('');
  const family = useMemo(() => graphFamily(graph, selected || focus), [graph, focus, selected]);
  const flow = useReactFlow();
  const canvasWidth = useStore((state) => state.width);
  const canvasHeight = useStore((state) => state.height);
  const zoom = useStore((state) => Math.max(state.transform[2], 0.00001));
  const canvas = useRef<HTMLDivElement>(null);
  const [showMinimap, toggleMinimap] = useStoredFlag('silsilah_graph_minimap', true);
  const [showLegend, toggleLegend] = useStoredFlag('silsilah_graph_legend', true);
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
      setExportError(t('Gambar silsilah belum berhasil dibuat. Coba lagi.'));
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
    if (!onLink || event.button !== 0 || !event.isPrimary) return;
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
      const target = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest('.react-flow__node')
        ?.getAttribute('data-id');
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
  const [connectionColors, setConnectionColors] = useState<Map<string, number>>(new Map());
  const latest = useRef({ graph, reference, focus, selected, path });
  latest.current = { graph, reference, focus, selected, path };
  const names = useMemo(() => new Map(graph.people.map((p) => [p.id, p.name])), [graph.people]);
  const birthDates = useMemo(
    () => new Map(graph.people.map((p) => [p.id, birthDateKey(p.dob)])),
    [graph.people],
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
  const connectionStyle = (id: string, a: string, b: string) => {
    const traced = path.includes(a) && path.includes(b);
    const nearby = family.edgeIds.has(id);
    const color = FAMILY_LINE_COLORS[connectionColors.get(id) ?? 0];
    return {
      stroke: dark ? color.dark : color.light,
      strokeWidth: traced
        ? 'var(--graph-path-width)'
        : nearby && (selected || !showAllConnections)
          ? 'var(--graph-active-width)'
          : 'var(--graph-line-width)',
      opacity: (selected || path.length > 0) && !nearby && !traced ? MUTED_LINE_OPACITY : 1,
    };
  };
  const edges: Edge[] = useMemo(
    () => [
      ...graph.parents.map((e) => ({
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
        hidden:
          !showAllConnections &&
          !family.edgeIds.has(e.id) &&
          !(path.includes(e.parent) && path.includes(e.child)),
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
        labelStyle: { fontSize: 12, fill: dark ? '#cedfd4' : '#586c60' },
      })),
      ...graph.partners.map((e) => ({
        id: e.id,
        source: routes.has(e.id) && reverseVertical(e.a, e.b) ? e.b : e.a,
        target: routes.has(e.id) && reverseVertical(e.a, e.b) ? e.a : e.b,
        ariaLabel: t(`Hubungan pasangan: ${names.get(e.a)} dan ${names.get(e.b)}`),
        type: 'partner',
        data: { routeY: partnerRoutes.get(e.id), route: routes.get(e.id) },
        hidden:
          !showAllConnections &&
          !family.edgeIds.has(e.id) &&
          !(path.includes(e.a) && path.includes(e.b)),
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
      })),
    ],
    [
      graph.parents,
      graph.partners,
      names,
      birthDates,
      path,
      t,
      dark,
      routes,
      partnerRoutes,
      connectionColors,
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
      resolve(layoutFullTree(graph, graph.parents, reference)),
    );
    layout
      .then((rawPositions: Map<string, Point>) => {
        const positions = rawPositions;
        if (cancelled) return;
        setRoutes(parentRoutes(graph, positions));
        setPartnerRoutes(lateralLanes(graph, positions, CARD_WIDTH).edges);
        setConnectionColors(familyConnectionColors(graph, positions));
        setNodes(
          latest.current.graph.people.map((p) => ({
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
            data: {
              ...p,
              reference: p.id === latest.current.reference,
              highlighted: latest.current.path.includes(p.id),
              selected: p.id === latest.current.selected,
              open: onSelect,
              startLink: onLink ? startLink : undefined,
            },
          })),
        );
        setLayoutBusy(false);
        setLayoutVersion((version) => version + 1);
      })
      .catch(() => {
        if (!cancelled) {
          setLayoutBusy(false);
          setLayoutError(t('Tata letak belum berhasil. Muat ulang tampilan.'));
        }
      });
    return () => {
      cancelled = true;
    };
    // Selection is updated without recomputing layout below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    reference,
    graph.people.map((p) => `${p.id}:${p.dob}`).join(','),
    graph.parents.map((p) => `${p.id}:${p.parent}:${p.child}:${p.type}`).join(','),
    graph.partners.map((p) => `${p.id}:${p.a}:${p.b}`).join(','),
  ]);
  useEffect(() => {
    const byId = new Map(graph.people.map((p) => [p.id, p]));
    setNodes((ns) =>
      ns.map((n) => ({
        ...n,
        data: {
          ...n.data,
          ...byId.get(n.id),
          reference: n.id === reference,
          highlighted: path.includes(n.id),
          selected: n.id === selected,
          open: onSelect,
          startLink: onLink ? startLink : undefined,
        },
      })),
    );
  }, [graph, reference, selected, path]);
  useEffect(() => {
    if (layoutBusy) return;
    const frame = requestAnimationFrame(() => {
      const node = flow.getNode(focus);
      const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 250;
      if (compactFamily && canvasWidth > 680 && nodes.length) {
        const viewport = getViewportForBounds(
          flow.getNodesBounds(nodes),
          canvasWidth - 24,
          canvasHeight,
          0.00001,
          1,
          0.06,
        );
        // Fit a small family together, but never make a large family's text tiny.
        if (viewport.zoom >= 0.8) {
          flow.setViewport(viewport, { duration });
          return;
        }
      }
      // On phones the zoom/pan bar covers the lower canvas: lift the card above it.
      const controlsOffset = canvasWidth <= 760 ? 40 : 0;
      if (node)
        flow.setCenter(
          node.position.x + CARD_WIDTH / 2,
          node.position.y + CARD_HEIGHT / 2 + controlsOffset,
          {
            zoom: 1,
            duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 250,
          },
        );
    });
    return () => cancelAnimationFrame(frame);
  }, [
    focus,
    centerRequest,
    layoutBusy,
    layoutVersion,
    flow,
    canvasWidth,
    canvasHeight,
    compactFamily,
  ]);
  return (
    <div
      ref={canvas}
      style={
        {
          // React Flow zooms an HTML ancestor. Compensate through inherited CSS
          // variables so strokes/dashes keep their screen size without rebuilding edges.
          '--graph-line-width': `${2.5 / zoom}px`,
          '--graph-active-width': `${3.5 / zoom}px`,
          '--graph-path-width': `${4.5 / zoom}px`,
          '--graph-adoptive-dash': `${5 / zoom} ${4 / zoom}`,
          '--graph-care-dash': `${2 / zoom} ${4 / zoom}`,
          '--graph-partner-dash': `${6 / zoom} ${5 / zoom}`,
        } as React.CSSProperties
      }
      className={`graph-area ${connector ? 'relation-dragging' : ''} ${zoom < 0.55 ? 'zoomed-out' : ''}`}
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
          if (Date.now() > suppressClick.current) onSelect(n.id);
        }}
        nodesFocusable={false}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable
        minZoom={0.00001}
        onlyRenderVisibleElements
        maxZoom={1.6}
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
            nodeColor={(n) => (n.id === reference ? '#bb8954' : '#9db7a5')}
            maskColor={dark ? 'rgba(15,27,22,.7)' : 'rgba(247,249,244,.65)'}
            ariaLabel={t('Peta kecil silsilah keluarga')}
          />
        )}
        <Panel position="top-right">
          <div className="graph-view-tools">
            <Button
              variant="default"
              aria-label={t('Peta kecil')}
              title={t(showMinimap ? 'Sembunyikan peta kecil' : 'Tampilkan peta kecil')}
              aria-pressed={showMinimap}
              onClick={toggleMinimap}
            >
              <MapIcon size={18} />
            </Button>
            <Button
              variant="default"
              className="legend-toggle"
              aria-label={t('Keterangan garis')}
              title={t(showLegend ? 'Sembunyikan keterangan' : 'Tampilkan keterangan')}
              aria-pressed={showLegend}
              onClick={toggleLegend}
            >
              <ListTree size={18} />
            </Button>
            <Button
              variant="default"
              aria-label={t('Unduh gambar tampilan ini')}
              title={t('Unduh gambar (PNG)')}
              disabled={exporting || !nodes.length}
              aria-busy={exporting}
              onClick={() => exportView(false)}
            >
              <ImageDown size={18} />
            </Button>
            <Button
              variant="default"
              aria-label={t('Cetak tampilan ini')}
              title={t('Cetak atau simpan sebagai PDF')}
              disabled={exporting || !nodes.length}
              onClick={() => exportView(true)}
            >
              <Printer size={18} />
            </Button>
          </div>
        </Panel>
        <Panel position="bottom-left">
          <div className="graph-controls">
            <Button
              variant="default"
              aria-label={t('Perbesar silsilah')}
              title={t('Perbesar')}
              onClick={() => flow.zoomIn()}
            >
              <Plus size={21} />
            </Button>
            <Button
              variant="default"
              aria-label={t('Perkecil silsilah')}
              title={t('Perkecil')}
              onClick={() => flow.zoomOut()}
            >
              <Minus size={21} />
            </Button>
            <span />
            <Button
              variant="default"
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
                  { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 250 },
                )
              }
            >
              <Maximize size={20} />
            </Button>
            <Button
              variant="default"
              aria-label={t('Geser ke atas')}
              title={t('Geser ke atas')}
              onClick={() => {
                const v = flow.getViewport();
                flow.setViewport({ ...v, y: v.y + 150 });
              }}
            >
              <ArrowUp size={20} />
            </Button>
            {(
              [
                [t('Geser ke bawah'), ArrowDown, 0, -150],
                [t('Geser ke kiri'), ArrowLeft, 150, 0],
                [t('Geser ke kanan'), ArrowRight, -150, 0],
              ] as const
            ).map(([label, Icon, x, y]) => (
              <Button
                variant="default"
                key={label}
                aria-label={t(label)}
                title={t(label)}
                onClick={() => {
                  const v = flow.getViewport();
                  flow.setViewport({ ...v, x: v.x + x, y: v.y + y });
                }}
              >
                <Icon size={20} />
              </Button>
            ))}
          </div>
        </Panel>
      </ReactFlow>
      {onLink && (
        <div className="graph-drag-hint">
          {t('Seret anggota ke anggota lain untuk menambah hubungan.')}
        </div>
      )}
      {(loading || layoutBusy) && (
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
      <div className="graph-legend" hidden={!showLegend}>
        <span>
          <i
            aria-hidden="true"
            style={{
              width: 24,
              height: 3,
              borderRadius: 2,
              background: `linear-gradient(90deg, ${FAMILY_LINE_COLORS.map((color) => (dark ? color.dark : color.light)).join(', ')})`,
            }}
          />
          {t('Warna per keluarga')}
        </span>
        <span>
          <i className="legend-parent" style={{ background: dark ? '#b4c4bc' : '#586c60' }} />
          {t('Orang tua & anak')}
        </span>
        <span>
          <i className="legend-partner" style={{ borderColor: dark ? '#b4c4bc' : '#586c60' }} />
          {t('Pasangan')}
        </span>
        <span>
          <i className="legend-reference" />
          {t('Orang acuan')}
        </span>
      </div>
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
