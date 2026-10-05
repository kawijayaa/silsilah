import { Skeleton } from '@/components/ui/skeleton';
export default function Loading() {
  return (
    <div className="page-skeleton" role="status" aria-label="Memuat / Loading">
      <Skeleton className="skeleton skeleton-title" />
      <Skeleton className="skeleton skeleton-panel" />
      <Skeleton className="skeleton skeleton-panel" />
    </div>
  );
}
