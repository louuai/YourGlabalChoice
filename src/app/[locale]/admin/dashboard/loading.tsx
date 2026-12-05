import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

/**
 * Shaped to match the command center it replaces — six KPI tiles, a wide
 * queue column and a narrow activity column — so nothing jumps when the data
 * lands.
 */
export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <Card key={i} variant="surface" padding="sm" className="flex flex-col justify-between gap-5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-9 w-14" />
          </Card>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        <div className="flex flex-col gap-6 xl:col-span-8">
          <Card variant="surface" padding="none">
            <div className="border-b border-border px-5 py-4">
              <Skeleton className="h-4 w-40" />
            </div>
            <div className="divide-y divide-border">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="flex items-center gap-4 px-5 py-4">
                  <Skeleton className="hidden size-9 shrink-0 rounded-xl sm:block" />
                  <div className="flex flex-1 flex-col gap-2">
                    <Skeleton className="h-3.5 w-40" />
                    <Skeleton className="h-3 w-56 max-w-full" />
                  </div>
                  <Skeleton className="h-8 w-20 shrink-0 rounded-lg" />
                </div>
              ))}
            </div>
          </Card>

          <Card variant="surface" padding="none">
            <div className="border-b border-border px-5 py-4">
              <Skeleton className="h-4 w-28" />
            </div>
            <div className="flex flex-col gap-3 p-4">
              {Array.from({ length: 7 }).map((_, i) => (
                <div key={i} className="flex flex-col gap-2">
                  <Skeleton className="h-3.5 w-full" />
                  <Skeleton className="h-1 w-full rounded-full" />
                </div>
              ))}
            </div>
          </Card>
        </div>

        <Card variant="surface" padding="none" className="xl:col-span-4">
          <div className="border-b border-border px-5 py-4">
            <Skeleton className="h-4 w-32" />
          </div>
          <div className="flex flex-col gap-4 p-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex gap-3">
                <Skeleton className="size-6 shrink-0 rounded-full" />
                <div className="flex flex-1 flex-col gap-1.5">
                  <Skeleton className="h-3 w-32" />
                  <Skeleton className="h-3 w-44 max-w-full" />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
