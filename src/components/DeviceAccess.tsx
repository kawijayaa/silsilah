'use client';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useEffect, useState } from 'react';
import { Fingerprint, KeyRound, Link2, Plus, Smartphone, Trash2 } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import type { PublicAccount } from '@/lib/accounts';
import RecoveryCodeCard from './RecoveryCodeCard';
import ShareLink, { inviteUrl } from './ShareLink';
import { api, Modal } from './shared';
import { confirmAction } from './Confirmation';
import { withFreshIdentity } from './Reauth';
import { addPasskey, passkeyError, passkeysSupported } from './passkey-client';
import { usePreferences } from './Preferences';
type Overview = {
  devices: {
    id: string;
    label: string;
    method: 'invite' | 'passkey';
    createdAt: number;
    lastSeenAt: number;
    expiresAt: number;
  }[];
  passkeys: { id: string; label: string; createdAt: number; lastUsedAt: number | null }[];
  invite: { expiresAt: number } | null;
  code: { createdAt: number } | null;
  helperIds: string[];
};
export default function DeviceAccess({
  account,
  writable,
  self = false,
  onClose,
}: {
  account: PublicAccount & { members?: { id: string; name: string | null }[] };
  writable: boolean;
  /** The signed-in user's own account, which can add a passkey on this device. */
  self?: boolean;
  onClose: () => void;
}) {
  const { t, locale } = usePreferences();
  const [overview, setOverview] = useState<Overview | null>(null),
    [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [link, setLink] = useState(''),
    [code, setCode] = useState('');
  const date = (value: number) =>
    new Date(value).toLocaleDateString(locale === 'en' ? 'en-GB' : 'id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  useEffect(() => {
    const controller = new AbortController();
    api<Overview>('/api/devices?account=' + encodeURIComponent(account.id), {
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) setOverview(result);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError((e as Error).message);
      });
    return () => controller.abort();
  }, [account.id, revision]);
  async function act(action: string, id?: string, helperIds?: string[]) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await api<{ token?: string; code?: string }>('/api/devices', {
        method: 'POST',
        body: JSON.stringify({ action, accountId: account.id, id, helperIds }),
      });
      if (result.token) setLink(inviteUrl(result.token));
      if (result.code) setCode(result.code);
      if (action === 'cancel-invite') setLink('');
      if (action === 'delete-code') setCode('');
      setRevision((value) => value + 1);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const admin = account.role === 'admin';
  async function register() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await withFreshIdentity(addPasskey);
      setNotice(t('Sidik jari ditambahkan.'));
      setRevision((value) => value + 1);
    } catch (e) {
      setError(passkeyError(e));
    } finally {
      setBusy(false);
    }
  }
  const shareText = t(
    `Buka tautan ini di ponsel Anda untuk masuk ke silsilah keluarga (berlaku 3 hari, satu perangkat): ${link}`,
  );
  return (
    <Modal
      title={t(admin ? `Sidik jari ${account.username}` : `Perangkat ${account.username}`)}
      onClose={onClose}
      busy={busy}
    >
      <div className="device-access">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
        {!admin && (
          <>
            <section>
              <h3>{t('Undangan perangkat')}</h3>
              <p className="muted">
                {t(
                  'Bantu anggota keluarga membuka tautan ini sekali di ponselnya. Setelah itu ia tetap masuk tanpa kata sandi.',
                )}
              </p>
              {link ? (
                <ShareLink
                  link={link}
                  message={shareText}
                  note="Tautan hanya ditampilkan sekali, berlaku 3 hari, dan hanya untuk satu perangkat."
                />
              ) : overview?.invite ? (
                <p className="muted">
                  {t(`Ada undangan aktif hingga ${date(overview.invite.expiresAt)}.`)}
                </p>
              ) : null}
              <div className="invite-actions">
                <Button
                  disabled={!writable || busy || !account.active}
                  aria-busy={busy}
                  onClick={() => act('invite')}
                >
                  <Link2 size={16} />
                  {t(overview?.invite || link ? 'Buat tautan baru' : 'Buat tautan undangan')}
                </Button>
                {(overview?.invite || link) && (
                  <Button
                    variant="outline"

                    disabled={!writable || busy}
                    onClick={() => act('cancel-invite')}
                  >
                    {t('Batalkan undangan')}
                  </Button>
                )}
              </div>
              {!account.active && (
                <small className="muted">{t('Aktifkan akun sebelum membuat undangan.')}</small>
              )}
            </section>
            <section>
              <h3>{t('Kode pemulihan di kertas')}</h3>
              <p className="muted">
                {overview?.code
                  ? t(
                      `Kode dibuat ${date(overview.code.createdAt)}. Kode baru menggantikan yang lama.`,
                    )
                  : t(
                      'Cetak dan serahkan langsung. Kode ini membuka akun jika ponselnya hilang atau rusak.',
                    )}
              </p>
              {code && (
                <RecoveryCodeCard
                  code={code}
                  name={
                    account.members
                      ?.map((member) => member.name)
                      .filter(Boolean)
                      .join(', ') || account.username
                  }
                />
              )}
              <div className="invite-actions">
                <Button
                  variant="outline"
                  disabled={!writable || busy || !account.active}
                  onClick={() => act('create-code')}
                >
                  <KeyRound size={16} />
                  {t(overview?.code ? 'Buat kode baru' : 'Buat kode pemulihan')}
                </Button>
                {overview?.code && (
                  <Button
                    variant="outline"
                    disabled={!writable || busy}
                    onClick={() => act('delete-code')}
                  >
                    {t('Hapus kode')}
                  </Button>
                )}
              </div>
            </section>
            {overview && (
              <Helpers
                account={account}
                selected={overview.helperIds}
                disabled={!writable || busy}
                onSave={async (ids) => {
                  if (await act('set-helpers', undefined, ids)) setNotice(t('Pembantu disimpan.'));
                }}
              />
            )}
            <section>
              <h3>{t('Perangkat yang masuk')}</h3>
              {!overview ? (
                <Skeleton
                  className="h-12 w-full"
                  role="status"
                  aria-label={t('Memuat perangkat…')}
                />
              ) : !overview.devices.length ? (
                <p className="muted">{t('Belum ada perangkat.')}</p>
              ) : (
                overview.devices.map((device) => (
                  <div className="account-row" key={device.id}>
                    <div>
                      <strong>
                        {device.method === 'passkey' ? (
                          <Fingerprint size={16} />
                        ) : (
                          <Smartphone size={16} />
                        )}{' '}
                        {device.label}
                      </strong>
                      <small>
                        {t(device.method === 'passkey' ? 'Sidik jari' : 'Undangan')} ·{' '}
                        {t(`Terakhir dipakai ${date(device.lastSeenAt)}`)} ·{' '}
                        {t(`Berakhir ${date(device.expiresAt)}`)}
                      </small>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="text-destructive"
                      disabled={!writable || busy}
                      aria-label={t(`Keluarkan ${device.label}`)}
                      onClick={async () => {
                        if (
                          await confirmAction(
                            t(`Keluarkan ${device.label}? Perangkat ini harus diundang ulang.`),
                            { title: 'Keluarkan perangkat', action: 'Keluarkan', danger: true },
                          )
                        )
                          await act('revoke', device.id);
                      }}
                    >
                      <Trash2 size={18} />
                    </Button>
                  </div>
                ))
              )}
              {!!overview?.devices.length && (
                <Button
                  variant="destructiveOutline"

                  disabled={!writable || busy}
                  onClick={async () => {
                    if (
                      await confirmAction(t('Semua perangkat akun ini harus diundang ulang.'), {
                        title: 'Keluarkan semua perangkat',
                        action: 'Keluarkan semua',
                        danger: true,
                      })
                    )
                      await act('revoke-all');
                  }}
                >
                  {t('Keluarkan semua perangkat')}
                </Button>
              )}
            </section>
          </>
        )}
        <section>
          <h3>{t('Sidik jari dan wajah')}</h3>
          {admin && (
            <p className="muted">
              {t(
                'Pengelola masuk dengan sidik jari, wajah, atau kunci layar perangkat yang didaftarkan. Sesi tetap berakhir setelah 12 jam.',
              )}
            </p>
          )}
          {!overview ? null : !overview.passkeys.length ? (
            <p className="muted">{t('Belum ada sidik jari terdaftar.')}</p>
          ) : (
            overview.passkeys.map((passkey) => (
              <div className="account-row" key={passkey.id}>
                <div>
                  <strong>
                    <Fingerprint size={16} /> {passkey.label}
                  </strong>
                  <small>
                    {t(`Didaftarkan ${date(passkey.createdAt)}`)}
                    {passkey.lastUsedAt
                      ? ` · ${t(`Terakhir dipakai ${date(passkey.lastUsedAt)}`)}`
                      : ''}
                  </small>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  className="text-destructive"
                  disabled={!writable || busy}
                  aria-label={t(`Hapus sidik jari ${passkey.label}`)}
                  onClick={async () => {
                    if (
                      await confirmAction(
                        t(
                          `Hapus sidik jari ${passkey.label}? Perangkat itu tidak dapat masuk dengannya lagi.`,
                        ),
                        { title: 'Hapus sidik jari', action: 'Hapus', danger: true },
                      )
                    )
                      await act('delete-passkey', passkey.id);
                  }}
                >
                  <Trash2 size={18} />
                </Button>
              </div>
            ))
          )}
          {self && passkeysSupported() && (
            <Button
              disabled={!writable || busy || (overview?.passkeys.length ?? 0) >= 10}
              aria-busy={busy}
              onClick={register}
            >
              <Plus size={16} />
              {t('Tambah sidik jari di perangkat ini')}
            </Button>
          )}
        </section>
      </div>
    </Modal>
  );
}

