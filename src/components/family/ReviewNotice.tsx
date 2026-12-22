'use client';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { usePreferences } from '../Preferences';
import { api } from '../shared';

type ReviewedRequest = {
  id: string;
  personId: string;
  personName: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedAt?: string;
  rejectionReason?: string;
  link?: { of: string };
  connect?: object;
};
const SEEN_KEY = 'silsilah_reviews_seen';

/** Tells members when an admin has reviewed one of their proposals. */
export default function ReviewNotice({
  revision,
  onProfile,
}: {
  revision: number;
  onProfile: (id: string) => void;
}) {
  const { t } = usePreferences();
  const [reviewed, setReviewed] = useState<ReviewedRequest[]>([]);
  useEffect(() => {
    let stale = false;
    api<{ requests: ReviewedRequest[] }>('/api/profile-requests?compact=1', { silent: true })
      .then((result) => {
        if (stale) return;
        let seen = '';
        try {
          seen = localStorage.getItem(SEEN_KEY) || '';
        } catch {}
        // First visit on this device: only recent outcomes are news.
        const since = seen || new Date(Date.now() - 30 * 86400000).toISOString();
        setReviewed(
          result.requests.filter(
            (request) =>
              request.status !== 'pending' && !!request.reviewedAt && request.reviewedAt > since,
          ),
        );
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [revision]);
  if (!reviewed.length) return null;
  const dismiss = () => {
    const latest = reviewed.reduce((max, r) => (r.reviewedAt! > max ? r.reviewedAt! : max), '');
    try {
      localStorage.setItem(SEEN_KEY, latest);
    } catch {}
    setReviewed([]);
  };
  const [only] = reviewed;
  return (
    <div className="review-notice" role="status">
      <div>
        {reviewed.map((request) => (
          <p key={request.id}>
            {t(
              `${request.link ? 'Permintaan anggota baru' : request.connect ? 'Permintaan hubungan' : 'Perubahan profil'} ${request.personName} ${request.status === 'approved' ? 'disetujui' : 'ditolak'}.`,
            )}
            {request.status === 'rejected' && request.rejectionReason && (
              <small>
                {t('Alasan:')} {request.rejectionReason}
              </small>
            )}
          </p>
        ))}
      </div>
      <span className="review-notice-actions">
        {reviewed.length === 1 && (
          <Button
            size="text"
            variant="link"

            onClick={() => {
              // A rejected new member never got a profile of their own.
              onProfile(only.status === 'rejected' && only.link ? only.link.of : only.personId);
              dismiss();
            }}
          >
            {t('Lihat profil')}
          </Button>
        )}
        <Button size="text" variant="link" onClick={dismiss}>
          {t('Tutup')}
        </Button>
      </span>
    </div>
  );
}
