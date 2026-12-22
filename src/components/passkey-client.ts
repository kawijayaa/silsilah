'use client';
import {
  browserSupportsWebAuthn,
  platformAuthenticatorIsAvailable,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import { translate } from '@/lib/i18n';
import { api, currentLocale } from './shared';

export const passkeysSupported = () => typeof window !== 'undefined' && browserSupportsWebAuthn();
/** Whether this phone itself has a screen lock, fingerprint or face to sign in with. */
export const screenLockAvailable = async () =>
  passkeysSupported() && (await platformAuthenticatorIsAvailable().catch(() => false));
/** The user closing the fingerprint prompt is not an error worth showing. */
export const passkeyCancelled = (error: unknown) =>
  error instanceof Error && (error.name === 'NotAllowedError' || error.name === 'AbortError');
/** A message for a failed passkey step, or '' when the user simply cancelled. */
export const passkeyError = (error: unknown) =>
  passkeyCancelled(error) ? '' : (error as Error).message;
/** Browser and library failures arrive in English; replace them with our own wording. */
async function ceremony<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (passkeyCancelled(error)) throw error;
    throw new Error(
      translate(
        (error as Error).name === 'InvalidStateError'
          ? 'Perangkat ini sudah terdaftar untuk masuk dengan sidik jari atau wajah.'
          : 'Sidik jari atau wajah gagal dibaca. Coba lagi.',
        currentLocale(),
      ),
    );
  }
}

const FLAG = 'silsilah_passkey_device';
/** Per-device hint only: decides whether the fingerprint button leads the sign-in page. */
export function deviceUsesPasskey() {
  try {
    return localStorage.getItem(FLAG) === '1';
  } catch {
    return false;
  }
}
export function rememberPasskeyDevice() {
  try {
    localStorage.setItem(FLAG, '1');
  } catch {}
}
/** Signs in, or confirms identity when this account is already signed in. */
export async function signInWithPasskey(confirm = false) {
  const { options } = await api<{ options: PublicKeyCredentialRequestOptionsJSON }>(
    '/api/kunci-sandi',
    { method: 'POST', body: JSON.stringify({ action: 'login-options' }) },
  );
  const response = await ceremony(() => startAuthentication({ optionsJSON: options }));
  const result = await api<{ ok: true; skipIdentity: boolean }>('/api/kunci-sandi', {
    method: 'POST',
    body: JSON.stringify({ action: 'login', response, confirm }),
  });
  rememberPasskeyDevice();
  return result;
}
export async function addPasskey() {
  const { options } = await api<{ options: PublicKeyCredentialCreationOptionsJSON }>(
    '/api/kunci-sandi',
    { method: 'POST', body: JSON.stringify({ action: 'register-options' }) },
  );
  const response = await ceremony(() => startRegistration({ optionsJSON: options }));
  await api('/api/kunci-sandi', {
    method: 'POST',
    body: JSON.stringify({ action: 'register', response }),
  });
  rememberPasskeyDevice();
}
