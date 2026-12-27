import nodemailer from 'nodemailer';
import { endTime, formatDay, formatTime } from './dates.js';
import { transaction } from './db.js';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const RETRY_AFTER = [1, 5, 30, 120, 360].map((m) => m * MINUTE);
const KEEP_MS = 30 * DAY;
// Emails a member can trigger in a day, so booking and cancelling repeatedly can't flood an inbox.
const MEMBER_DAILY_LIMIT = 40;

const TEMPLATES = {
  booked: {
    subject: (c) => `Booked: ${c.title}, ${formatDay(c.starts_at)}`,
    intro: 'Your place is booked. It covers you and your baby.',
    outro: (url, c) => `Can't make it? Please cancel so someone else can have the place:\n${url}/classes/${c.id}`,
  },
  unbooked: {
    subject: (c) => `Booking cancelled: ${c.title}, ${formatDay(c.starts_at)}`,
    intro: 'As you asked, your booking for this class is cancelled.',
    outro: (url) => `See other classes:\n${url}/classes`,
  },
  removed: {
    subject: (c) => `Booking cancelled: ${c.title}, ${formatDay(c.starts_at)}`,
    intro: 'The organiser has cancelled your booking for this class. The class itself is still going ahead.',
    outro: (url) => `See other classes:\n${url}/classes`,
  },
  changed: {
    subject: (c) => `Changed: ${c.title}, ${formatDay(c.starts_at)}`,
    intro: 'The time or place of a class you are booked on has changed. Your place is safe. The new details are:',
    outro: (url, c) => `Can't make it? Please cancel so someone else can have the place:\n${url}/classes/${c.id}`,
  },
  class_cancelled: {
    subject: (c) => `Class cancelled: ${c.title}, ${formatDay(c.starts_at)}`,
    intro: 'Sorry, this class has been cancelled and will not be running.',
    outro: (url) => `See other classes:\n${url}/classes`,
  },
};
const MEMBER_TRIGGERED = ['booked', 'unbooked'];

// Members' names are left out: addresses aren't verified, so a made-up "name"
// could otherwise be used to send someone else a message of the sender's choosing.
function compose(kind, cls, siteName, siteUrl) {
  const t = TEMPLATES[kind];
  const lines = [
    'Hello,', '', t.intro, '',
    cls.title,
    `${formatDay(cls.starts_at)}, ${formatTime(cls.starts_at)} to ${endTime(cls)}`,
    cls.location,
    ...(kind === 'booked' && cls.price ? [`${cls.price} - pay in class by card or cash`] : []),
    '', t.outro(siteUrl, cls), '', siteName,
  ];
  return { subject: t.subject(cls), body: lines.join('\n') };
}

export function smtpTransport(url) {
  return nodemailer.createTransport({ url, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000 });
}

/**
 * Emails are written to the outbox table, in the same transaction as the change
 * they describe, and delivered in the background with retries.
 */
export function createMailer({ db, transport, from, siteName = 'My Babytime', siteUrl }) {
  siteUrl = siteUrl.replace(/\/+$/, '');
  let running = null;
  let timer;

  /** Queue an email. Call inside the transaction that makes the change. */
  function notify(kind, cls, memberId) {
    // Only the latest news about a booking matters, so drop anything still waiting to go.
    db.prepare("DELETE FROM outbox WHERE class_id = ? AND member_id = ? AND status = 'pending'").run(cls.id, memberId);
    if (MEMBER_TRIGGERED.includes(kind)) {
      const { n } = db.prepare(`SELECT COUNT(*) AS n FROM outbox WHERE member_id = ? AND created_at > ?
        AND kind IN ('booked', 'unbooked')`).get(memberId, Date.now() - DAY);
      if (n >= MEMBER_DAILY_LIMIT) return;
    }
    const { subject, body } = compose(kind, cls, siteName, siteUrl);
    db.prepare(`INSERT INTO outbox (kind, class_id, member_id, recipient, subject, body, created_at, next_attempt_at)
      SELECT ?, ?, id, email, ?, ?, ?, ? FROM members WHERE id = ?`)
      .run(kind, cls.id, subject, body, Date.now(), Date.now(), memberId);
    setImmediate(flush);
  }

  async function deliverDue() {
    const next = db.prepare("SELECT * FROM outbox WHERE status = 'pending' AND next_attempt_at <= ? ORDER BY id LIMIT 1");
    for (let m; (m = next.get(Date.now())); ) {
      try {
        await transport.sendMail({ from, to: { name: '', address: m.recipient }, subject: m.subject, text: m.body });
        db.prepare("UPDATE outbox SET status = 'sent' WHERE id = ?").run(m.id);
      } catch (err) {
        const rejected = err.code === 'EENVELOPE' && err.responseCode >= 500;
        const delay = rejected ? undefined : RETRY_AFTER[m.attempts];
        console.error(`Email ${m.id} (${m.kind}) failed, ${delay ? 'will retry' : 'giving up'}: ${err.code ?? err.message}`);
        db.prepare('UPDATE outbox SET status = ?, attempts = attempts + 1, next_attempt_at = ? WHERE id = ?')
          .run(delay ? 'pending' : 'failed', Date.now() + (delay ?? 0), m.id);
      }
    }
    db.prepare("DELETE FROM outbox WHERE status <> 'pending' AND created_at < ?").run(Date.now() - KEEP_MS);
  }

  /** Email a password reset link. Not kept in the outbox, so the link is never stored. */
  function sendReset(address, token) {
    const text = ['Hello,', '', 'Use this link to choose a new password. It works once, for 24 hours:', `${siteUrl}/reset/${token}`,
      '', 'If you didn\'t ask for this, you can ignore this email.', '', siteName].join('\n');
    transport.sendMail({ from, to: { name: '', address }, subject: 'Choose a new password', text })
      .catch((err) => console.error(`Password reset email failed: ${err.code ?? err.message}`));
  }

  /** Deliver everything that is due. Only one delivery run happens at a time. */
  function flush() {
    running ??= deliverDue()
      .catch((err) => console.error('Email delivery stopped:', err))
      .finally(() => { running = null; });
    return running;
  }

  return {
    notify,
    sendReset,
    flush,
    start() { flush(); timer = setInterval(flush, 30 * 1000); },
    stop() { clearInterval(timer); },
  };
}

/** Cancel a class and queue an email to everyone booked on it. */
export function cancelClass(db, mailer, cls) {
  transaction(db, () => {
    db.prepare('UPDATE classes SET cancelled = 1 WHERE id = ?').run(cls.id);
    if (!mailer) return;
    for (const b of db.prepare('SELECT member_id FROM bookings WHERE class_id = ?').all(cls.id)) {
      mailer.notify('class_cancelled', cls, b.member_id);
    }
  });
}

/** Release a place and queue the matching email. */
export function cancelBooking(db, mailer, cls, memberId, kind) {
  transaction(db, () => {
    const { changes } = db.prepare('DELETE FROM bookings WHERE class_id = ? AND member_id = ?').run(cls.id, memberId);
    if (changes) mailer?.notify(kind, cls, memberId);
  });
}
