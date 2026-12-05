import { Card } from '@/components/ui/card';
import { CardSkeleton } from '@/components/ui/states';
import { Skeleton } from '@/components/ui/skeleton';

/** Shaped to match what replaces it, so nothing jumps when the data lands. */
export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-8 w-40" />
      <Card variant="surface" padding="lg">
        <div className="flex flex-col gap-3">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-5 w-48" />
        </div>
      </Card>
      <div className="grid gap-6 xl:grid-cols-12">
        <div className="flex flex-col gap-6 xl:col-span-8">
          <CardSkeleton />
          <CardSkeleton />
        </div>
        <div className="flex flex-col gap-6 xl:col-span-4">
          <CardSkeleton />
          <CardSkeleton />
        </div>
      </div>
    </div>
  );
}
