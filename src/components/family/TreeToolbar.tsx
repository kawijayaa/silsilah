'use client';
import { useEffect, useState } from 'react';
import { ChevronDown, Ellipsis, GitBranch, List, Network, Settings2, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import type { FamilyMeta } from '@/lib/family-meta';
import { formatFamilyName } from '@/lib/i18n';
import { usePreferences } from '../Preferences';
import { hasDepth, isNarrowMode, mainModes, narrowModes, toTreeMode, type TreeMode } from './types';
import type { TreeView } from './useTreeView';

const modeLabels: Record<TreeMode, string> = {
  family: 'Keluarga saya',
  branch: 'Satu cabang',
  list: 'Daftar',
  all: 'Seluruh keluarga',
  nearby: 'Keluarga dekat',
  ancestors: 'Leluhur',
  descendants: 'Keturunan',
};
/** Phones have room for one word under an icon; screen readers still hear the full name. */
const shortLabels: Record<TreeMode, string> = {
  family: 'Saya',
  branch: 'Cabang',
  list: 'Daftar',
  all: 'Semua',
  nearby: 'Dekat',
  ancestors: 'Leluhur',
  descendants: 'Keturunan',
};
const modeIcons = { family: Users, branch: GitBranch, list: List, all: Network };
const depthLabel = (depth: number) => (depth ? `${depth} generasi` : 'Semua generasi');
const STORAGE_KEY = 'silsilah_mobile_toolbar';

export default function TreeToolbar({
  view,
  branches,
  mobile,
  onPickReference,
}: {
  view: TreeView;
  branches: FamilyMeta['branches'];
  mobile: boolean;
  onPickReference: () => void;
}) {
  const { t, locale } = usePreferences();
  const { mode, depth, branchId, reference } = view;
  // Phones start collapsed so the tree gets the screen; the choice is remembered.
  const [collapsed, setCollapsed] = useState(true);
  // A choice made before hydration would be lost.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
    try {
      if (localStorage.getItem(STORAGE_KEY) === 'shown') setCollapsed(false);
    } catch {}
  }, []);
  const toggle = () => {
    try {
      localStorage.setItem(STORAGE_KEY, collapsed ? 'shown' : 'hidden');
    } catch {}
    setCollapsed(!collapsed);
  };
  const referenceName = reference ? reference.nickname || reference.name : '—';
  const branch = branches.find((item) => item.id === branchId);
  return (
    <div className="tree-bar">
      {/* Always in sight, also on phones where the finer controls stay folded away. */}
      <div className="tree-views">
        <div className="segmented" role="group" aria-label={t('Jenis tampilan')}>
          {mainModes.map((id) => {
            const Icon = modeIcons[id];
            return (
              <Button
                variant="bare"
                key={id}
                aria-label={t(modeLabels[id])}
                aria-pressed={mode === id}
                className={mode === id ? 'active' : ''}
                onClick={() => view.changeMode(id)}
              >
                <Icon size={20} className="view-icon" aria-hidden="true" />
                <span className="view-full">{t(modeLabels[id])}</span>
                <span className="view-short">{t(shortLabels[id])}</span>
              </Button>
            );
          })}
          {/* The rarer views share the last segment, which takes the chosen one's name. */}
          <div className={`more-views ${isNarrowMode(mode) ? 'active' : ''}`}>
            <Ellipsis size={20} className="view-icon" aria-hidden="true" />
            <span className="view-full" aria-hidden="true">
              {t(isNarrowMode(mode) ? modeLabels[mode] : 'Tampilan lain')}
            </span>
            <span className="view-short" aria-hidden="true">
              {isNarrowMode(mode)
                ? t(shortLabels[mode])
                : // On its own "Lainnya" translates as "Other", which is not what this is.
                  locale === 'en'
                  ? t('Tampilan lain')
                  : 'Lainnya'}
            </span>
            <ChevronDown size={16} aria-hidden="true" />
            <select
              aria-label={t('Tampilan lainnya')}
              disabled={!ready}
              value={isNarrowMode(mode) ? mode : ''}
              onChange={(event) => view.changeMode(toTreeMode(event.target.value))}
            >
              <option value="" disabled hidden>
                {t('Tampilan lain')}
              </option>
              {narrowModes.map((id) => (
                <option key={id} value={id}>
                  {t(modeLabels[id])}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
      <div className="mobile-toolbar-control">
        <Button
          variant="bare"
          className="mobile-toolbar-toggle"
          aria-expanded={!collapsed}
          aria-controls="graph-menu-bar"
          onClick={toggle}
        >
          <Settings2 size={18} aria-hidden="true" />
          <span className="mobile-toolbar-label">
            {t(collapsed ? 'Tampilkan menu silsilah' : 'Sembunyikan menu silsilah')}
            {collapsed && (
              <small>
                {[
                  t(modeLabels[mode]),
                  hasDepth(mode) && t(depthLabel(depth)),
                  branch && formatFamilyName(branch.name, locale),
                  `${t('Dilihat dari')}: ${referenceName}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            )}
          </span>
          <ChevronDown size={18} aria-hidden="true" className={collapsed ? '' : 'rotate-180'} />
        </Button>
      </div>
      <div id="graph-menu-bar" className="tree-toolbar" hidden={mobile && collapsed}>
        <div className="tree-options">
          {!!branches.length && mode !== 'family' && (
            <Label className="depth-select branch-select">
              <span>{t('Cabang keluarga')}</span>
              <NativeSelect
                aria-label={t('Cabang keluarga')}
                disabled={!ready}
                value={branchId}
                onChange={(event) =>
                  view.changeBranch(
                    event.target.value,
                    branches.find((item) => item.id === event.target.value)?.startingPerson,
                  )
                }
              >
                <option value="">
                  {t(mode === 'branch' ? 'Dari leluhur tertua' : 'Semua cabang')}
                </option>
                {branches.map((item) => (
                  <option key={item.id} value={item.id}>
                    {formatFamilyName(item.name, locale)}
                  </option>
                ))}
              </NativeSelect>
            </Label>
          )}
          {hasDepth(mode) && (
            <Label className="depth-select">
              <span>{t('Jumlah generasi')}</span>
              <NativeSelect
                aria-label={t('Jumlah generasi')}
                disabled={!ready}
                value={depth}
                onChange={(e) => view.changeDepth(Number(e.target.value))}
              >
                {[1, 2, 3, 4, 5, 6, 0].map((n) => (
                  <option key={n} value={n}>
                    {t(depthLabel(n))}
                  </option>
                ))}
              </NativeSelect>
            </Label>
          )}
          <Button
            variant="bare"
            className="reference-select"
            disabled={!reference}
            onClick={onPickReference}
          >
            <span>
              <small>{t('Dilihat dari')}</small>
              <strong>{referenceName}</strong>
            </span>
            <ChevronDown size={17} className="ml-auto" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
