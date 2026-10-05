'use client';
import { usePreferences } from './Preferences';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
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
  Panel,
} from '@xyflow/react';
import ELK from 'elkjs/lib/elk-api.js';
import { layoutFullTree, CARD_WIDTH, CARD_HEIGHT, type Point } from '@/lib/graph-layout';
import { Plus, Minus, Maximize, ArrowUp, ArrowDown, ArrowLeft, ArrowRight } from 'lucide-react';
import type { GraphResult, GraphPerson } from '@/lib/types';
import { Avatar } from './shared';
import '@xyflow/react/dist/style.css';
type CardData = GraphPerson &
  Record<string, unknown> & {
    reference: boolean;
    highlighted: boolean;
    selected: boolean;
    open: (id: string) => void;
  };
const MemberCard = memo(function MemberCard({ data }: NodeProps<Node<CardData>>) {
  const { t } = usePreferences();

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={t(`Buka profil ${data.name}`)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          data.open(data.id);
        }
      }}
      className={`member-card ${data.reference ? 'reference' : ''} ${data.highlighted ? 'highlighted' : ''} ${data.selected ? 'selected' : ''}`}
    >
      <Handle type="target" position={Position.Top} />
      <div className="member-top">
        <Avatar person={data} />
        <div className="member-identity">
          <strong>{data.name}</strong>
          <span>
            {data.nickname || (data.deceased ? t('Dalam kenangan') : t('Anggota keluarga'))}
          </span>
        </div>
        {data.reference && <span className="reference-dot" aria-label={t('Orang acuan')} />}
      </div>
      <div className="member-bottom">
        <span>
          {data.dob ? data.dob.slice(0, 4) : t('Tahun belum dicatat')}
          {data.deceased ? t(' · Alm.') : ''}
        </span>
        <span
          title={t(data.generation)}
          className={`level-badge ${data.level === 0 ? 'same' : ''}`}
        >
          {t(data.generation)}
        </span>
      </div>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
});
const nodeTypes = { member: MemberCard };
function Graph({
  graph,
  reference,
  focus,
  centerRequest,
  selected,
  path,
  onSelect,
}: {
  graph: GraphResult;
  reference: string;
  focus: string;
  centerRequest: number;
  selected: string | null;
  path: string[];
  onSelect: (id: string) => void;
}) {
  const { t, locale, dark } = usePreferences();

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<CardData>>([]);
  const [layoutBusy, setLayoutBusy] = useState(false),
    [layoutError, setLayoutError] = useState('');
  const flow = useReactFlow();
  const canvasWidth = useStore((state) => state.width);
  const canvasHeight = useStore((state) => state.height);
  const latest = useRef({ graph, reference, focus, selected, path });
  latest.current = { graph, reference, focus, selected, path };
  const names = useMemo(() => new Map(graph.people.map((p) => [p.id, p.name])), [graph.people]);
  const edges: Edge[] = useMemo(
    () => [
      ...graph.parents.map((e) => ({
        id: e.id,
        source: e.parent,
        target: e.child,
        ariaLabel: t(
          `Hubungan orang tua dan anak: ${names.get(e.parent)} dan ${names.get(e.child)}`,
        ),
        type: 'smoothstep',
        style: {
          stroke:
            path.includes(e.parent) && path.includes(e.child)
              ? '#b47b45'
              : e.type === 'adoptive'
                ? '#9776a6'
                : e.type === 'guardian'
                  ? '#9ca6a0'
                  : '#8fa99c',
          strokeWidth: path.includes(e.parent) && path.includes(e.child) ? 3 : 1.5,
          strokeDasharray:
            e.type === 'adoptive' ? '5 4' : e.type === 'guardian' ? '2 4' : undefined,
        },
        label: e.type === 'adoptive' ? t('Adopsi') : e.type === 'guardian' ? t('Wali') : undefined,
        labelStyle: { fontSize: 12, fill: dark ? '#cedfd4' : '#586c60' },
      })),
      ...graph.partners.map((e) => ({
        id: e.id,
        source: e.a,
        target: e.b,
        ariaLabel: t(`Hubungan pasangan: ${names.get(e.a)} dan ${names.get(e.b)}`),
        type: 'smoothstep',
        style: { stroke: '#c8ac8d', strokeWidth: 1.5, strokeDasharray: '6 5' },
        label: e.former ? t('Mantan pasangan') : undefined,
      })),
    ],
    [graph.parents, graph.partners, names, path, t, dark],
  );
  useEffect(() => {
    let cancelled = false;
    const elk = graph.people.length <= 120 ? new ELK({ workerUrl: '/elk-worker.min.js' }) : null;
    setLayoutBusy(true);
    setLayoutError('');
    const layout = elk
      ? elk
          .layout({
            id: 'root',
            layoutOptions: {
              'elk.algorithm': 'layered',
              'elk.direction': 'DOWN',
              'elk.spacing.nodeNode': '38',
              'elk.layered.spacing.nodeNodeBetweenLayers': '86',
              'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
            },
            children: graph.people.map((p) => ({
              id: p.id,
              width: CARD_WIDTH,
              height: CARD_HEIGHT,
            })),
            edges: graph.parents
              .filter((e) => e.type !== 'guardian')
              .map((e) => ({ id: e.id, sources: [e.parent], targets: [e.child] })),
          })
          .then(
            (result) => new Map(result.children?.map((n) => [n.id, { x: n.x || 0, y: n.y || 0 }])),
          )
      : Promise.resolve(layoutFullTree(graph));
    layout
      .then((positions: Map<string, Point>) => {
        if (cancelled) return;
        setNodes(
          latest.current.graph.people.map((p) => ({
            id: p.id,
            type: 'member',
            width: CARD_WIDTH,
            height: CARD_HEIGHT,
            handles: [
              {
                type: 'target',
                position: Position.Top,
                x: CARD_WIDTH / 2,
                y: 0,
                width: 1,
                height: 1,
              },
              {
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
            },
          })),
        );
        setLayoutBusy(false);
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            const point = positions.get(latest.current.focus);
            if (point)
              flow.setCenter(point.x + CARD_WIDTH / 2, point.y + CARD_HEIGHT / 2, {
                zoom: 1,
                duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 250,
              });
            else flow.fitView({ padding: 0.14, maxZoom: 0.9 });
          }),
        );
      })
      .catch(() => {
        if (!cancelled) {
          setLayoutBusy(false);
          setLayoutError(
            t('Tata letak belum berhasil. Gunakan daftar anggota atau muat ulang tampilan.'),
          );
        }
      });
    return () => {
      cancelled = true;
      elk?.terminateWorker();
    };
    // Selection is updated without recomputing layout below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    graph.people.map((p) => p.id).join(','),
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
        },
      })),
    );
  }, [graph, reference, selected, path]);
  useEffect(() => {
    if (layoutBusy) return;
    const frame = requestAnimationFrame(() => {
      const node = flow.getNode(focus);
      if (node)
        flow.setCenter(node.position.x + CARD_WIDTH / 2, node.position.y + CARD_HEIGHT / 2, {
          zoom: 1,
          duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 250,
        });
    });
    return () => cancelAnimationFrame(frame);
  }, [focus, centerRequest, layoutBusy, flow, canvasWidth, canvasHeight]);
  return (
    <div className="graph-area" data-target={focus}>
      <ReactFlow
        nodes={nodes}
        onNodesChange={onNodesChange}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodeClick={(_, n) => onSelect(n.id)}
        nodesFocusable={false}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable
        minZoom={0.005}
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
        <MiniMap
          pannable
          zoomable
          nodeColor={(n) => (n.id === reference ? '#bb8954' : '#9db7a5')}
          maskColor={dark ? 'rgba(15,27,22,.7)' : 'rgba(247,249,244,.65)'}
          ariaLabel={t('Peta kecil silsilah keluarga')}
        />
        <Panel position="bottom-left">
          <div className="graph-controls">
            <button
              aria-label={t('Perbesar silsilah')}
              title={t('Perbesar')}
              onClick={() => flow.zoomIn()}
            >
              <Plus size={21} />
            </button>
            <button
              aria-label={t('Perkecil silsilah')}
              title={t('Perkecil')}
              onClick={() => flow.zoomOut()}
            >
              <Minus size={21} />
            </button>
            <span />
            <button
              aria-label={t('Sesuaikan tampilan')}
              title={t('Sesuaikan tampilan')}
              onClick={() => flow.fitView({ padding: 0.15, duration: 250, maxZoom: 1 })}
            >
              <Maximize size={20} />
            </button>
            <button
              aria-label={t('Geser ke atas')}
              title={t('Geser ke atas')}
              onClick={() => {
                const v = flow.getViewport();
                flow.setViewport({ ...v, y: v.y + 150 });
              }}
            >
              <ArrowUp size={20} />
            </button>
            {(
              [
                [t('Geser ke bawah'), ArrowDown, 0, -150],
                [t('Geser ke kiri'), ArrowLeft, 150, 0],
                [t('Geser ke kanan'), ArrowRight, -150, 0],
              ] as const
            ).map(([label, Icon, x, y]) => (
              <button
                key={label}
                aria-label={t(label)}
                title={t(label)}
                onClick={() => {
                  const v = flow.getViewport();
                  flow.setViewport({ ...v, x: v.x + x, y: v.y + y });
                }}
              >
                <Icon size={20} />
              </button>
            ))}
          </div>
        </Panel>
      </ReactFlow>
      {layoutBusy && (
        <div className="graph-status" role="status">
          {t('Menata cabang keluarga…')}
        </div>
      )}
      {layoutError && (
        <div className="graph-status error" role="alert">
          {t(layoutError)}
        </div>
      )}
      <div className="graph-legend">
        <span>
          <i className="legend-parent" />
          {t('Orang tua & anak')}
        </span>
        <span>
          <i className="legend-partner" />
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
