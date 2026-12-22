'use client';
import { useEffect, useRef, useState } from 'react';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { X } from 'lucide-react';
import { usePreferences } from './Preferences';
type ConfirmationOptions = { title?: string; action?: string; danger?: boolean };
type Confirmation = ConfirmationOptions & {
  message: string;
  resolve: (confirmed: boolean) => void;
};
const queue: Confirmation[] = [];
const listeners = new Set<() => void>();
const update = () => listeners.forEach((listener) => listener());
export function confirmAction(
  message: string,
  options: ConfirmationOptions = {},
): Promise<boolean> {
  return new Promise((resolve) => {
    queue.push({ ...options, message, resolve });
    update();
  });
}
export default function ConfirmationDialog() {
  const { t } = usePreferences();
  const [, render] = useState(0);
  const cancel = useRef<HTMLButtonElement>(null);
  const confirmation = queue[0];
  useEffect(() => {
    const listener = () => render((value) => value + 1);
    listeners.add(listener);
    listener();
    return () => {
      listeners.delete(listener);
    };
  }, []);
  function finish(confirmed: boolean) {
    const current = queue.shift();
    current?.resolve(confirmed);
    update();
  }
  if (!confirmation) return null;
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) finish(false);
      }}
    >
      <AlertDialogContent
        className="modal shadcn-dialog confirmation-modal"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          cancel.current?.focus();
        }}
      >
        <header className="modal-heading">
          <AlertDialogTitle>{t(confirmation.title || 'Konfirmasi')}</AlertDialogTitle>
          <Button
            size="icon"
            variant="ghost"

            aria-label={t('Tutup konfirmasi')}
            onClick={() => finish(false)}
          >
            <X size={22} />
          </Button>
        </header>
        <AlertDialogDescription>{confirmation.message}</AlertDialogDescription>
        <div className="confirmation-actions">
          <Button
            variant="outline"
            ref={cancel}

            onClick={() => finish(false)}
          >
            {t('Batal')}
          </Button>
          <Button
            variant={confirmation.danger ? 'destructive' : 'default'}

            onClick={() => finish(true)}
          >
            {t(confirmation.action || 'Lanjutkan')}
          </Button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
