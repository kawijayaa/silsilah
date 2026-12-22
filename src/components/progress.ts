'use client';
import { useEffect, useId } from 'react';
import { confirmAction } from './Confirmation';
import { translate } from '@/lib/i18n';
const progress = new Set<string>();
let permittedUnload = false;
export async function confirmDiscard(navigation = false) {
  const confirmed =
    !progress.size ||
    (await confirmAction(
      translate(
        'Buang perubahan yang belum disimpan?',
        document.documentElement.lang === 'en' ? 'en' : 'id',
      ),
      { title: 'Buang perubahan?', action: 'Buang', danger: true },
    ));
  if (confirmed && navigation) permittedUnload = true;
  return confirmed;
}
export function useProgress(dirty: boolean) {
  const id = useId();
  useEffect(() => {
    if (dirty) {
      progress.add(id);
      permittedUnload = false;
    } else progress.delete(id);
    return () => {
      progress.delete(id);
    };
  }, [dirty, id]);
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      if (permittedUnload) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);
}
