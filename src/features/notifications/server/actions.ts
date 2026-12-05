'use server';

import { requireUser } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { NOTIFICATION_FEED_LIMIT } from '../config';
import type { AppNotification } from '@/lib/data/types';
import type { ActionResult } from '@/types';

/**
 * NOTIFICATIONS — THE READ SIDE, AND ONLY THE READ SIDE
 * =====================================================
 *
 * THERE IS NO `createNotification` HERE, and there never will be. Every row is
 * written by a PostgreSQL trigger inside the transaction that made the fact
 * true; an action that could create one would be an action a browser could
 * call to announce anything to anybody. The client can read its own and mark
 * them read. That is the whole surface.
 *
 * `requireUser` rather than `requireRole`: an admin and a partner both have
 * notifications, and neither role is more entitled to their own than the other.
 * The scope comes from the session, never from an argument — there is no
 * `userId` parameter on any of these, so there is nothing to forge.
 */

export type NotificationFeed = {
  items: AppNotification[];
  unread: number;
};

/**
 * The bell's whole payload in one round trip.
 *
 * Two calls — the rows and the count — because the count is over ALL unread
 * and the rows stop at twelve: an operator with thirty unread must see "30",
 * not "12". They run in parallel; neither depends on the other.
 */
export async function fetchNotifications(): Promise<ActionResult<NotificationFeed>> {
  const user = await requireUser();
  const ctx = repositoryContext(user);
  const repos = getRepositories();

  try {
    const [items, unread] = await Promise.all([
      repos.notifications.list(ctx, NOTIFICATION_FEED_LIMIT),
      repos.notifications.unreadCount(ctx),
    ]);
    return { ok: true, data: { items, unread } };
  } catch {
    /**
     * A bell that throws must not take the page with it. The dashboard is
     * still usable with a silent bell; it is not usable with an error boundary
     * over the whole shell.
     */
    return { ok: false, error: 'notifications.errors.unavailable' };
  }
}

export async function markNotificationRead(id: string): Promise<ActionResult> {
  const user = await requireUser();
  if (!id) return { ok: false, error: 'notifications.errors.unavailable' };

  const result = await getRepositories().notifications.markRead(repositoryContext(user), id);
  return result.ok
    ? { ok: true, data: undefined }
    : { ok: false, error: 'notifications.errors.unavailable' };
}

export async function markAllNotificationsRead(): Promise<ActionResult> {
  const user = await requireUser();

  const result = await getRepositories().notifications.markAllRead(repositoryContext(user));
  return result.ok
    ? { ok: true, data: undefined }
    : { ok: false, error: 'notifications.errors.unavailable' };
}
