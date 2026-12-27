import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { openDb } from './db.js';
import { ensureAdmin } from './auth.js';
import { createMailer, smtpTransport } from './mail.js';

const env = process.env;
const db = openDb(env.DATABASE_PATH || fileURLToPath(new URL('../data/baby-classes.db', import.meta.url)));

if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) await ensureAdmin(db, env.ADMIN_EMAIL, env.ADMIN_PASSWORD);
if (!db.prepare('SELECT 1 FROM members WHERE is_admin = 1').get()) {
  console.warn('No organiser account yet. Restart with ADMIN_EMAIL and ADMIN_PASSWORD set to create one.');
}

let mailer = null;
if (env.SMTP_URL) {
  if (!env.MAIL_FROM || !env.SITE_URL) throw new Error('SMTP_URL also needs MAIL_FROM and SITE_URL');
  mailer = createMailer({
    db, transport: smtpTransport(env.SMTP_URL), from: env.MAIL_FROM, siteName: env.SITE_NAME, siteUrl: env.SITE_URL,
  });
  mailer.start();
} else {
  console.warn('Emails are off. Set SMTP_URL, MAIL_FROM and SITE_URL to send them.');
}

const app = createApp({
  db, mailer, siteName: env.SITE_NAME, timeZone: env.TIME_ZONE, secure: env.NODE_ENV === 'production',
});
const port = Number(env.PORT) || 3000;
app.listen(port, (err) => {
  if (err) throw err;
  console.log(`My Babytime is running at http://localhost:${port}`);
});
