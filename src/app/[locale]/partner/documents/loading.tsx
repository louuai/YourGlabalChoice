import { Card } from '@/components/ui/card';
import { CardSkeleton, TableSkeleton } from '@/components/ui/states';
import { Skeleton } from '@/components/ui/skeleton';

/** Shaped to match what replaces it, so nothing jumps when the data lands. */
export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-80" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
      <Card variant="surface" padding="none">
        <div className="border-b border-border p-4">
          <Skeleton className="h-10 w-full max-w-md" />
        </div>
        <TableSkeleton rows={6} columns={5} />
      </Card>
    </div>
  );
}
