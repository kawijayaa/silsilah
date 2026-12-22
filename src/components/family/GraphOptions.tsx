'use client';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Ellipsis,
  ImageDown,
  Printer,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { FAMILY_LINE_COLORS } from '@/lib/graph-colors';
import { usePreferences } from '../Preferences';

const PAN_STEP = 150;
const directions = [
  ['Geser ke atas', ArrowUp, 0, PAN_STEP],
  ['Geser ke bawah', ArrowDown, 0, -PAN_STEP],
  ['Geser ke kiri', ArrowLeft, PAN_STEP, 0],
  ['Geser ke kanan', ArrowRight, -PAN_STEP, 0],
] as const;

/** Less-used tree tools and the line legend, kept off the canvas. */
export default function GraphOptions({
  canExport,
  canLink,
  showMinimap,
  showAllConnections,
  onToggleMinimap,
  onToggleConnections,
  onExport,
  onPan,
}: {
  canExport: boolean;
  canLink: boolean;
  showMinimap: boolean;
  showAllConnections: boolean;
  onToggleMinimap: () => void;
  onToggleConnections: () => void;
  onExport: (print: boolean) => void;
  onPan: (x: number, y: number) => void;
}) {
  const { t, dark } = usePreferences();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('Opsi silsilah')}
          title={t('Opsi silsilah')}
        >
          <Ellipsis size={20} />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        className="graph-options"
        aria-label={t('Opsi silsilah')}
      >
        <Label className="checkbox">
          <Checkbox checked={!showAllConnections} onCheckedChange={onToggleConnections} />
          {t('Hanya garis keluarga ini')}
        </Label>
        <Label className="checkbox">
          <Checkbox checked={showMinimap} onCheckedChange={onToggleMinimap} />
          {t('Peta kecil')}
        </Label>
        <div className="graph-pan" role="group" aria-label={t('Geser silsilah')}>
          {directions.map(([label, Icon, x, y]) => (
            <Button
              variant="ghost"
              size="icon"
              key={label}
              aria-label={t(label)}
              title={t(label)}
              onClick={() => onPan(x, y)}
            >
              <Icon size={18} />
            </Button>
          ))}
        </div>
        <Button variant="ghost" disabled={!canExport} onClick={() => onExport(false)}>
          <ImageDown size={18} />
          {t('Unduh gambar tampilan ini')}
        </Button>
        <Button variant="ghost" disabled={!canExport} onClick={() => onExport(true)}>
          <Printer size={18} />
          {t('Cetak tampilan ini')}
        </Button>
        <ul className="graph-legend" aria-label={t('Keterangan garis')}>
          <li>
            <span className="legend-colors" aria-hidden="true">
              {FAMILY_LINE_COLORS.slice(0, 4).map((color) => (
                <i key={color.light} style={{ background: dark ? color.dark : color.light }} />
              ))}
            </span>
            {t('Satu warna untuk satu keluarga')}
          </li>
          <li>
            <i className="legend-parent" />
            {t('Orang tua & anak')}
          </li>
          <li>
            <i className="legend-partner" />
            {t('Pasangan')}
          </li>
        </ul>
        {canLink && (
          <p className="muted">
            {t('Dengan tetikus, seret anggota ke anggota lain untuk menambah hubungan.')}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
