import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { openDb } from './db.js';
import { ensureAdmin } from './auth.js';

const env = process.env;
const db = openDb(env.DATABASE_PATH || fileURLToPath(new URL('../data/baby-classes.db', import.meta.url)));

if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) await ensureAdmin(db, env.ADMIN_EMAIL, env.ADMIN_PASSWORD);
if (!db.prepare('SELECT 1 FROM members WHERE is_admin = 1').get()) {
  console.warn('No organiser account yet. Restart with ADMIN_EMAIL and ADMIN_PASSWORD set to create one.');
}

const app = createApp({
  db, siteName: env.SITE_NAME, timeZone: env.TIME_ZONE, secure: env.NODE_ENV === 'production',
});
const port = Number(env.PORT) || 3000;
app.listen(port, (err) => {
  if (err) throw err;
  console.log(`Baby Classes is running at http://localhost:${port}`);
});
