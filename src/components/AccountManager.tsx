'use client';
import { Skeleton } from '@/components/ui/skeleton';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Label } from '@/components/ui/label';
import { useEffect, useRef, useState } from 'react';
import { Plus, Pencil, Trash2, LoaderCircle, Smartphone, Fingerprint } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import SectionHeader from './SectionHeader';
import DeviceAccess from './DeviceAccess';
import type { PublicAccount } from '@/lib/accounts';
import type { Summary } from '@/lib/types';
import { isHousehold, MAX_ACCOUNT_MEMBERS } from '@/lib/member-access';
import BulkInvites from './BulkInvites';
import { suggestUsername } from '@/lib/usernames';
import { api, Field, Modal, PersonPicker } from './shared';
import { confirmAction } from './Confirmation';
import { confirmDiscard, useProgress } from './progress';
import { usePreferences } from './Preferences';
type MemberChoice = { id: string; name: string };
type AccountRow = PublicAccount & { members?: { id: string; name: string | null }[] };
type Relatives = Record<'partners' | 'children' | 'parents', MemberChoice[]>;
type ProfileRelations = {
  links: { parent: string; child: string; person: Summary }[];
  partners: { former: boolean; person: Summary }[];
};
const relativeGroups = [
  ['partners', 'Pasangan'],
  ['children', 'Anak'],
  ['parents', 'Orang tua'],
] as const;
export default function AccountManager({
  writable,
  notify,
}: {
  writable: boolean;
  notify: (text: string) => void;
}) {
  const { t } = usePreferences();
  const [accounts, setAccounts] = useState<AccountRow[]>([]),
    [editing, setEditing] = useState<AccountRow | null | undefined>(undefined),
    [error, setError] = useState(''),
    [revision, setRevision] = useState(0),
    [loading, setLoading] = useState(true);
  const [currentUserId, setCurrentUserId] = useState<string>();
  const [deleting, setDeleting] = useState<string | null>(null);
  const [devices, setDevices] = useState<AccountRow | null>(null);
  const [bulk, setBulk] = useState(false);
  const [ending, setEnding] = useState(false);
  const [query, setQuery] = useState('');
  async function endFamilySessions() {
    if (
      !(await confirmAction(
        t(
          'Keluarkan semua anggota keluarga dari semua perangkat? Setiap perangkat pribadi harus diundang ulang.',
        ),
        { title: 'Akhiri semua sesi keluarga', action: 'Akhiri semua sesi', danger: true },
      ))
    )
      return;
    setEnding(true);
    setError('');
    try {
      await api('/api/access', { method: 'POST', body: JSON.stringify({ action: 'revoke' }) });
      notify(t('Semua sesi keluarga diakhiri.'));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEnding(false);
    }
  }
  async function remove(account: PublicAccount) {
    if (
      !(await confirmAction(t(`Hapus akun ${account.username}? Akun ini tidak dapat masuk lagi.`), {
        title: 'Hapus akun',
        action: 'Hapus akun',
        danger: true,
      }))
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
    api<{ accounts: AccountRow[]; currentUserId?: string }>('/api/accounts')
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
  const needle = query.trim().toLowerCase();
  const visible = needle
    ? accounts.filter((account) =>
        [account.username, ...(account.members || []).map((member) => member.name || '')]
          .join(' ')
          .toLowerCase()
          .includes(needle),
      )
    : accounts;
  return (
    <div className="accounts-card">
      <SectionHeader
        title={t('Akun')}
        description={t(
          'Siapa yang dapat masuk, perannya, dan anggota keluarga yang ditugaskan kepadanya.',
        )}
      >
        <Button variant="outline" disabled={!writable} onClick={() => setBulk(true)}>
          {t('Undang banyak anggota')}
        </Button>
        <Button disabled={!writable} onClick={() => setEditing(null)}>
          <Plus size={18} />
          {t('Tambah akun')}
        </Button>
      </SectionHeader>
      {error && (
        <div className="error" role="alert">
          {error}
          <Button
            variant="outline"

            onClick={() => setRevision((value) => value + 1)}
          >
            {t('Coba lagi')}
          </Button>
        </div>
      )}
      {accounts.length > 8 && (
        <Input
          type="search"
          className="table-filter"
          value={query}
          placeholder={t('Saring nama pengguna atau anggota…')}
          aria-label={t('Saring akun')}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {loading && !accounts.length ? (
        <Skeleton
          className="skeleton skeleton-panel"
          role="status"
          aria-label={t('Memuat akun…')}
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table account-table" aria-busy={loading}>
            <thead>
              <tr>
                <th scope="col">{t('Nama pengguna')}</th>
                <th scope="col">{t('Peran')}</th>
                <th scope="col">{t('Anggota')}</th>
                <th scope="col">{t('Status')}</th>
                <th scope="col">
                  <span className="sr-only">{t('Tindakan')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((account) => (
                <tr key={account.id}>
                  <td data-label={t('Nama pengguna')}>
                    <strong>{account.username}</strong>
                    {account.id === currentUserId && (
                      <Badge variant="secondary" className="table-badge">
                        {t('Anda')}
                      </Badge>
                    )}
                    {account.source === 'environment' && (
                      <small className="cell-note">{t('Akun bawaan')}</small>
                    )}
                  </td>
                  <td data-label={t('Peran')}>
                    {t(account.role === 'admin' ? 'Pengelola' : 'Keluarga')}
                  </td>
                  <td data-label={t('Anggota')}>
                    <MemberNames account={account} />
                  </td>
                  <td data-label={t('Status')}>
                    <span className={`status-pill ${account.active ? 'on' : 'off'}`}>
                      {t(account.active ? 'Aktif' : 'Nonaktif')}
                    </span>
                  </td>
                  <td className="row-actions">
                    {account.source === 'database' && (
                      <>
                        <Button
                          size="icon"
                          variant="ghost"

                          disabled={loading || !!deleting}
                          aria-label={t(
                            account.role === 'admin'
                              ? `Sidik jari ${account.username}`
                              : `Perangkat ${account.username}`,
                          )}
                          title={t(account.role === 'admin' ? 'Sidik jari dan wajah' : 'Perangkat')}
                          onClick={() => setDevices(account)}
                        >
                          {account.role === 'admin' ? (
                            <Fingerprint size={18} />
                          ) : (
                            <Smartphone size={18} />
                          )}
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"

                          disabled={!writable || loading || !!deleting}
                          aria-label={t(`Edit akun ${account.username}`)}
                          title={t('Edit akun')}
                          onClick={() => setEditing(account)}
                        >
                          <Pencil size={18} />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="text-destructive"
                          disabled={
                            !writable || loading || !!deleting || account.id === currentUserId
                          }
                          aria-label={t(`Hapus akun ${account.username}`)}
                          title={t('Hapus akun')}
                          aria-busy={deleting === account.id}
                          onClick={() => remove(account)}
                        >
                          {deleting === account.id ? (
                            <LoaderCircle className="animate-spin" size={18} />
                          ) : (
                            <Trash2 size={18} />
                          )}
                        </Button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
              {!visible.length && (
                <tr>
                  <td colSpan={5} className="table-empty">
                    {t('Tidak ada akun yang cocok.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <section className="panel danger-zone">
        <div>
          <h3>{t('Akhiri semua sesi keluarga')}</h3>
          <p className="muted">
            {t(
              'Mengeluarkan setiap anggota keluarga dari semua peramban dan perangkat. Akun pengelola tetap masuk.',
            )}
          </p>
        </div>
        <Button
          variant="destructiveOutline"

          disabled={!writable || ending}
          aria-busy={ending}
          onClick={endFamilySessions}
        >
          {t('Akhiri semua sesi')}
        </Button>
      </section>
      {bulk && (
        <BulkInvites
          onClose={(created) => {
            setBulk(false);
            if (created) setRevision((value) => value + 1);
          }}
        />
      )}
      {devices && (
        <DeviceAccess
          account={devices}
          writable={writable}
          self={devices.id === currentUserId}
          onClose={() => setDevices(null)}
        />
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
    </div>
  );
}
/** Assigned members, shortened to the first two names. */
function MemberNames({ account }: { account: AccountRow }) {
  const { t } = usePreferences();
  const members = account.members;
  if (!members?.length)
    return account.role === 'admin' ? (
      <span className="muted">{t('Semua anggota')}</span>
    ) : (
      <Badge variant="outline" className="unlinked-badge">
        {t('Belum ditautkan')}
      </Badge>
    );
  const names = members.map((member) => member.name || t('Profil tidak tersedia'));
  return (
    <span title={names.join(', ')}>
      {names.slice(0, 2).join(', ')}
      {names.length > 2 && <span className="muted"> {t(`+${names.length - 2} lainnya`)}</span>}
      {account.role === 'family' && isHousehold(account.member_ids) && (
        <Badge variant="secondary" className="table-badge">
          {t('Rumah tangga')}
        </Badge>
      )}
    </span>
  );
}
function AccountEditor({
  account,
  member,
  initialUsername = '',
  notice,
  onClose,
  onSaved,
}: {
  account: AccountRow | null;
  /** Starts a new account already assigned to this member. */
  member?: { id: string; name: string };
  initialUsername?: string;
  notice?: string;
  onClose: () => void;
  onSaved: (account: PublicAccount) => void;
}) {
  const { t } = usePreferences();
  const startUsername = account?.username || initialUsername;
  const [username, setUsername] = useState(startUsername),
    [password, setPassword] = useState(''),
    [role, setRole] = useState(account?.role || 'family'),
    [active, setActive] = useState(account?.active ?? true),
    [members, setMembers] = useState<{ id: string; name: string }[]>(
      member
        ? [member]
        : (account?.member_ids || []).map((id) => ({
            id,
            name:
              account?.members?.find((assigned) => assigned.id === id)?.name ||
              t('Profil tidak tersedia'),
          })),
    ),
    [memberTouched, setMemberTouched] = useState(!!member),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const assignmentIds = account?.member_ids || [];
  // Close relatives of each assigned member, offered as one-click additions.
  const [relatives, setRelatives] = useState<Record<string, Relatives>>({});
  const requested = useRef(new Set<string>());
  useEffect(() => {
    // Looking up every relative of a very large assignment would flood the server.
    for (const { id } of members.slice(-10)) {
      if (requested.current.has(id)) continue;
      requested.current.add(id);
      const pick = ({ id, name }: Summary) => ({ id, name });
      api<ProfileRelations>('/api/family?kind=profile&id=' + encodeURIComponent(id), {
        silent: true,
      })
        .then((profile) =>
          setRelatives((previous) => ({
            ...previous,
            [id]: {
              partners: profile.partners
                .filter((partner) => !partner.former)
                .map((partner) => pick(partner.person)),
              children: profile.links
                .filter((link) => link.parent === id)
                .map((link) => pick(link.person)),
              parents: profile.links
                .filter((link) => link.child === id)
                .map((link) => pick(link.person)),
            },
          })),
        )
        // An archived or unavailable member simply gets no shortcuts.
        .catch(() => {});
    }
  }, [members]);
  function addMembers(people: MemberChoice[]) {
    const known = new Set(members.map((person) => person.id));
    const fresh = people.filter((person) => !known.has(person.id) && !!known.add(person.id));
    if (!fresh.length) return;
    const most = Math.max(MAX_ACCOUNT_MEMBERS, members.length);
    setError(members.length + fresh.length > most ? t('Maksimal 5 anggota per akun.') : '');
    setMemberTouched(true);
    setMembers([...members, ...fresh].slice(0, most));
  }
  useProgress(
    username !== startUsername ||
      !!password ||
      role !== (account?.role || 'family') ||
      active !== (account?.active ?? true) ||
      (memberTouched &&
        JSON.stringify(members.map((person) => person.id)) !==
          JSON.stringify(member ? [member.id] : assignmentIds)),
  );
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (role === 'family' && !members.length && (account ? memberTouched && active : true)) {
      setError(t('Tautkan akun keluarga ke setidaknya satu anggota.'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await api<{ account: PublicAccount }>('/api/accounts', {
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
      onSaved(result.account);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <Modal title={t(account ? 'Edit akun' : 'Tambah akun')} onClose={onClose} busy={busy}>
      <form className="account-form" onSubmit={save}>
        {notice && <p className="modal-description">{notice}</p>}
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
        {account && password && (
          <small className="muted">
            {t(
              'Kata sandi baru mengeluarkan akun ini dari semua perangkat. Sidik jari yang terdaftar tetap berlaku.',
            )}
          </small>
        )}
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
          <span>
            {t(role === 'family' ? 'Siapa yang memakai akun ini' : 'Profil pengelola (opsional)')}
          </span>
          <PersonPicker
            onSelect={(person) => {
              if (members.some((member) => member.id === person.id)) return;
              addMembers([{ id: person.id, name: person.name }]);
            }}
          />
          <small className="muted">
            {t(
              role === 'admin'
                ? 'Pengelola memiliki akses penuh ke semua profil.'
                : members.length > 1
                  ? 'Akun rumah tangga: hanya untuk orang yang memakai satu ponsel bersama. Sidik jari tidak ditawarkan.'
                  : 'Pilih satu orang. Tambahkan lainnya hanya jika mereka memakai ponsel yang sama.',
            )}
          </small>
        </div>
        {members.map((member) => {
          const assigned = new Set(members.map((person) => person.id));
          const groups = relativeGroups
            .map(([key, label]) => ({
              label,
              people: (relatives[member.id]?.[key] || []).filter(
                (person) => !assigned.has(person.id),
              ),
            }))
            .filter((group) => group.people.length);
          const everyone = groups.flatMap((group) => group.people);
          return (
            <div className="selected-account-member-group" key={member.id}>
              <div className="selected-account-member">
                <strong>{member.name}</strong>
                <Button
                  size="text"
                  variant="link"
                  type="button"

                  onClick={() => {
                    setMemberTouched(true);
                    setMembers((previous) => previous.filter((person) => person.id !== member.id));
                    setError('');
                  }}
                >
                  {t('Hapus')}
                </Button>
              </div>
              {!!groups.length && members.length < MAX_ACCOUNT_MEMBERS && (
                <div
                  className="account-member-relatives"
                  role="group"
                  aria-label={t(`Tambah kerabat ${member.name}`)}
                >
                  {groups.map((group) => (
                    <Button
                      key={group.label}
                      variant="outline"
                      type="button"

                      title={group.people.map((person) => person.name).join(', ')}
                      onClick={() => addMembers(group.people)}
                    >
                      <Plus size={14} />
                      {t(`${group.label} (${group.people.length})`)}
                    </Button>
                  ))}
                  {groups.length > 1 && (
                    <Button
                      variant="outline"
                      type="button"

                      onClick={() => addMembers(everyone)}
                    >
                      <Plus size={14} />
                      {t(`Semua (${everyone.length})`)}
                    </Button>
                  )}
                </div>
              )}
            </div>
          );
        })}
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

            onClick={async () => {
              if (await confirmDiscard()) onClose();
            }}
          >
            {t('Batal')}
          </Button>
          <Button aria-busy={busy} disabled={busy} type="submit">
            {t(busy ? 'Menyimpan…' : 'Simpan akun')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Creates an account assigned to one member, then offers a device invite for it. */
export function MemberAccount({
  person,
  writable,
  notify,
  onClose,
}: {
  person: { id: string; name: string; nickname?: string };
  writable: boolean;
  notify: (text: string) => void;
  onClose: () => void;
}) {
  const { t } = usePreferences();
  const [accounts, setAccounts] = useState<PublicAccount[] | null>(null),
    [created, setCreated] = useState<PublicAccount | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api<{ accounts: PublicAccount[] }>('/api/accounts', { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setAccounts(result.accounts);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError((e as Error).message);
      });
    return () => controller.abort();
  }, []);
  if (created) return <DeviceAccess account={created} writable={writable} onClose={onClose} />;
  if (!accounts)
    return (
      <Modal title={t('Tambah akun')} onClose={onClose}>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : (
          <Skeleton className="h-12 w-full" role="status" aria-label={t('Memuat akun…')} />
        )}
      </Modal>
    );
  const linked = accounts
    .filter((account) => account.member_ids?.includes(person.id))
    .map((account) => account.username);
  return (
    <AccountEditor
      account={null}
      member={{ id: person.id, name: person.name }}
      initialUsername={suggestUsername(
        person,
        accounts.map((account) => account.username),
      )}
      notice={
        linked.length ? t(`Anggota ini sudah memiliki akun: ${linked.join(', ')}`) : undefined
      }
      onClose={onClose}
      onSaved={(account) => {
        notify(t('Akun disimpan.'));
        // Family accounts usually sign in through a device invite, so offer one right away.
        if (account.role === 'family' && account.active) setCreated(account);
        else onClose();
      }}
    />
  );
}
