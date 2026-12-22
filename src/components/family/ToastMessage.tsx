'use client';
import { Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePreferences } from '../Preferences';
import type { Toast } from './types';

export default function ToastMessage({
  toast,
  className,
  onClose,
}: {
  toast: Toast;
  className: string;
  onClose: () => void;
}) {
  const { t } = usePreferences();
  return (
    <div className={className} role="status">
      <Check size={18} aria-hidden="true" />
      <span>{toast.text}</span>
      {toast.undo && (
        <Button
          size="text"
          variant="link"
          className="toast-undo"
          onClick={() => {
            onClose();
            toast.undo!();
          }}
        >
          {t('Urungkan')}
        </Button>
      )}
      <Button
        size="icon"
        variant="ghost"

        aria-label={t('Tutup pesan')}
        onClick={onClose}
      >
        <X size={16} />
      </Button>
    </div>
  );
}
