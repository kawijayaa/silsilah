'use client';
import { useEffect, useState } from 'react';
import { ChevronDown, Settings2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import type { FamilyMeta } from '@/lib/family-meta';
import { formatFamilyName } from '@/lib/i18n';
import { usePreferences } from '../Preferences';
import { treeModes, type TreeMode } from './types';
import type { TreeView } from './useTreeView';

const modeLabels: Record<TreeMode, string> = {
  all: 'Semua anggota',
  nearby: 'Keluarga dekat',
  ancestors: 'Leluhur',
  descendants: 'Keturunan',
};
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
    <>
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
                  mode !== 'all' && t(depthLabel(depth)),
                  branch && formatFamilyName(branch.name, locale),
                  `${t('Acuan')}: ${referenceName}`,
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
        <div className="segmented" role="group" aria-label={t('Jenis tampilan')}>
          {treeModes.map((id) => (
            <Button
              variant="bare"
              key={id}
              aria-pressed={mode === id}
              className={mode === id ? 'active' : ''}
              onClick={() => view.changeMode(id)}
            >
              {t(modeLabels[id])}
            </Button>
          ))}
        </div>
        <div className="tree-options">
          {!!branches.length && (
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
                <option value="">{t('Semua cabang')}</option>
                {branches.map((item) => (
                  <option key={item.id} value={item.id}>
                    {formatFamilyName(item.name, locale)}
                  </option>
                ))}
              </NativeSelect>
            </Label>
          )}
          {mode !== 'all' && (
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
              <small>{t('Acuan')}</small>
              <strong>{referenceName}</strong>
            </span>
            <ChevronDown size={17} className="ml-auto" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </>
  );
}