type AccountOption = PublicAccount & { members?: { id: string; name: string | null }[] };
/** Relatives an admin trusts to let this account back in. */
function Helpers({
  account,
  selected,
  disabled,
  onSave,
}: {
  account: PublicAccount;
  selected: string[];
  disabled: boolean;
  onSave: (ids: string[]) => void;
}) {
  const { t } = usePreferences();
  const [options, setOptions] = useState<AccountOption[] | null>(null),
    [chosen, setChosen] = useState(selected),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    let stale = false;
    api<{ accounts: AccountOption[] }>('/api/accounts', { silent: true })
      .then((result) => {
        if (stale) return;
        const usable = result.accounts.filter(
          (option) => option.role === 'family' && option.active && option.id !== account.id,
        );
        setOptions(usable);
        // A helper whose account was disabled can no longer help, so saving drops them.
        setChosen((ids) => ids.filter((id) => usable.some((option) => option.id === id)));
      })
      .catch(() => {
        if (!stale) setFailed(true);
      });
    return () => {
      stale = true;
    };
  }, [account.id]);
  const changed = [...chosen].sort().join() !== [...selected].sort().join();
  return (
    <section>
      <h3>{t('Keluarga yang dapat membantu')}</h3>
      <p className="muted">
        {t(
          'Pilih kerabat yang dipercaya untuk membuatkan tautan masuk jika anggota ini terkunci. Mereka tidak melihat kata sandi. Maksimal 5.',
        )}
      </p>
      {failed && <p className="error">{t('Daftar akun gagal dimuat.')}</p>}
      {options && !options.length && <p className="muted">{t('Belum ada akun keluarga lain.')}</p>}
      <div className="helper-options">
        {options?.map((option) => {
          const names = (option.members || []).map((member) => member.name).filter(Boolean);
          return (
            <Label className="checkbox" key={option.id}>
              <Checkbox
                checked={chosen.includes(option.id)}
                disabled={disabled || (chosen.length >= 5 && !chosen.includes(option.id))}
                onCheckedChange={(value) =>
                  setChosen((ids) =>
                    value === true ? [...ids, option.id] : ids.filter((id) => id !== option.id),
                  )
                }
              />
              {names.join(', ') || option.username}
            </Label>
          );
        })}
      </div>
      {changed && options && (
        <Button disabled={disabled} onClick={() => onSave(chosen)}>
          {t('Simpan pembantu')}
        </Button>
      )}
    </section>
  );
}
