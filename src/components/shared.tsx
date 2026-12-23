'use client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { beginActivity } from './activity';
import { confirmDiscard } from './progress';
import { translate } from '@/lib/i18n';
import { usePreferences } from './Preferences';
import { Children, isValidElement, useEffect, useId, useRef, useState } from 'react';
import { Search, X, LoaderCircle } from 'lucide-react';
import type { Summary } from '@/lib/types';
import { photoSource } from '@/lib/photo-reference';
export const currentLocale = () => (document.documentElement.lang === 'en' ? 'en' : 'id');
export async function api<T = Record<string, unknown>>(
  url: string,
  { silent, ...options }: RequestInit & { silent?: boolean } = {},
): Promise<T> {
  const finish = silent ? undefined : beginActivity();
  try {
    let res: Response;
    try {
      res = await fetch(url, {
        ...options,
        headers: {
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...options.headers,
        },
        cache: 'no-store',
      });
    } catch (e) {
      if (options.signal?.aborted) throw e;
      throw new Error(
        translate('Tidak dapat terhubung. Periksa koneksi internet Anda.', currentLocale()),
      );
    }
    const data = await res.json().catch((e) => {
      if (options.signal?.aborted) throw e;
      return null;
    });
    if (!res.ok || data === null) {
      if (res.status === 401 && !/^\/api\/(sesi|kunci-sandi|undangan)\b/.test(url)) {
        const here = window.location.pathname + window.location.search;
        window.location.href =
          here === '/' ? '/masuk' : `/masuk?lanjut=${encodeURIComponent(here)}`;
      }
      throw Object.assign(
        new Error(
          translate(
            data?.error || 'Server sedang bermasalah. Coba lagi sebentar lagi.',
            currentLocale(),
          ),
        ),
        {
          status: res.status,
          code: data?.code as string | undefined,
          field: data?.field as string | undefined,
        },
      );
    }
    return data;
  } finally {
    finish?.();
  }
}
export async function downloadJson(url: string, filename: string) {
  const data = await api(url);
  const objectUrl = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
  );
  try {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
}
export function Avatar({
  person,
  size = 'normal',
}: {
  person: Pick<Summary, 'id' | 'name' | 'hasPhoto' | 'version' | 'photoRef'>;
  size?: 'small' | 'normal' | 'large';
}) {
  const [failedPhoto, setFailedPhoto] = useState('');
  const photoKey = `${person.id}:${person.photoRef || person.version}:${size}`;
  const initials = person.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => Array.from(s)[0])
      .join(''),
    color = [...person.id].reduce((a, c) => a + c.charCodeAt(0), 0) % 5;
  return (
    <span className={`avatar ${size} avatar-${color}`}>
      {person.hasPhoto && failedPhoto !== photoKey ? (
        <img
          alt=""
          key={photoKey}
          // A cached image can finish before React attaches onLoad; check on mount
          // so it does not stay at opacity 0.
          ref={(img) => {
            if (img?.complete && img.naturalWidth) img.classList.add('loaded');
          }}
          onLoad={(e) => e.currentTarget.classList.add('loaded')}
          onError={() => setFailedPhoto(photoKey)}
          src={
            person.photoRef
              ? photoSource(person.photoRef, size === 'large' ? 'profile' : 'thumbnail')
              : `/api/keluarga?jenis=foto&id=${encodeURIComponent(person.id)}&v=${person.version}&ukuran=${size === 'large' ? 'besar' : 'kecil'}`
          }
          loading="lazy"
          draggable={false}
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
  search = false,
  busy = false,
  guard = true,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  busy?: boolean;
  wide?: boolean;
  /** For a dialog that only looks someone up: the results may hang below it. */
  search?: boolean;
  /** Set to false when closing loses nothing, even if a form underneath has changes. */
  guard?: boolean;
}) {
  const { t } = usePreferences();
  const close = async () => {
    if (!busy && (!guard || (await confirmDiscard()))) onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) void close();
      }}
    >
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        className={`modal shadcn-dialog ${wide ? 'wide' : ''} ${search ? 'search-modal' : ''}`}
        onEscapeKeyDown={(event) => {
          const openSearch =
            event.target instanceof Element &&
            event.target.closest('.person-picker')?.querySelector('[role="listbox"]');
          if (busy || openSearch) event.preventDefault();
        }}
        onFocusOutside={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => {
          event.preventDefault();
          void close();
        }}
      >
        <header className="modal-heading">
          <DialogTitle>{title}</DialogTitle>
          <Button
            type="button"
            variant="ghost"
            size="icon"

            aria-label={t('Tutup')}
            disabled={busy}
            onClick={close}
          >
            <X size={22} />
          </Button>
        </header>
        {children}
      </DialogContent>
    </Dialog>
  );
}
/** The partner to suggest as a child's other parent: only an unambiguous current one. */
export async function soleCurrentPartner(id: string) {
  const { partners } = await api<{ partners: { person: Summary; former: boolean }[] }>(
    `/api/keluarga?jenis=profil&id=${encodeURIComponent(id)}`,
  );
  const current = partners.filter((partner) => !partner.former);
  return current.length === 1 ? current[0].person : null;
}
/** Search for a member, then show who was chosen with a way to change it. */
export function PersonChoice({
  person,
  onChange,
  label,
  placeholder = 'Cari anggota…',
  autoFocus = false,
}: {
  person: Summary | null;
  onChange: (person: Summary | null) => void;
  label: string;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const { t } = usePreferences();
  if (!person)
    return (
      <PersonPicker compact autoFocus={autoFocus} placeholder={placeholder} onSelect={onChange} />
    );
  return (
    <span className="person-choice">
      <strong>{person.name}</strong>
      <Button
        size="icon"
        type="button"
        variant="ghost"

        aria-label={`${t('Ganti')}: ${label}`}
        onClick={() => onChange(null)}
      >
        <X size={16} />
      </Button>
    </span>
  );
}
/** Ignores case, accents and spacing when comparing names for likely duplicates. */
export const comparableName = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('id-ID')
    .replace(/\s+/g, ' ')
    .trim();
export function PersonPicker({
  onSelect,
  placeholder = 'Cari nama atau nama panggilan…',
  scope,
  autoFocus = false,
  compact = false,
}: {
  onSelect: (p: Summary) => void;
  placeholder?: string;
  scope?: 'identity';
  autoFocus?: boolean;
  compact?: boolean;
}) {
  const { t } = usePreferences();

  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  // The input starts disabled, so the autoFocus attribute alone cannot focus it.
  useEffect(() => {
    if (ready && autoFocus) input.current?.focus();
  }, [ready]);
  const [query, setQuery] = useState(''),
    [results, setResults] = useState<(Summary & { parents?: string[] })[]>([]),
    [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [active, setActive] = useState(-1),
    [total, setTotal] = useState(0);
  const root = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null),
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
    setResults([]);
    setTotal(0);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api<{ people: typeof results; total: number }>(
        `/api/keluarga?jenis=cari${scope ? '&untuk=identitas' : ''}&kata=${encodeURIComponent(query)}`,
        { signal: controller.signal },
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
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, scope]);
  useEffect(() => {
    if (active >= 0)
      document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, listId]);
  const choose = (p: Summary) => {
    onSelect(p);
    setOpen(false);
    setQuery('');
  };
  return (
    <div
      className={`person-picker ${compact ? 'compact' : ''}`}
      ref={root}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <div className="search-field">
        <Search size={20} />
        <Input
          ref={input}
          disabled={!ready}
          type="search"
          className="shadow-none focus-visible:ring-0 focus-visible:border-transparent"
          placeholder={t(placeholder)}
          aria-label={t(placeholder)}
          value={query}
          role="combobox"
          aria-expanded={open && !!query.trim()}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            open && !busy && active >= 0 && active < results.length
              ? `${listId}-${active}`
              : undefined
          }
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && open && query.trim()) {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
              return;
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setOpen(true);
              setActive((i) => Math.min(i + 1, results.length - 1));
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((i) => Math.max(i - 1, 0));
            }
            if (e.key === 'Enter') {
              e.preventDefault();
              if (open && results.length && !busy) choose(results[Math.max(0, active)]);
            }
          }}
        />
        {busy ? (
          <LoaderCircle className="spin" size={18} />
        ) : (
          query && (
            <Button
              size="icon"
              variant="ghost"
              type="button"
              aria-label={t('Hapus pencarian')}

              onClick={() => setQuery('')}
            >
              <X size={18} />
            </Button>
          )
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
                ? t('Pencarian gagal')
                : t(`${total} anggota ditemukan`)}
          </div>
          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : !busy && !results.length ? (
            <p className="empty-small">{t('Coba nama lain atau nama panggilan.')}</p>
          ) : (
            results.map((p, i) => (
              <Button
                variant="bare"
                type="button"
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
                  {!!p.parents?.length && <small>{t(`Anak dari ${p.parents.join(' & ')}`)}</small>}
                </span>
              </Button>
            ))
          )}
          {total > 20 && (
            <p className="empty-small">
              {t('Ketik nama yang lebih lengkap untuk mempersempit hasil.')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
export function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  const required = Children.toArray(children).some(
    (child) => isValidElement<{ required?: boolean }>(child) && child.props.required,
  );
  return (
    <Label className="field">
      <span>
        {label}
        {required && !label.includes('*') && <span className="required-mark" aria-hidden="true" />}
      </span>
      {children}
      {error && (
        <small className="field-error" role="alert">
          {error}
        </small>
      )}
    </Label>
  );
}
export function GraphLoading({ text = 'Memuat silsilah…' }: { text?: string }) {
  const { t } = usePreferences();
  return (
    <div className="graph-loading" role="status" aria-live="polite">
      <div className="graph-loading-card">
        <LoaderCircle className="spin" size={44} aria-hidden="true" />
        <strong>{t(text)}</strong>
      </div>
    </div>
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
  const { t } = usePreferences();

  return (
    <Dialog
      open
      onOpenChange={async (open) => {
        if (!open && (await confirmDiscard())) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        className="profile-overlay shadcn-profile top-0 left-0 translate-x-0 translate-y-0"
      >
        <DialogTitle className="sr-only">{t('Profil anggota keluarga')}</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  );
}
