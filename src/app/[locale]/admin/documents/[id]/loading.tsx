import { Card } from '@/components/ui/card';
import { CardSkeleton } from '@/components/ui/states';
import { Skeleton } from '@/components/ui/skeleton';

/** Mirrors the workspace: header, then viewer beside the review column. */
export default function Loading() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-4 w-64" />
      <Card variant="surface" padding="lg">
        <div className="flex flex-col gap-3">
          <Skeleton className="h-7 w-72 max-w-full" />
          <Skeleton className="h-5 w-80 max-w-full" />
        </div>
      </Card>
      <div className="grid gap-4 xl:grid-cols-12">
        <Skeleton className="min-h-[24rem] rounded-2xl xl:col-span-8 xl:min-h-[38rem]" />
        <div className="flex flex-col gap-4 xl:col-span-4">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      </div>
    </div>
  );
}
