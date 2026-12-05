'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useTranslations, useFormatter } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { Bell, BellOff, CheckCheck, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../server/actions';
import type { AppNotification } from '@/lib/data/types';

/**
 * THE NOTIFICATION BELL
 * =====================
 *
 * What replaced a `<Bell>` with a hardcoded dot that was always lit and led
 * nowhere.
 *
 * IT FETCHES WHEN OPENED, not on every render of every dashboard page. The
 * unread count is fetched once on mount, because the badge has to be right
 * before anybody clicks — but the twelve rows behind it are not worth a query
 * on a page nobody opened the bell on.
 *
 * THE SENTENCE IS BUILT HERE, FROM FACTS. The row carries a type and a payload
 * ("studentName", "documentKind", "reason"); the wording comes from the message
 * catalogue in the reader's language. A sentence stored in the database would
 * be written in whichever language the trigger spoke and would be unreadable to
 * half the users — see the migration header.
 *
 * CLICKING DOES TWO THINGS IN ONE GESTURE: marks it read and opens the case.
 * The read state is written server-side; the row is greyed optimistically
 * because a notification that stays bold after you have opened it reads as
 * broken, and the failure mode of a wrong optimistic update here is one row
 * looking read until the next fetch.
 *
 * RTL: logical utilities only. No `ml-`, `pr-`, `left-`, `text-right`.
 */
export function NotificationBell({ basePath }: { basePath: '/admin' | '/partner' }) {
  const t = useTranslations('notifications');
  const format = useFormatter();
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();
  const [loadedOnce, setLoadedOnce] = useState(false);

  const container = useRef<HTMLDivElement>(null);

  async function load() {
    setLoading(true);
    setError(false);
    try {
      const result = await fetchNotifications();
      if (!result.ok) {
        setError(true);
        return;
      }
      setItems(result.data.items);
      setUnread(result.data.unread);
      setLoadedOnce(true);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  /**
   * The badge on mount, once.
   *
   * NO POLLING. A dashboard that re-queries every thirty seconds is a
   * dashboard that costs a query per user per thirty seconds forever, and
   * every action in this product already refreshes the page it happened on.
   * The count is right when the page loads and right again whenever the bell
   * is opened, which is when anybody actually looks at it.
   */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await fetchNotifications();
        if (cancelled || !result.ok) return;
        setItems(result.data.items);
        setUnread(result.data.unread);
        setLoadedOnce(true);
      } catch {
        /* A silent bell beats a broken dashboard. */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next) void load();
  }

  function openNotification(notification: AppNotification) {
    setOpen(false);

    if (!notification.readAt) {
      // Optimistic: the row greys immediately, the server is told, and the
      // next fetch is the authority.
      setItems((current) =>
        current.map((row) =>
          row.id === notification.id ? { ...row, readAt: new Date().toISOString() } : row,
        ),
      );
      setUnread((count) => Math.max(0, count - 1));
      startTransition(async () => {
        await markNotificationRead(notification.id);
      });
    }

    // The EXISTING detail route for whoever is reading. Nothing parallel was
    // invented for notifications.
    if (notification.studentId) router.push(`${basePath}/students/${notification.studentId}`);
  }

  function markAll() {
    setItems((current) => current.map((row) => ({ ...row, readAt: row.readAt ?? new Date().toISOString() })));
    setUnread(0);
    startTransition(async () => {
      await markAllNotificationsRead();
    });
  }

  return (
    <div ref={container} className="relative">
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={toggle}
        aria-label={unread > 0 ? t('bellWithCount', { count: unread }) : t('bell')}
        aria-expanded={open}
        className="relative"
      >
        <Bell className="size-4" />
        {/* Only when there is something. The dot this replaced was always on,
            so it meant nothing at all. */}
        {unread > 0 && (
          <span className="absolute -end-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-4 text-destructive-foreground">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </Button>

      {open && (
        <div className="absolute end-0 top-11 z-50 w-[22rem] overflow-hidden rounded-2xl border border-border bg-card shadow-lg">
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
            <span className="text-sm font-semibold">{t('title')}</span>
            {unread > 0 && (
              <Button variant="ghost" size="sm" onClick={markAll} disabled={pending}>
                <CheckCheck aria-hidden />
                {t('markAll')}
              </Button>
            )}
          </div>

          {error ? (
            <p className="px-4 py-8 text-center text-sm text-destructive">{t('errors.unavailable')}</p>
          ) : loading && !loadedOnce ? (
            <p className="flex items-center justify-center gap-2 px-4 py-8 text-sm text-muted-foreground">
              <Loader2 aria-hidden className="size-4 animate-spin" />
              {t('loading')}
            </p>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
              <BellOff aria-hidden className="size-5 text-muted-foreground" />
              <p className="text-sm font-medium">{t('emptyTitle')}</p>
              <p className="text-2xs leading-relaxed text-muted-foreground">{t('emptyBody')}</p>
            </div>
          ) : (
            <ul className="max-h-96 divide-y divide-border overflow-y-auto">
              {items.map((notification) => (
                <li key={notification.id}>
                  <button
                    type="button"
                    onClick={() => openNotification(notification)}
                    className={cn(
                      'flex w-full flex-col gap-1 px-4 py-3 text-start transition-colors hover:bg-secondary/60',
                      // Unread is a tinted background AND a bold title AND a
                      // dot: never colour alone.
                      !notification.readAt && 'bg-accent-soft/40',
                    )}
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span
                        className={cn(
                          'text-sm',
                          notification.readAt ? 'text-muted-foreground' : 'font-medium',
                        )}
                      >
                        {t(`types.${notification.type}.title`, values(notification))}
                      </span>
                      {!notification.readAt && (
                        <span
                          aria-label={t('unread')}
                          className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent"
                        />
                      )}
                    </span>

                    <span className="text-2xs leading-relaxed text-muted-foreground">
                      {t(`types.${notification.type}.body`, values(notification))}
                    </span>

                    <span className="text-2xs text-muted-foreground/70">
                      {format.relativeTime(new Date(notification.createdAt))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * The payload, as interpolation values, with a placeholder for anything the
 * event did not carry.
 *
 * ICU throws on a missing value rather than rendering a blank, so a rejection
 * recorded before reasons were mandatory would take the whole bell down. An
 * em-dash is the honest rendering of "not recorded".
 */
function values(notification: AppNotification): Record<string, string> {
  const source = notification.payload ?? {};
  const out: Record<string, string> = {};
  for (const key of ['studentName', 'reference', 'documentKind', 'reason', 'stage', 'status', 'agencyName', 'source']) {
    out[key] = source[key] ?? '—';
  }
  return out;
}
