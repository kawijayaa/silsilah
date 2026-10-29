'use client';
import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import { api } from './shared';

export const passkeysSupported = () => typeof window !== 'undefined' && browserSupportsWebAuthn();
/** The user closing the fingerprint prompt is not an error worth showing. */
export const passkeyCancelled = (error: unknown) =>
  error instanceof Error && (error.name === 'NotAllowedError' || error.name === 'AbortError');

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
    '/api/passkeys',
    { method: 'POST', body: JSON.stringify({ action: 'login-options' }) },
  );
  const response = await startAuthentication({ optionsJSON: options });
  const result = await api<{ ok: true; skipIdentity: boolean }>('/api/passkeys', {
    method: 'POST',
    body: JSON.stringify({ action: 'login', response, confirm }),
  });
  rememberPasskeyDevice();
  return result;
}
export async function addPasskey() {
  const { options } = await api<{ options: PublicKeyCredentialCreationOptionsJSON }>(
    '/api/passkeys',
    { method: 'POST', body: JSON.stringify({ action: 'register-options' }) },
  );
  const response = await startRegistration({ optionsJSON: options });
  await api('/api/passkeys', {
    method: 'POST',
    body: JSON.stringify({ action: 'register', response }),
  });
  rememberPasskeyDevice();
}
