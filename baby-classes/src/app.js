import express from 'express';
import { fileURLToPath } from 'node:url';
import * as data from './db.js';
import * as auth from './auth.js';
import { cancelBooking, cancelClass } from './mail.js';
import * as pages from './pages.js';
import * as views from './views.js';
import { addWeeks, isValidLocal, localNow } from './dates.js';

const file = (path) => fileURLToPath(new URL(path, import.meta.url));
const COOKIE = 'session';

export function createApp({ db, siteName = 'My Babytime', timeZone = 'Europe/London', secure = false, mailer = null }) {
  const app = express();
  const now = () => localNow(timeZone);
  const loginFailures = auth.failureLimiter();
  const resetRequests = auth.failureLimiter(3, 60 * 60 * 1000);
  const resetRequestsByIp = auth.failureLimiter(20, 60 * 60 * 1000);
  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure, path: '/' };

  app.disable('x-powered-by');
  if (secure) app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
    });
    next();
  });
  app.use(express.static(file('../public')));
  for (const font of ['@fontsource/comic-neue', '@fontsource-variable/nunito']) {
    app.use('/fonts', express.static(file(`../node_modules/${font}/files`)));
  }
  app.use(express.urlencoded({ extended: false, limit: '20kb' }));

  app.use((req, res, next) => {
    // Backs up the SameSite cookie: refuse form posts that come from other sites.
    const site = req.get('Sec-Fetch-Site');
    if (req.method === 'POST' && site && site !== 'same-origin' && site !== 'none') {
      return res.status(403).send('Request refused');
    }
    req.token = req.headers.cookie?.match(/(?:^|;\s*)session=([\w-]+)/)?.[1];
    req.member = req.token && auth.sessionMember(db, req.token);
    res.set('Cache-Control', 'no-store');
    res.page = (title, body) => res.send(views.layout(
      { member: req.member, siteName, path: req.path }, title, body, { status: req.query.status }));
    req.ctx = { member: req.member };
    next();
  });

  // --- helpers ---
  const text = (req, name, max = 200) => {
    const v = req.body?.[name];
    return typeof v === 'string' ? v.trim().slice(0, max) : '';
  };
  const password = (req) => (typeof req.body?.password === 'string' ? req.body.password : '');
  const passwordError = (p) => (p.length < 10 || p.length > 200) && 'Choose a password of 10 to 200 characters.';
  // Only ever return people to a class page, so ?next= can't send them to another site.
  const nextPath = (v) => (typeof v === 'string' && /^\/classes\/\d+$/.test(v) ? v : '');
  const signIn = (res, memberId) =>
    res.cookie(COOKIE, auth.createSession(db, memberId), { ...cookieOptions, maxAge: auth.SESSION_MS });
  const readDetails = (req) => ({
    name: text(req, 'name', 100), phone: text(req, 'phone', 30), baby_name: text(req, 'baby_name', 100),
  });
  const detailsError = (v) => (!v.name && 'Enter your name.') || (!/\d{5}/.test(v.phone.replace(/\D/g, '')) && 'Enter a phone number we can reach you on.');
  const isBooked = (classId, member) => !!member &&
    !!db.prepare('SELECT 1 FROM bookings WHERE class_id = ? AND member_id = ?').get(classId, member.id);

  const memberOnly = (req, res, next) => (req.member ? next() : res.redirect(303, '/login'));
  const adminOnly = (req, res, next) =>
    !req.member ? res.redirect(303, '/login')
    : req.member.is_admin ? next()
    : res.status(403).page('Not allowed', views.message('Organisers only', 'Your account can’t open this page.'));
  const notFound = (res) => res.status(404).page('Not found', views.message('Page not found', 'It may have moved or been removed.'));
  const loadClass = (req, res, next) => {
    req.cls = /^\d{1,12}$/.test(req.params.id) ? data.getClass(db, Number(req.params.id)) : undefined;
    if (!req.cls) return notFound(res);
    req.open = !req.cls.cancelled && req.cls.starts_at > now();
    next();
  };

  // --- classes and bookings ---
  const bookedIds = (member) => new Set(member ? data.memberClasses(db, member.id, now()).map((c) => c.id) : []);

  app.get('/', (req, res) => res.page('Baby classes in Cheshire',
    pages.home(req.ctx, data.upcomingClasses(db, now()).slice(0, 3), bookedIds(req.member), data.dropins(db))));
  app.get('/classes', (req, res) => res.page('Classes',
    pages.classes(req.ctx, data.upcomingClasses(db, now()), bookedIds(req.member), data.dropins(db))));
  app.get('/parties', (req, res) => res.page('Parties', pages.parties()));
  app.get('/about-us', (req, res) => res.page('About us', pages.about()));
  app.get('/cancellations', (req, res) => res.page('Payment and cancellations', pages.cancellations()));
  app.get('/privacy', (req, res) => res.page('Privacy', pages.privacy(siteName)));

  // Addresses from the old website, so existing links and search results still work.
  const moved = { '/book-online': '/classes', '/my-bookings': '/bookings', '/my-account': '/account',
    '/service-page/boogietime-or-diddi-disco-parties': '/parties' };
  for (const [from, to] of Object.entries(moved)) app.get(from, (req, res) => res.redirect(301, to));
  app.get(['/service-page/:name', '/booking-calendar/:name'], (req, res) => res.redirect(301, '/classes'));

  app.get('/classes/:id', loadClass, (req, res) =>
    res.page(req.cls.title, views.classPage(req.ctx, req.cls, isBooked(req.cls.id, req.member), req.open)));

  app.post('/classes/:id/book', memberOnly, loadClass, (req, res) => {
    const { id } = req.cls;
    const result = data.book(db, id, req.member.id, now(),
      (cls) => mailer?.notify('booked', cls, req.member.id));
    if (result === 'booked' || result === 'already') return res.redirect(303, `/classes/${id}?status=${result}`);
    const error = result === 'full' ? 'Sorry, the last place has just gone.' : 'Booking for this class has closed.';
    res.status(409).page(req.cls.title, views.classPage(req.ctx, data.getClass(db, id), false, req.open, error));
  });

  app.post('/classes/:id/unbook', memberOnly, loadClass, (req, res) => {
    if (!req.open) return res.redirect(303, `/classes/${req.cls.id}`);
    cancelBooking(db, mailer, req.cls, req.member.id, 'unbooked');
    res.redirect(303, '/bookings?status=unbooked');
  });

  app.get('/bookings', memberOnly, (req, res) =>
    res.page('My bookings', views.myBookings(req.ctx, data.memberClasses(db, req.member.id, now()))));

  // --- membership ---
  app.get('/register', (req, res) => req.member ? res.redirect(303, '/')
    : res.page('Join', views.register({}, nextPath(req.query.next))));

  app.post('/register', async (req, res) => {
    const v = { ...readDetails(req), email: text(req, 'email').toLowerCase() };
    const next = nextPath(req.body?.next);
    const fail = (error) => res.status(400).page('Join', views.register(v, next, error));
    const error = detailsError(v) || (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email) && 'Enter a valid email address.') || passwordError(password(req));
    if (error) return fail(error);
    const hash = await auth.hashPassword(password(req));
    const added = db.prepare(`INSERT INTO members (name, email, phone, baby_name, password_hash)
      VALUES (?, ?, ?, ?, ?) ON CONFLICT (email) DO NOTHING`).run(v.name, v.email, v.phone, v.baby_name, hash);
    if (!added.changes) return fail('That email already has an account. Log in instead.');
    signIn(res, added.lastInsertRowid);
    res.redirect(303, next || '/classes');
  });

  app.get('/login', (req, res) => req.member ? res.redirect(303, '/')
    : res.page('Log in', views.login({}, nextPath(req.query.next))));

  app.post('/login', async (req, res) => {
    const email = text(req, 'email').toLowerCase();
    const next = nextPath(req.body?.next);
    const key = `${req.ip}|${email}`;
    const fail = (status, error) => res.status(status).page('Log in', views.login({ email }, next, error));
    if (loginFailures.blocked(key)) return fail(429, 'Too many attempts. Try again in 15 minutes.');
    loginFailures.fail(key); // counted before the slow check so parallel guesses can't slip past
    const found = db.prepare('SELECT id, password_hash FROM members WHERE email = ?').get(email);
    if (!(await auth.verifyPassword(password(req).slice(0, 200), found?.password_hash))) {
      return fail(401, 'That email and password don’t match.');
    }
    loginFailures.clear(key);
    signIn(res, found.id);
    res.redirect(303, next || '/classes');
  });

  app.post('/logout', (req, res) => {
    if (req.token) auth.endSession(db, req.token);
    res.clearCookie(COOKIE, cookieOptions).redirect(303, '/');
  });

  app.get('/account', memberOnly, (req, res) => res.page('My details', views.account(req.member, req.member)));
  app.post('/account', memberOnly, (req, res) => {
    const v = readDetails(req);
    const error = detailsError(v);
    if (error) return res.status(400).page('My details', views.account(req.member, v, error));
    db.prepare('UPDATE members SET name = ?, phone = ?, baby_name = ? WHERE id = ?').run(v.name, v.phone, v.baby_name, req.member.id);
    res.redirect(303, '/account?status=saved');
  });

  app.get('/account/delete', memberOnly, (req, res) => res.page('Delete my account', pages.deleteAccount()));
  app.post('/account/delete', memberOnly, async (req, res) => {
    const fail = (status, error) => res.status(status).page('Delete my account', pages.deleteAccount(error));
    if (req.member.is_admin) return fail(403, 'Organiser accounts can’t be deleted here.');
    const key = `delete|${req.member.id}`;
    if (loginFailures.blocked(key)) return fail(429, 'Too many attempts. Try again in 15 minutes.');
    loginFailures.fail(key);
    if (!(await auth.verifyPassword(password(req).slice(0, 200), req.member.password_hash))) return fail(401, 'That password isn’t right.');
    loginFailures.clear(key);
    db.prepare('DELETE FROM members WHERE id = ?').run(req.member.id); // bookings, sessions and emails go with it
    res.clearCookie(COOKIE, cookieOptions).redirect(303, '/?status=deleted');
  });

  app.get('/forgot', (req, res) => res.page('Forgotten password', pages.forgot(!!mailer)));
  app.post('/forgot', (req, res) => {
    if (!mailer) return res.redirect(303, '/forgot');
    const email = text(req, 'email').toLowerCase();
    // Same answer whether or not the address is a member's, or has hit the limit.
    if (!resetRequests.blocked(email) && !resetRequestsByIp.blocked(req.ip)) {
      resetRequests.fail(email);
      resetRequestsByIp.fail(req.ip);
      const m = db.prepare('SELECT id, email FROM members WHERE email = ?').get(email);
      if (m) mailer.sendReset(m.email, auth.createReset(db, m.id));
    }
    res.page('Check your email', pages.forgotSent());
  });

  const expired = (res) => res.status(410).page('Link expired', views.message('This link has expired', 'Ask for a new one from the log in page.'));
  app.get('/reset/:token', (req, res) => auth.resetMemberId(db, req.params.token)
    ? res.page('New password', views.reset(req.params.token)) : expired(res));
  app.post('/reset/:token', async (req, res) => {
    const error = passwordError(password(req));
    if (error) return res.status(400).page('New password', views.reset(req.params.token, error));
    const hash = await auth.hashPassword(password(req));
    const memberId = auth.resetMemberId(db, req.params.token);
    if (!memberId) return expired(res);
    auth.setPasswordHash(db, memberId, hash);
    res.redirect(303, '/login?status=password');
  });

  // --- organisers ---
  app.use('/admin', adminOnly);

  app.get('/admin', (req, res) => res.page('Organise',
    views.admin(data.upcomingClasses(db, now(), { includeCancelled: true }), data.pastClasses(db, now()))));

  function readClass(req) {
    const v = {
      title: text(req, 'title', 100), location: text(req, 'location'), age_range: text(req, 'age_range', 60),
      price: text(req, 'price', 60), description: text(req, 'description', 2000),
      date: text(req, 'date'), time: text(req, 'time'), weeks: text(req, 'weeks') || '1',
      duration_minutes: text(req, 'duration_minutes'), capacity: text(req, 'capacity'),
    };
    const between = (s, min, max) => /^\d+$/.test(s) && Number(s) >= min && Number(s) <= max;
    const startsAt = `${v.date}T${v.time.slice(0, 5)}`;
    const error =
      (!v.title && 'Enter a class name.') || (!v.location && 'Enter a location.') ||
      (!isValidLocal(startsAt) && 'Enter a valid date and start time.') ||
      (startsAt <= now() && 'Choose a date and time in the future.') ||
      (!between(v.duration_minutes, 5, 480) && 'Length must be 5 to 480 minutes.') ||
      (!between(v.capacity, 1, 200) && 'Places must be between 1 and 200.') ||
      (!between(v.weeks, 1, 26) && 'Repeat for between 1 and 26 weeks.');
    return { v, startsAt, error, columns: [v.title, v.description, v.age_range, v.location, v.price, Number(v.duration_minutes), Number(v.capacity)] };
  }

  app.get('/admin/classes/new', (req, res) =>
    res.page('Schedule a class', views.classForm({ duration_minutes: 45, capacity: 10, weeks: 1 })));

  app.post('/admin/classes', (req, res) => {
    const { v, startsAt, error, columns } = readClass(req);
    if (error) return res.status(400).page('Schedule a class', views.classForm(v, error));
    const insert = db.prepare(`INSERT INTO classes (title, description, age_range, location, price, duration_minutes, capacity, starts_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    data.transaction(db, () => {
      for (let week = 0; week < Number(v.weeks); week++) insert.run(...columns, addWeeks(startsAt, week));
    });
    res.redirect(303, '/admin?status=scheduled');
  });

  app.get('/admin/classes/:id', loadClass, (req, res) =>
    res.page(req.cls.title, views.manageClass(req.cls, data.attendees(db, req.cls.id), req.open)));

  const openOnly = (req, res, next) => (req.open ? next() : res.redirect(303, `/admin/classes/${req.cls.id}`));

  app.get('/admin/classes/:id/edit', loadClass, openOnly, (req, res) => {
    const [date, time] = req.cls.starts_at.split('T');
    res.page('Edit class', views.classForm({ ...req.cls, date, time }, null, req.cls.id));
  });

  app.post('/admin/classes/:id/edit', loadClass, openOnly, (req, res) => {
    const { id } = req.cls;
    const { v, startsAt, error, columns } = readClass(req);
    let status = 'updated';
    const problem = error || data.transaction(db, () => {
      const before = data.getClass(db, id);
      const { booked } = before;
      if (Number(v.capacity) < booked) return `${booked} people are already booked, so places can’t go below ${booked}.`;
      db.prepare(`UPDATE classes SET title = ?, description = ?, age_range = ?, location = ?, price = ?,
        duration_minutes = ?, capacity = ?, starts_at = ? WHERE id = ?`).run(...columns, startsAt, id);
      const after = data.getClass(db, id);
      const moved = ['starts_at', 'duration_minutes', 'location'].some((f) => after[f] !== before[f]);
      if (!moved || !booked) return;
      status = mailer ? 'updated-emailed' : 'updated-tell';
      if (mailer) for (const m of data.attendees(db, id)) mailer.notify('changed', after, m.id);
    });
    if (problem) return res.status(400).page('Edit class', views.classForm(v, problem, id));
    res.redirect(303, `/admin/classes/${id}?status=${status}`);
  });

  app.post('/admin/classes/:id/cancel', loadClass, openOnly, (req, res) => {
    cancelClass(db, mailer, req.cls);
    res.redirect(303, `/admin/classes/${req.cls.id}?status=${mailer ? 'cancelled-emailed' : 'cancelled'}`);
  });

  app.post('/admin/classes/:id/remove/:memberId', loadClass, openOnly, (req, res) => {
    cancelBooking(db, mailer, req.cls, req.params.memberId, 'removed');
    res.redirect(303, `/admin/classes/${req.cls.id}?status=${mailer ? 'removed-emailed' : 'removed'}`);
  });

  app.get('/admin/timetable', (req, res) =>
    res.page('Boogietime timetable', pages.adminTimetable(data.dropins(db, { includeHidden: true }))));
  app.get('/admin/timetable/new', (req, res) => res.page('Add a session', pages.timetableForm({ day: 1 })));

  const saveSession = (req, res) => {
    const id = req.session?.id;
    const v = {
      day: Number(text(req, 'day')), title: text(req, 'title', 100), doors: text(req, 'doors').slice(0, 5),
      starts: text(req, 'starts').slice(0, 5), ends: text(req, 'ends').slice(0, 5), location: text(req, 'location'),
      age_range: text(req, 'age_range', 60), price: text(req, 'price'), description: text(req, 'description', 2000),
      note: text(req, 'note', 100), hidden: text(req, 'hidden') ? 1 : 0,
    };
    const isTime = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
    const error = (!v.title && 'Enter a session name.') || (!v.location && 'Enter a location.') || (!v.price && 'Enter a price.') ||
      (!(Number.isInteger(v.day) && v.day >= 1 && v.day <= 7) && 'Choose a day.') ||
      ((!isTime(v.starts) || !isTime(v.ends) || (v.doors && !isTime(v.doors))) && 'Enter valid times.') ||
      (v.ends <= v.starts && 'The end time must be after the start time.') ||
      (v.doors > v.starts && 'The arrival time can’t be after the start time.');
    if (error) return res.status(400).page('Timetable', pages.timetableForm(v, error, id));
    data.saveDropin(db, v, id);
    res.redirect(303, '/admin/timetable?status=timetable');
  };
  const loadSession = (req, res, next) => {
    req.session = db.prepare('SELECT * FROM dropins WHERE id = ?').get(req.params.id);
    return req.session ? next() : notFound(res);
  };
  app.post('/admin/timetable', saveSession);
  app.get('/admin/timetable/:id', loadSession, (req, res) =>
    res.page('Edit session', pages.timetableForm(req.session, null, req.session.id)));
  app.post('/admin/timetable/:id', loadSession, saveSession);
  app.post('/admin/timetable/:id/delete', loadSession, (req, res) => {
    db.prepare('DELETE FROM dropins WHERE id = ?').run(req.session.id);
    res.redirect(303, '/admin/timetable?status=timetable');
  });

  const allMembers = () => db.prepare('SELECT * FROM members ORDER BY name COLLATE NOCASE').all();
  app.get('/admin/members', (req, res) => res.page('Members', views.members(allMembers())));
  app.post('/admin/members/:id/reset', (req, res) => {
    const m = db.prepare('SELECT id, name FROM members WHERE id = ?').get(req.params.id);
    if (!m) return notFound(res);
    const url = `${req.protocol}://${req.get('host')}/reset/${auth.createReset(db, m.id)}`;
    res.page('Members', views.members(allMembers(), { name: m.name, url }));
  });

  app.use((req, res) => notFound(res));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(err);
    res.status(status).send(status === 500 ? 'Something went wrong. Please try again.' : 'Bad request');
  });
  return app;
}
