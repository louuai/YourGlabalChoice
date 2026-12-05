import { Card } from '@/components/ui/card';
import { CardSkeleton, TableSkeleton } from '@/components/ui/states';
import { Skeleton } from '@/components/ui/skeleton';

/** Mirrors the application detail: header, then the two-column body. */
export default function Loading() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-4 w-64" />

      <Card variant="surface" padding="lg">
        <div className="flex flex-col gap-3">
          <Skeleton className="h-7 w-56 max-w-full" />
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-5 w-64 max-w-full" />
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-12">
        <div className="flex flex-col gap-6 xl:col-span-8">
          <Card variant="surface" padding="md">
            <Skeleton className="mb-5 h-4 w-32" />
            <TableSkeleton rows={4} columns={5} />
          </Card>
          <CardSkeleton />
        </div>
        <div className="flex flex-col gap-6 xl:col-span-4">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      </div>
    </div>
  );
}
