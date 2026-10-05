'use client';
import { useState } from 'react';
import { Upload, Check } from 'lucide-react';
import { api, Field } from './shared';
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
  const [data, setData] = useState<unknown>(null),
    [preview, setPreview] = useState<Preview | null>(null),
    [mode, setMode] = useState('merge'),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [fileName, setFileName] = useState(''),
    [fileKey, setFileKey] = useState(0);
  async function read(file?: File) {
    setPreview(null);
    setData(null);
    setError('');
    setFileName('');
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError(t('Pilih file JSON hingga 10 MB.'));
      return;
    }
    try {
      const parsed = JSON.parse(await file.text());
      setData(parsed);
      setFileName(file.name);
    } catch {
      setError(t('File JSON tidak valid.'));
    }
  }
  async function submit(action: 'preview' | 'apply') {
    if (
      action === 'apply' &&
      mode === 'replace' &&
      !confirm(t('Ganti seluruh silsilah dengan file ini? Unduh salinan JSON terlebih dahulu.'))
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
    <article className="management-card import-card">
      <h2>
        <Upload size={22} />
        {t('Impor JSON')}
      </h2>
      <p>{t('Tambahkan anggota atau pulihkan salinan JSON.')}</p>
      <a className="text-button" href="/contoh-impor.json" download>
        {t('Unduh contoh JSON')}
      </a>
      <Field label={t('Mode impor')}>
        <select
          value={mode}
          disabled={busy}
          onChange={(e) => {
            setMode(e.target.value);
            setPreview(null);
          }}
        >
          <option value="merge">{t('Tambahkan ke silsilah saat ini')}</option>
          <option value="replace">{t('Ganti seluruh silsilah')}</option>
        </select>
      </Field>
      {mode === 'replace' && (
        <p className="error">
          {t('Mengganti semua anggota dan hubungan. Unduh salinan terlebih dahulu.')}
        </p>
      )}
      <Field label={t('Pilih file JSON')}>
        <input
          key={fileKey}
          className="localized-file-input"
          type="file"
          accept=".json,application/json"
          disabled={!writable || busy}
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
      <button
        className="button secondary full"
        disabled={!data || busy || !writable}
        onClick={() => submit('preview')}
      >
        {t(busy ? 'Memeriksa…' : 'Pratinjau impor')}
      </button>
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
          <button
            className="button primary full"
            disabled={busy || !writable}
            onClick={() => submit('apply')}
          >
            <Check size={18} />
            {t(busy ? 'Menyimpan…' : 'Terapkan impor')}
          </button>
        </div>
      )}
    </article>
  );
}
