'use client';

import { useEffect, useState } from 'react';
import { usePreferences } from './Preferences';
let count = 0;
const listeners = new Set<(count: number) => void>();
export function beginActivity() {
  count++;
  listeners.forEach((fn) => fn(count));
  let done = false;
  return () => {
    if (done) return;
    done = true;
    count = Math.max(0, count - 1);
    listeners.forEach((fn) => fn(count));
  };
}
export default function LoadingActivity() {
  const { t } = usePreferences();
  const [busy, setBusy] = useState(count > 0);
  useEffect(() => {
    const update = (n: number) => setBusy(n > 0);
    listeners.add(update);
    update(count);
    return () => {
      listeners.delete(update);
    };
  }, []);
  return busy ? (
    <div className="loading-activity" role="progressbar" aria-label={t('Memuat data…')}>
      <span />
    </div>
  ) : null;
}
