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
import { Search, X, ArrowRight, LoaderCircle } from 'lucide-react';
import type { Summary } from '@/lib/types';
import { photoSource } from '@/lib/photo-reference';
export async function api<T = Record<string, unknown>>(
  url: string,
  options?: RequestInit,
): Promise<T> {
  const finish = beginActivity();
  try {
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
      if (res.status === 401 && !/^\/api\/(auth|passkeys|invites)\b/.test(url)) {
        window.location.href = '/masuk';
      }
      throw Object.assign(
        new Error(
          translate(
            data.error || 'Permintaan belum berhasil.',
            document.documentElement.lang === 'en' ? 'en' : 'id',
          ),
        ),
        { status: res.status, code: data.code as string | undefined },
      );
    }
    return data;
  } finally {
    finish();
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
              : `/api/family?kind=photo&id=${encodeURIComponent(person.id)}&v=${person.version}&size=${size === 'large' ? 'profile' : 'thumbnail'}`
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
  busy = false,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  busy?: boolean;
  wide?: boolean;
}) {
  const { t } = usePreferences();

  return (
    <Dialog
      open
      onOpenChange={async (open) => {
        if (!open && !busy && (await confirmDiscard())) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        className={`modal shadcn-dialog ${wide ? 'wide' : ''}`}
        onEscapeKeyDown={(event) => {
          const openSearch =
            event.target instanceof Element &&
            event.target.closest('.person-picker')?.querySelector('[role="listbox"]');
          if (busy || openSearch) event.preventDefault();
        }}
        onFocusOutside={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => {
          event.preventDefault();
          if (!busy)
            void confirmDiscard().then((confirmed) => {
              if (confirmed) onClose();
            });
        }}
      >
        <header className="modal-heading">
          <DialogTitle>{title}</DialogTitle>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="icon-button"
            aria-label={t('Tutup')}
            disabled={busy}
            onClick={onClose}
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
    `/api/family?kind=profile&id=${encodeURIComponent(id)}`,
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
}: {
  person: Summary | null;
  onChange: (person: Summary | null) => void;
  label: string;
  placeholder?: string;
}) {
  const { t } = usePreferences();
  if (!person) return <PersonPicker compact placeholder={placeholder} onSelect={onChange} />;
  return (
    <span className="person-choice">
      <strong>{person.name}</strong>
      <Button
        type="button"
        variant="ghost"
        className="icon-button"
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
    setResults([]);
    setTotal(0);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api<{ people: Summary[]; total: number }>(
        `/api/family?kind=search${scope ? '&scope=identity' : ''}&q=${encodeURIComponent(query)}`,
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
  const choose = (p: Summary) => {
    onSelect(p);
    setOpen(false);
    setQuery('');
  };
  return (
    <div className={`person-picker ${compact ? 'compact' : ''}`} ref={root}>
      <div className="search-field">
        <Search size={20} />
        <Input
          disabled={!ready}
          type="search"
          className="shadow-none focus-visible:ring-0 focus-visible:border-transparent"
          autoFocus={autoFocus}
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
            if (e.key === 'Enter' && open && results.length && !busy) {
              e.preventDefault();
              choose(results[Math.max(0, active)]);
            }
          }}
        />
        {busy ? (
          <LoaderCircle className="spin" size={18} />
        ) : query ? (
          <Button
            variant="ghost"
            type="button"
            aria-label={t('Hapus pencarian')}
            className="small-icon"
            onClick={() => setQuery('')}
          >
            <X size={18} />
          </Button>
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
            <p className="error" role="alert">
              {error}
            </p>
          ) : !busy && !results.length ? (
            <p className="empty-small">{t('Coba nama lain atau nama panggilan.')}</p>
          ) : (
            results.map((p, i) => (
              <Button
                variant="ghost"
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
                </span>
                <ArrowRight size={17} />
              </Button>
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
