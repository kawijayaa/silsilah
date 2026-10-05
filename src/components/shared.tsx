'use client';
import { translate } from '@/lib/i18n';
import { usePreferences } from './Preferences';
import { useEffect, useId, useRef, useState } from 'react';
import { Search, X, ArrowRight, LoaderCircle } from 'lucide-react';
import type { Summary } from '@/lib/types';
export async function api<T = Record<string, unknown>>(
  url: string,
  options?: RequestInit,
): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      ...(options?.body ? { 'Content-Type': 'application/json' } : {}),
      ...options?.headers,
    },
    cache: 'no-store',
  });
  const data = await res.json();
  if (!res.ok) {
    if (res.status === 401 && url !== '/api/auth') {
      window.location.href = '/masuk';
    }
    throw new Error(
      translate(
        data.error || 'Permintaan belum berhasil.',
        document.documentElement.lang === 'en' ? 'en' : 'id',
      ),
    );
  }
  return data;
}
export function Avatar({
  person,
  size = 'normal',
}: {
  person: Pick<Summary, 'id' | 'name' | 'hasPhoto' | 'version'>;
  size?: 'small' | 'normal' | 'large';
}) {
  const initials = person.name
      .split(' ')
      .slice(0, 2)
      .map((s) => s[0])
      .join(''),
    color = [...person.id].reduce((a, c) => a + c.charCodeAt(0), 0) % 5;
  return (
    <span className={`avatar ${size} avatar-${color}`}>
      {person.hasPhoto ? (
        <img
          alt=""
          src={`/api/family?kind=photo&id=${encodeURIComponent(person.id)}&v=${person.version}`}
          loading="lazy"
        />
      ) : (
        initials
      )}
    </span>
  );
}
export function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const { t, locale } = usePreferences();

  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? 'wide' : ''}`}
      onCancel={onClose}
      aria-labelledby={heading}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <header className="modal-heading">
        <h2 id={heading}>{title}</h2>
        <button className="icon-button" aria-label={t('Tutup')} onClick={onClose}>
          <X size={22} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function PersonPicker({
  onSelect,
  placeholder = 'Cari nama atau nama panggilan…',
  autoFocus = false,
  compact = false,
}: {
  onSelect: (p: Summary) => void;
  placeholder?: string;
  autoFocus?: boolean;
  compact?: boolean;
}) {
  const { t, locale } = usePreferences();

  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [query, setQuery] = useState(''),
    [results, setResults] = useState<Summary[]>([]),
    [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [active, setActive] = useState(-1),
    [total, setTotal] = useState(0);
  const root = useRef<HTMLDivElement>(null),
    seq = useRef(0),
    listId = useId();
  useEffect(() => {
    const listener = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', listener);
    return () => document.removeEventListener('mousedown', listener);
  }, []);
  useEffect(() => {
    const n = ++seq.current;
    setActive(-1);
    setError('');
    if (!query.trim()) {
      setResults([]);
      setTotal(0);
      setBusy(false);
      return;
    }
    setBusy(true);
    const timer = setTimeout(() => {
      api<{ people: Summary[]; total: number }>(
        `/api/family?kind=search&q=${encodeURIComponent(query)}`,
      )
        .then((r) => {
          if (seq.current === n) {
            setResults(r.people);
            setTotal(r.total);
            setBusy(false);
          }
        })
        .catch((e) => {
          if (seq.current === n) {
            setError(e.message);
            setBusy(false);
          }
        });
    }, 180);
    return () => clearTimeout(timer);
  }, [query]);
  const choose = (p: Summary) => {
    onSelect(p);
    setOpen(false);
    setQuery('');
  };
  return (
    <div className={`person-picker ${compact ? 'compact' : ''}`} ref={root}>
      <div className="search-field">
        <Search size={20} />
        <input
          disabled={!ready}
          type="search"
          autoFocus={autoFocus}
          placeholder={t(placeholder)}
          aria-label={t(placeholder)}
          value={query}
          role="combobox"
          aria-expanded={open && !!query.trim()}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
              return;
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((i) => Math.min(i + 1, results.length - 1));
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((i) => Math.max(i - 1, 0));
            }
            if (e.key === 'Enter' && results.length && !busy) {
              e.preventDefault();
              choose(results[Math.max(0, active)]);
            }
          }}
        />
        {busy ? (
          <LoaderCircle className="spin" size={18} />
        ) : query ? (
          <button
            aria-label={t('Hapus pencarian')}
            className="small-icon"
            onClick={() => setQuery('')}
          >
            <X size={18} />
          </button>
        ) : (
          <span className="search-hint">{t('Cari')}</span>
        )}
      </div>
      {open && query.trim() && (
        <div
          className="search-results"
          id={listId}
          role="listbox"
          aria-label={t('Hasil pencarian')}
        >
          <div className="result-caption" role="status">
            {busy
              ? t('Mencari anggota…')
              : error
                ? t('Pencarian belum berhasil')
                : t(`${total} anggota ditemukan`)}
          </div>
          {error ? (
            <p className="error">{error}</p>
          ) : !busy && !results.length ? (
            <p className="empty-small">{t('Coba nama lain atau nama panggilan.')}</p>
          ) : (
            results.map((p, i) => (
              <button
                key={p.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className={`search-result ${i === active ? 'active' : ''}`}
                onClick={() => choose(p)}
              >
                <Avatar person={p} size="small" />
                <span>
                  <strong>{p.name}</strong>
                  <small>
                    {[p.nickname, p.dob.slice(0, 4), p.residence].filter(Boolean).join(' · ') ||
                      t('Anggota keluarga')}
                  </small>
                </span>
                <ArrowRight size={17} />
              </button>
            ))
          )}
          {total > 20 && (
            <p className="empty-small">
              {t('Tampilkan nama yang lebih lengkap untuk mempersempit hasil.')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
export function Loading({ text = 'Memuat…' }: { text?: string }) {
  const { t } = usePreferences();
  return (
    <div className="loading">
      <LoaderCircle className="spin" size={24} />
      <span>{t(text)}</span>
    </div>
  );
}

export function ProfileDialog({
  children,
  onClose,
}: {
  children: React.ReactNode;
  onClose: () => void;
}) {
  const { t, locale } = usePreferences();

  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="profile-overlay"
      aria-label={t('Profil anggota keluarga')}
      onCancel={onClose}
    >
      {children}
    </dialog>
  );
}
