/**
 * Constants shared by the bell and its Server Action.
 *
 * A SEPARATE FILE because a `'use server'` module may export ONLY async
 * functions — Next refuses to compile anything else in one, and it is right
 * to: every export of such a file becomes a callable endpoint, and a constant
 * is not something to expose as one.
 */

/** How many notifications the dropdown asks for. A dropdown, not a history. */
export const NOTIFICATION_FEED_LIMIT = 12;
