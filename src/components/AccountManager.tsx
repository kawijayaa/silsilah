'use client';
import { Skeleton } from '@/components/ui/skeleton';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Label } from '@/components/ui/label';
import { useEffect, useState } from 'react';
import { Plus, Pencil, Users, Trash2, LoaderCircle, Smartphone } from 'lucide-react';
import DeviceAccess from './DeviceAccess';
import type { PublicAccount } from '@/lib/accounts';
import type { Summary } from '@/lib/types';
import { api, Field, Modal, PersonPicker } from './shared';
import { confirmAction } from './Confirmation';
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
  const [currentUserId, setCurrentUserId] = useState<string>();
  const [deleting, setDeleting] = useState<string | null>(null);
  const [devices, setDevices] = useState<PublicAccount | null>(null);
  async function remove(account: PublicAccount) {
    if (
      !(await confirmAction(t(`Hapus akun ${account.username}? Akun ini tidak dapat masuk lagi.`)))
    )
      return;
    setDeleting(account.id);
    setError('');
    try {
      await api('/api/accounts', {
        method: 'DELETE',
        body: JSON.stringify({ id: account.id, version: account.version }),
      });
      setRevision((value) => value + 1);
      notify(t('Akun dihapus.'));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDeleting(null);
    }
  }
  useEffect(() => {
    let stale = false;
    setLoading(true);
    setError('');
    api<{ accounts: PublicAccount[]; currentUserId?: string }>('/api/accounts')
      .then((result) => {
        if (!stale) {
          setAccounts(result.accounts);
          setCurrentUserId(result.currentUserId);
        }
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
              <div className="account-row-actions">
                {account.role === 'family' && (
                  <Button
                    variant="ghost"
                    className="icon-button"
                    disabled={loading || !!deleting}
                    aria-label={t(`Perangkat ${account.username}`)}
                    onClick={() => setDevices(account)}
                  >
                    <Smartphone size={18} />
                  </Button>
                )}
                <Button
                  variant="ghost"
                  className="icon-button"
                  disabled={!writable || loading || !!deleting}
                  aria-label={t(`Edit akun ${account.username}`)}
                  onClick={() => setEditing(account)}
                >
                  <Pencil size={18} />
                </Button>
                <Button
                  variant="ghost"
                  className="icon-button danger"
                  disabled={!writable || loading || !!deleting || account.id === currentUserId}
                  aria-label={t(`Hapus akun ${account.username}`)}
                  aria-busy={deleting === account.id}
                  onClick={() => remove(account)}
                >
                  {deleting === account.id ? (
                    <LoaderCircle className="animate-spin" size={18} />
                  ) : (
                    <Trash2 size={18} />
                  )}
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>
      {devices && (
        <DeviceAccess account={devices} writable={writable} onClose={() => setDevices(null)} />
      )}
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
    [members, setMembers] = useState<{ id: string; name: string }[]>(
      (account?.member_ids || []).map((id) => ({ id, name: t('Memuat profil…') })),
    ),
    [memberTouched, setMemberTouched] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const assignmentIds = account?.member_ids || [];
  const [memberBusy, setMemberBusy] = useState(!!assignmentIds.length);
  useEffect(() => {
    if (!assignmentIds.length || memberTouched) {
      setMemberBusy(false);
      return;
    }
    const controller = new AbortController();
    setMemberBusy(true);
    Promise.allSettled(
      assignmentIds.map((id) =>
        api<{ person: Summary }>('/api/family?kind=profile&id=' + encodeURIComponent(id), {
          signal: controller.signal,
        }),
      ),
    )
      .then((results) => {
        if (controller.signal.aborted) return;
        setMembers(
          results.map((result, index) => ({
            id: assignmentIds[index],
            name:
              result.status === 'fulfilled' ? result.value.person.name : t('Profil tidak tersedia'),
          })),
        );
        const failed = results.find((result) => result.status === 'rejected');
        if (failed?.status === 'rejected') setError(failed.reason.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setMemberBusy(false);
      });
    return () => controller.abort();
  }, [account?.id, memberTouched]);
  useProgress(
    username !== (account?.username || '') ||
      !!password ||
      role !== (account?.role || 'family') ||
      active !== (account?.active ?? true) ||
      (memberTouched &&
        JSON.stringify(members.map((member) => member.id)) !== JSON.stringify(assignmentIds)),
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
          memberIds: memberTouched
            ? members.length
              ? members.map((member) => member.id)
              : null
            : undefined,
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
            required={!account && role === 'admin'}
            minLength={10}
            maxLength={128}
            autoComplete="new-password"
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        {role === 'family' && !account && (
          <small className="muted">
            {t('Tanpa kata sandi, anggota masuk melalui undangan perangkat dari daftar akun.')}
          </small>
        )}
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
          <span>{t('Anggota yang ditugaskan (opsional)')}</span>
          <PersonPicker
            onSelect={(person) => {
              if (members.some((member) => member.id === person.id)) return;
              if (members.length >= 50) {
                setError(t('Maksimal 50 anggota per akun.'));
                return;
              }
              setMemberTouched(true);
              setMembers((previous) => [...previous, { id: person.id, name: person.name }]);
            }}
          />
          <small className="muted">
            {t(
              'Tanpa penugasan, pengguna memilih profil sendiri. Pengelola tetap memiliki akses penuh.',
            )}
          </small>
        </div>
        {memberBusy && (
          <Skeleton className="h-12 w-full" role="status" aria-label={t('Memuat profil…')} />
        )}
        {members.map((member) => (
          <div className="selected-account-member" key={member.id}>
            <strong>{member.name}</strong>
            <Button
              variant="ghost"
              type="button"
              className="text-button"
              onClick={() => {
                setMemberTouched(true);
                setMembers((previous) => previous.filter((person) => person.id !== member.id));
                setError('');
              }}
            >
              {t('Hapus')}
            </Button>
          </div>
        ))}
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
