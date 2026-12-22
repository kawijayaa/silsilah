'use client';
import { useState } from 'react';
import { Plus, Pencil, Trash2, X } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Checkbox } from './ui/checkbox';
import { Modal, Field, PersonPicker, api } from './shared';
import SectionHeader from './SectionHeader';
import { usePreferences } from './Preferences';
import { confirmAction } from './Confirmation';
import { useProgress } from './progress';
import type { BranchView } from '@/lib/branches';
import type { Summary } from '@/lib/types';
import { formatFamilyName } from '@/lib/i18n';
export default function BranchManager({
  branches,
  writable,
  onRefresh,
  notify,
}: {
  branches: BranchView[];
  writable: boolean;
  onRefresh: () => void;
  notify: (message: string) => void;
}) {
  const { t, locale } = usePreferences();
  const [editing, setEditing] = useState<BranchView | null | undefined>();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function remove(branch: BranchView) {
    if (
      !(await confirmAction(t('Hapus cabang keluarga ini? Anggota dan hubungan tetap tersimpan.'), {
        title: 'Hapus cabang',
        action: 'Hapus cabang',
        danger: true,
      }))
    )
      return;
    setBusy(true);
    setError('');
    try {
      await api('/api/branches', {
        method: 'POST',
        body: JSON.stringify({ action: 'delete', id: branch.id, version: branch.version }),
      });
      onRefresh();
      notify(t('Cabang keluarga dihapus.'));
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="branch-manager">
      <SectionHeader
        title={t('Cabang keluarga')}
        description={t(
          'Kelompokkan keturunan seorang leluhur agar silsilah dapat disaring per cabang.',
        )}
      >
        <Button
          type="button"

          disabled={!writable || busy}
          onClick={() => setEditing(null)}
        >
          <Plus size={18} />
          {t('Tambah cabang')}
        </Button>
      </SectionHeader>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!branches.length ? (
        <p className="table-empty">{t('Belum ada cabang keluarga.')}</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{t('Nama cabang')}</th>
                <th scope="col">{t('Pendiri')}</th>
                <th scope="col" className="numeric">
                  {t('Anggota aktif')}
                </th>
                <th scope="col">
                  <span className="sr-only">{t('Tindakan')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {branches.map((branch) => (
                <tr className="branch-row" key={branch.id}>
                  <td data-label={t('Nama cabang')}>
                    <strong>{formatFamilyName(branch.name, locale)}</strong>
                    {branch.includeSpouses && (
                      <small className="cell-note">{t('Termasuk pasangan')}</small>
                    )}
                  </td>
                  <td data-label={t('Pendiri')}>
                    {branch.founders.map((person) => person.name).join(', ') || '—'}
                  </td>
                  <td data-label={t('Anggota aktif')} className="numeric">
                    {t(`${branch.count} anggota aktif`)}
                  </td>
                  <td className="row-actions">
                    <Button
                      size="icon"
                      variant="ghost"

                      aria-label={`${t('Edit cabang')} ${formatFamilyName(branch.name, locale)}`}
                      title={t('Edit cabang')}
                      disabled={!writable || busy}
                      onClick={() => setEditing(branch)}
                    >
                      <Pencil size={18} />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="text-destructive"
                      aria-label={`${t('Hapus cabang')} ${formatFamilyName(branch.name, locale)}`}
                      title={t('Hapus cabang')}
                      disabled={!writable || busy}
                      onClick={() => remove(branch)}
                    >
                      <Trash2 size={18} />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing !== undefined && (
        <BranchEditor
          key={editing?.id || 'new'}
          branch={editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            onRefresh();
            notify(t('Cabang keluarga disimpan.'));
          }}
        />
      )}
    </div>
  );
}
function BranchEditor({
  branch,
  onClose,
  onSaved,
}: {
  branch: BranchView | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = usePreferences();
  const [name, setName] = useState(branch?.name || ''),
    [founders, setFounders] = useState<Summary[]>(branch?.founders || []),
    [includeSpouses, setIncludeSpouses] = useState(branch?.includeSpouses ?? false);
  const [dirty, setDirty] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useProgress(dirty);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (!founders.length) {
      setError(t('Pilih setidaknya satu anggota pendiri.'));
      return;
    }
    setBusy(true);
    try {
      await api('/api/branches', {
        method: 'POST',
        body: JSON.stringify({
          action: 'save',
          branch: {
            id: branch?.id,
            version: branch?.version,
            name,
            founderIds: founders.map((person) => person.id),
            includeSpouses,
          },
        }),
      });
      onSaved();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={t(branch ? 'Edit cabang' : 'Tambah cabang')} onClose={onClose} busy={busy}>
      <form className="branch-form" onSubmit={save}>
        <Field label={t('Nama cabang')}>
          <Input
            required
            maxLength={120}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setDirty(true);
            }}
          />
        </Field>
        <div className="field">
          <Label>
            {t('Anggota pendiri')}
            <span className="required-mark" aria-hidden="true" />
          </Label>
          <small>
            {t('Pilih leluhur atau pasangan leluhur. Keturunan menjadi anggota secara otomatis.')}
          </small>
          {founders.map((person) => (
            <div className="branch-founder" key={person.id}>
              <span>{person.name}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`${t('Hapus pendiri')} ${person.name}`}
                onClick={() => {
                  setFounders(founders.filter((founder) => founder.id !== person.id));
                  setDirty(true);
                }}
              >
                <X size={18} />
              </Button>
            </div>
          ))}
          {founders.length < 2 && (
            <PersonPicker
              placeholder="Cari anggota pendiri…"
              onSelect={(person) => {
                if (!founders.some((founder) => founder.id === person.id)) {
                  setFounders([...founders, person]);
                  setDirty(true);
                }
              }}
            />
          )}
        </div>
        <Label className="checkbox">
          <Checkbox
            checked={includeSpouses}
            onCheckedChange={(value) => {
              setIncludeSpouses(value === true);
              setDirty(true);
            }}
          />
          {t('Sertakan pasangan saat ini')}
        </Label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <Button type="submit" disabled={busy} aria-busy={busy}>
            {t(busy ? 'Menyimpan…' : 'Simpan cabang')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
