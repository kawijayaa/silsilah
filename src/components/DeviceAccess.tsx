'use client';
import { Button, buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Fingerprint, Link2, MessageCircle, Plus, Smartphone, Trash2 } from 'lucide-react';
import type { PublicAccount } from '@/lib/accounts';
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
};
export default function DeviceAccess({
  account,
  writable,
  self = false,
  onClose,
}: {
  account: PublicAccount;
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
    [qr, setQr] = useState('');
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
  async function act(action: string, id?: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await api<{ token?: string }>('/api/devices', {
        method: 'POST',
        body: JSON.stringify({ action, accountId: account.id, id }),
      });
      if (result.token) {
        // The fragment never leaves the browser, so servers and previews never see the token.
        const url = `${window.location.origin}/masuk/undangan#${result.token}`;
        setLink(url);
        setQr(await QRCode.toDataURL(url, { margin: 1, width: 440 }));
      }
      if (action === 'cancel-invite') {
        setLink('');
        setQr('');
      }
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
                <div className="invite-qr">
                  {qr && <img src={qr} alt={t('Kode QR undangan')} />}
                  <input
                    readOnly
                    value={link}
                    aria-label={t('Tautan undangan')}
                    onFocus={(e) => e.target.select()}
                  />
                  <div className="invite-actions">
                    <Button
                      variant="outline"

                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(link);
                          setNotice(t('Tautan disalin.'));
                        } catch {
                          setError(t('Salin tautan secara manual.'));
                        }
                      }}
                    >
                      <Copy size={16} />
                      {t('Salin tautan')}
                    </Button>
                    <a
                      className={buttonVariants({ variant: 'outline' })}
                      href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <MessageCircle size={16} />
                      {t('Kirim lewat WhatsApp')}
                    </a>
                  </div>
                  <small className="muted">
                    {t(
                      'Tautan hanya ditampilkan sekali, berlaku 3 hari, dan hanya untuk satu perangkat.',
                    )}
                  </small>
                </div>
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
