'use client';
import { Skeleton } from '@/components/ui/skeleton';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Label } from '@/components/ui/label';
import { useEffect, useState } from 'react';
import { Plus, Pencil, Users } from 'lucide-react';
import type { PublicAccount } from '@/lib/accounts';
import type { Summary } from '@/lib/types';
import { api, Field, Modal, PersonPicker } from './shared';
import { confirmDiscard, useProgress } from './progress';
import { usePreferences } from './Preferences';
export default function AccountManager({
  writable,
  notify,
}: {
  writable: boolean;
  notify: (text: string) => void;
}) {
  const { t } = usePreferences();
  const [accounts, setAccounts] = useState<PublicAccount[]>([]),
    [editing, setEditing] = useState<PublicAccount | null | undefined>(undefined),
    [error, setError] = useState(''),
    [revision, setRevision] = useState(0),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    let stale = false;
    setLoading(true);
    setError('');
    api<{ accounts: PublicAccount[] }>('/api/accounts')
      .then((result) => {
        if (!stale) setAccounts(result.accounts);
      })
      .catch((e) => {
        if (!stale) setError(e.message);
      })
      .finally(() => {
        if (!stale) setLoading(false);
      });
    return () => {
      stale = true;
    };
  }, [revision]);
  return (
    <article className="management-card accounts-card">
      <div className="account-card-heading">
        <h2>
          <Users size={22} />
          {t('Akun')}
        </h2>
        <Button
          variant="outline"
          className="button secondary"
          disabled={!writable}
          onClick={() => setEditing(null)}
        >
          <Plus size={18} />
          {t('Tambah akun')}
        </Button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
          <Button
            variant="outline"
            className="button secondary"
            onClick={() => setRevision((value) => value + 1)}
          >
            {t('Coba lagi')}
          </Button>
        </p>
      )}
      {loading && (
        <Skeleton
          className="skeleton skeleton-panel"
          role="status"
          aria-label={t('Memuat akun…')}
        />
      )}
      <div className="account-list">
        {accounts.map((account) => (
          <div className="account-row" key={account.id}>
            <div>
              <strong>{account.username}</strong>
              <small>
                {t(account.role === 'admin' ? 'Pengelola' : 'Keluarga')} ·{' '}
                {t(account.active ? 'Aktif' : 'Nonaktif')}
                {account.source === 'environment' ? ` · ${t('Dari env')}` : ''}
              </small>
            </div>
            {account.source === 'database' && (
              <Button
                variant="ghost"
                className="icon-button"
                disabled={!writable || loading}
                aria-label={t(`Edit akun ${account.username}`)}
                onClick={() => setEditing(account)}
              >
                <Pencil size={18} />
              </Button>
            )}
          </div>
        ))}
      </div>
      {editing !== undefined && (
        <AccountEditor
          account={editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            setRevision((r) => r + 1);
            notify(t('Akun disimpan.'));
          }}
        />
      )}
    </article>
  );
}
function AccountEditor({
  account,
  onClose,
  onSaved,
}: {
  account: PublicAccount | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = usePreferences();
  const [username, setUsername] = useState(account?.username || ''),
    [password, setPassword] = useState(''),
    [role, setRole] = useState(account?.role || 'family'),
    [active, setActive] = useState(account?.active ?? true),
    [member, setMember] = useState<Summary | null>(null),
    [memberTouched, setMemberTouched] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [memberBusy, setMemberBusy] = useState(!!account?.member_id);
  useEffect(() => {
    if (!account?.member_id || memberTouched) {
      setMemberBusy(false);
      return;
    }
    const controller = new AbortController();
    setMemberBusy(true);
    api<{ person: Summary }>(
      '/api/family?kind=profile&id=' + encodeURIComponent(account.member_id),
      { signal: controller.signal },
    )
      .then((result) => {
        if (!controller.signal.aborted) setMember(result.person);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setMemberBusy(false);
      });
    return () => controller.abort();
  }, [account?.member_id, memberTouched]);
  useProgress(
    username !== (account?.username || '') ||
      !!password ||
      role !== (account?.role || 'family') ||
      active !== (account?.active ?? true) ||
      (memberTouched && (member?.id || null) !== (account?.member_id || null)),
  );
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/api/accounts', {
        method: 'POST',
        body: JSON.stringify({
          action: account ? 'update' : 'create',
          id: account?.id,
          version: account?.version,
          username,
          password: password || undefined,
          role,
          active,
          // Omit an untouched assignment so the API preserves it, including an
          // archived member whose profile can no longer be loaded.
          memberId: memberTouched ? member?.id || null : undefined,
        }),
      });
      onSaved();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <Modal title={t(account ? 'Edit akun' : 'Tambah akun')} onClose={onClose} busy={busy}>
      <form className="account-form" onSubmit={save}>
        <Field label={t('Nama pengguna')}>
          <Input
            value={username}
            readOnly={!!account}
            required
            pattern="[a-z0-9][a-z0-9._-]{2,49}"
            minLength={3}
            maxLength={50}
            autoComplete="off"
            onChange={(e) => setUsername(e.target.value.toLowerCase())}
          />
        </Field>
        <Field label={t(account ? 'Kata sandi baru (opsional)' : 'Kata sandi')}>
          <Input
            type="password"
            value={password}
            required={!account}
            minLength={10}
            maxLength={128}
            autoComplete="new-password"
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <Field label={t('Peran')}>
          <NativeSelect
            value={role}
            onChange={(e) => setRole(e.target.value as 'family' | 'admin')}
          >
            <option value="family">{t('Keluarga')}</option>
            <option value="admin">{t('Pengelola')}</option>
          </NativeSelect>
        </Field>
        <div className="field">
          <span>{t('Anggota bawaan (opsional)')}</span>
          <PersonPicker
            onSelect={(p) => {
              setMemberTouched(true);
              setMember(p);
            }}
          />
        </div>
        {memberBusy && (
          <Skeleton className="h-12 w-full" role="status" aria-label={t('Memuat profil…')} />
        )}
        {(member || (!memberBusy && !memberTouched && account?.member_id)) && (
          <div className="selected-account-member">
            <strong>{member?.name || t('Profil tidak tersedia')}</strong>
            <Button
              variant="ghost"
              type="button"
              className="text-button"
              onClick={() => {
                setMemberTouched(true);
                setMember(null);
                setError('');
              }}
            >
              {t('Hapus')}
            </Button>
          </div>
        )}
        <Label className="checkbox">
          <Checkbox checked={active} onCheckedChange={(value) => setActive(value === true)} />
          {t('Aktif')}
        </Label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="editor-actions">
          <Button
            variant="outline"
            type="button"
            className="button secondary"
            onClick={async () => {
              if (await confirmDiscard()) onClose();
            }}
          >
            {t('Batal')}
          </Button>
          <Button
            variant="default"
            className="button primary"
            aria-busy={busy}
            disabled={busy}
            type="submit"
          >
            {t(busy ? 'Menyimpan…' : 'Simpan akun')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
