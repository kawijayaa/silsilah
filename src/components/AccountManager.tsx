'use client';
import { useEffect, useState } from 'react';
import { Plus, Pencil, Users } from 'lucide-react';
import type { PublicAccount } from '@/lib/accounts';
import type { Summary } from '@/lib/types';
import { api, Field, Modal, PersonPicker } from './shared';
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
    [revision, setRevision] = useState(0);
  useEffect(() => {
    let stale = false;
    api<{ accounts: PublicAccount[] }>('/api/accounts')
      .then((result) => {
        if (!stale) setAccounts(result.accounts);
      })
      .catch((e) => {
        if (!stale) setError(e.message);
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
        <button className="button secondary" disabled={!writable} onClick={() => setEditing(null)}>
          <Plus size={18} />
          {t('Tambah akun')}
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="account-list">
        {accounts.map((account) => (
          <div className="account-row" key={account.id}>
            <div>
              <strong>{account.username}</strong>
              <small>
                {account.role === 'admin' ? 'Admin' : 'Family'} ·{' '}
                {t(account.active ? 'Aktif' : 'Nonaktif')}
                {account.source === 'environment' ? ` · ${t('Dari env')}` : ''}
              </small>
            </div>
            {account.source === 'database' && (
              <button
                className="icon-button"
                disabled={!writable}
                aria-label={t(`Edit akun ${account.username}`)}
                onClick={() => setEditing(account)}
              >
                <Pencil size={18} />
              </button>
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
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    if (account?.member_id)
      api<{ person: Summary }>(
        '/api/family?kind=profile&id=' + encodeURIComponent(account.member_id),
      )
        .then((result) => setMember(result.person))
        .catch(() => {});
  }, [account?.member_id]);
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
          memberId: member?.id || null,
        }),
      });
      onSaved();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <Modal title={t(account ? 'Edit akun' : 'Tambah akun')} onClose={onClose}>
      <form className="account-form" onSubmit={save}>
        <Field label={t('Nama pengguna')}>
          <input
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
          <input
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
          <select value={role} onChange={(e) => setRole(e.target.value as 'family' | 'admin')}>
            <option value="family">Family</option>
            <option value="admin">Admin</option>
          </select>
        </Field>
        <div className="field">
          <span>{t('Anggota bawaan (opsional)')}</span>
          <PersonPicker onSelect={setMember} />
        </div>
        {member && (
          <div className="selected-account-member">
            <strong>{member.name}</strong>
            <button type="button" className="text-button" onClick={() => setMember(null)}>
              {t('Hapus')}
            </button>
          </div>
        )}
        <label className="checkbox">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          {t('Aktif')}
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="editor-actions">
          <button type="button" className="button secondary" onClick={onClose}>
            {t('Batal')}
          </button>
          <button className="button primary" disabled={busy} type="submit">
            {t(busy ? 'Menyimpan…' : 'Simpan akun')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
