import 'server-only';

/**
 * EMAIL DELIVERY
 * ==============
 *
 * A thin adapter over whichever provider is configured. The application asks
 * "send this", not "call Resend" — so swapping provider later is a change in
 * this file and nowhere else, exactly like the repository layer.
 *
 * CURRENT STATE: NO PROVIDER IS CONFIGURED.
 *
 * `isEmailConfigured` is false until `RESEND_API_KEY` and `EMAIL_FROM` exist
 * in the environment. Until then `sendEmail` returns a typed
 * `not_configured` failure and sends nothing.
 *
 * It deliberately does NOT pretend. A stub that logged "email sent" to the
 * console would put an operator in the position of telling a student their
 * letter is on the way when nothing left the building — and that mistake is
 * only discovered by the student not replying.
 *
 * SECRETS
 *
 * `RESEND_API_KEY` has no `NEXT_PUBLIC_` prefix and is read only here, in a
 * `server-only` module. It must never be passed to a component or embedded in
 * a client bundle.
 *
 * TO ENABLE
 *   1. Create an account with a transactional provider (Resend is assumed
 *      below; the shape suits Postmark or SendGrid with a different fetch).
 *   2. Verify the sending domain — an unverified domain lands in spam, which
 *      for an admission letter is worse than a visible failure.
 *   3. Add to .env.local:
 *        RESEND_API_KEY=re_...
 *        EMAIL_FROM="Your Choice Global <admissions@yourdomain.com>"
 *   4. Nothing else changes; the UI already calls this.
 */

export type EmailAttachment = {
  filename: string;
  /** Raw bytes. Base64-encoded at the provider boundary, not before. */
  content: Buffer;
  contentType: string;
};

export type EmailMessage = {
  to: string;
  subject: string;
  /** Plain text. Always sent — some clients and most filters prefer it. */
  text: string;
  html?: string;
  attachments?: EmailAttachment[];
  replyTo?: string;
};

export type EmailResult =
  | { ok: true; id: string | null }
  | { ok: false; reason: 'not_configured' | 'rejected' | 'transport_error' };

const apiKey = process.env.RESEND_API_KEY;
const from = process.env.EMAIL_FROM;

export const isEmailConfigured = Boolean(apiKey && from);

/**
 * Sends one message. Never throws — callers get a typed result so a failed
 * send renders as a message rather than a stack trace on an admin screen.
 */
export async function sendEmail(message: EmailMessage): Promise<EmailResult> {
  if (!apiKey || !from) return { ok: false, reason: 'not_configured' };

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        ...(message.html ? { html: message.html } : {}),
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
        ...(message.attachments?.length
          ? {
              attachments: message.attachments.map((a) => ({
                filename: a.filename,
                content: a.content.toString('base64'),
                content_type: a.contentType,
              })),
            }
          : {}),
      }),
    });

    if (!response.ok) {
      // The provider's body may contain the recipient address; log the status
      // only, so an address does not end up in an application log.
      console.error('[email] provider rejected the message', response.status);
      return { ok: false, reason: 'rejected' };
    }

    const body = (await response.json().catch(() => null)) as { id?: string } | null;
    return { ok: true, id: body?.id ?? null };
  } catch (error) {
    console.error('[email] transport error', error);
    return { ok: false, reason: 'transport_error' };
  }
}
