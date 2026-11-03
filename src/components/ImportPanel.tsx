'use client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { confirmAction } from './Confirmation';
import { useEffect, useState } from 'react';
import { Upload, Check } from 'lucide-react';
import { api, Field, downloadJson } from './shared';
import { beginActivity } from './activity';
import { confirmDiscard, useProgress } from './progress';
import { usePreferences } from './Preferences';
type Preview = {
  revision: number;
  people: number;
  parents: number;
  partners: number;
  names: string[];
};
export default function ImportPanel({
  writable,
  onRefresh,
  notify,
}: {
  writable: boolean;
  onRefresh: () => void;
  notify: (s: string) => void;
}) {
  const { t } = usePreferences();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [data, setData] = useState<unknown>(null),
    [preview, setPreview] = useState<Preview | null>(null),
    [mode, setMode] = useState('merge'),
    [busy, setBusy] = useState(false),
    [exampleBusy, setExampleBusy] = useState(false),
    [error, setError] = useState(''),
    [fileName, setFileName] = useState(''),
    [fileKey, setFileKey] = useState(0);
  useProgress(!!data);
  async function read(file?: File) {
    if (data && !(await confirmDiscard())) return;
    setPreview(null);
    setData(null);
    setError('');
    setFileName('');
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError(t('Pilih file JSON hingga 10 MB.'));
      return;
    }
    setBusy(true);
    const finish = beginActivity();
    try {
      const parsed = JSON.parse(await file.text());
      setData(parsed);
      setFileName(file.name);
    } catch {
      setError(t('File JSON tidak valid.'));
    } finally {
      setBusy(false);
      finish();
    }
  }
  async function submit(action: 'preview' | 'apply') {
    if (
      action === 'apply' &&
      mode === 'replace' &&
      !(await confirmAction(
        t('Ganti seluruh silsilah dengan file ini? Unduh salinan JSON terlebih dahulu.'),
      ))
    )
      return;
    setBusy(true);
    setError('');
    try {
      const result = await api<Preview>('/api/import', {
        method: 'POST',
        body: JSON.stringify({ action, mode, data, revision: preview?.revision }),
      });
      if (action === 'preview') setPreview(result);
      else {
        setPreview(null);
        setData(null);
        setFileName('');
        setFileKey((n) => n + 1);
        onRefresh();
        notify(t('Data keluarga berhasil diimpor.'));
      }
    } catch (e) {
      setError((e as Error).message);
      setPreview(null);
    }
    setBusy(false);
  }
  return (
    <section className="panel import-card">
      <header className="panel-header">
        <h3>
          <Upload size={18} aria-hidden="true" />
          {t('Impor JSON')}
        </h3>
      </header>
      <p className="muted">{t('Tambahkan anggota atau pulihkan salinan JSON.')}</p>
      <Button
        variant="ghost"
        className="text-button"
        aria-busy={exampleBusy}
        disabled={exampleBusy}
        onClick={async () => {
          setExampleBusy(true);
          try {
            await downloadJson('/contoh-impor.json', 'contoh-impor.json');
          } catch (error) {
            setError((error as Error).message);
          } finally {
            setExampleBusy(false);
          }
        }}
      >
        {t(exampleBusy ? 'Mengunduh…' : 'Unduh contoh JSON')}
      </Button>
      <Field label={t('Mode impor')}>
        <NativeSelect
          value={mode}
          aria-busy={busy}
          disabled={busy}
          onChange={async (e) => {
            const nextMode = e.currentTarget.value;
            if (data && !(await confirmDiscard())) return;
            setMode(nextMode);
            setPreview(null);
          }}
        >
          <option value="merge">{t('Tambahkan ke silsilah saat ini')}</option>
          <option value="replace">{t('Ganti seluruh silsilah')}</option>
        </NativeSelect>
      </Field>
      {mode === 'replace' && (
        <p className="error">
          {t('Mengganti semua anggota dan hubungan. Unduh salinan terlebih dahulu.')}
        </p>
      )}
      <Field label={t('Pilih file JSON')}>
        <Input
          key={fileKey}
          className="localized-file-input"
          type="file"
          accept=".json,application/json"
          disabled={!ready || !writable || busy}
          onChange={(e) => read(e.target.files?.[0])}
        />
        <span className="localized-file-display">
          <span className="button secondary">{t('Pilih file JSON')}</span>
          <span>{fileName || t('—')}</span>
        </span>
      </Field>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <Button
        variant="outline"
        className="button secondary full"
        aria-busy={busy}
        disabled={!data || busy || !writable}
        onClick={() => submit('preview')}
      >
        {t(busy ? 'Memeriksa…' : 'Pratinjau impor')}
      </Button>
      {preview && (
        <div className="import-preview" role="status">
          <strong>{fileName}</strong>
          <p>
            {t(
              `${preview.people} anggota baru, ${preview.parents} hubungan orang tua, ${preview.partners} pasangan.`,
            )}
          </p>
          <ul>
            {preview.names.map((name, i) => (
              <li key={i}>{name}</li>
            ))}
          </ul>
          <Button
            variant="default"
            className="button primary full"
            aria-busy={busy}
            disabled={busy || !writable}
            onClick={() => submit('apply')}
          >
            <Check size={18} />
            {t(busy ? 'Menyimpan…' : 'Terapkan impor')}
          </Button>
        </div>
      )}
    </section>
  );
}
