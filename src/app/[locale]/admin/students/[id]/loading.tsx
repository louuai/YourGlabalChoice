import { Card } from '@/components/ui/card';
import { CardSkeleton, TableSkeleton } from '@/components/ui/states';
import { Skeleton } from '@/components/ui/skeleton';

/**
 * Mirrors the command center: breadcrumb, identity header, four status tiles,
 * then the two-column body. Shaped so nothing jumps when the data lands.
 */
export default function Loading() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-4 w-56" />

      <Card variant="surface" padding="lg">
        <div className="flex gap-4">
          <Skeleton className="hidden size-12 shrink-0 rounded-full sm:block" />
          <div className="flex flex-1 flex-col gap-3">
            <Skeleton className="h-8 w-64 max-w-full" />
            <Skeleton className="h-4 w-52 max-w-full" />
            <Skeleton className="h-5 w-72 max-w-full" />
          </div>
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} variant="surface" padding="sm" className="flex flex-col gap-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-4 w-28" />
          </Card>
        ))}
      </div>

      <div className="mt-2 grid gap-6 xl:grid-cols-12">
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
