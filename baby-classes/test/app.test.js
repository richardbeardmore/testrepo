import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';
import { ensureAdmin } from '../src/auth.js';
import { createMailer } from '../src/mail.js';
import { addWeeks, isValidLocal } from '../src/dates.js';

const PASSWORD = 'correct-horse';
let db, server, base, mailer, sent, sendError;

beforeEach(async () => {
  db = openDb(':memory:');
  await ensureAdmin(db, 'admin@example.com', PASSWORD);
  sent = [];
  sendError = null;
  const transport = { async sendMail(m) { if (sendError) throw sendError; sent.push(m); } };
  mailer = createMailer({ db, transport, from: 'us@example.com', siteUrl: 'https://classes.example/' });
  server = createApp({ db, mailer }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${server.address().port}`;
});
afterEach(async () => { await mailer.flush(); server.closeAllConnections(); server.close(); db.close(); });

function browser() {
  let cookie = '';
  const go = async (path, body, headers = {}) => {
    const res = await fetch(base + path, {
      method: body ? 'POST' : 'GET', redirect: 'manual',
      headers: { cookie, ...headers }, body: body && new URLSearchParams(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, location: res.headers.get('location'), text: await res.text() };
  };
  return { go };
}
async function member(name) {
  const b = browser();
  const res = await b.go('/register', { name, phone: '07700 900123', email: `${name}@example.com`, password: PASSWORD });
  assert.equal(res.status, 303);
  return b;
}
async function admin() {
  const b = browser();
  assert.equal((await b.go('/login', { email: 'admin@example.com', password: PASSWORD })).status, 303);
  return b;
}
const CLASS = { title: 'Baby Yoga', date: '2099-03-23', time: '10:00', duration_minutes: '45', capacity: '2', weeks: '1', location: 'Village Hall' };
const booked = (id = 1) => db.prepare('SELECT COUNT(*) n FROM bookings WHERE class_id = ?').get(id).n;

test('simultaneous bookings never exceed capacity', async () => {
  await (await admin()).go('/admin/classes', CLASS);
  const people = await Promise.all(['ann', 'bob', 'cat', 'dee', 'eve'].map(member));
  const results = await Promise.all(people.map((p) => p.go('/classes/1/book', {})));
  assert.deepEqual(results.map((r) => r.status).sort(), [303, 303, 409, 409, 409]);
  assert.equal(booked(), 2);
});

test('a member holds one place, and cancelling frees it', async () => {
  await (await admin()).go('/admin/classes', { ...CLASS, capacity: '1' });
  const [ann, bob] = [await member('ann'), await member('bob')];
  await ann.go('/classes/1/book', {});
  assert.match((await ann.go('/classes/1/book', {})).location, /already/);
  assert.equal((await bob.go('/classes/1/book', {})).status, 409);
  assert.match((await ann.go('/bookings')).text, /Baby Yoga/);
  await ann.go('/classes/1/unbook', {});
  assert.equal((await bob.go('/classes/1/book', {})).status, 303);
  assert.equal(booked(), 1);
});

test('visitors must log in to book, and return to the class afterwards', async () => {
  await (await admin()).go('/admin/classes', CLASS);
  const v = browser();
  assert.match((await v.go('/classes')).text, /Log in to book/);
  assert.equal((await v.go('/classes/1/book', {})).location, '/login');
  assert.equal(booked(), 0);
  const creds = { email: 'admin@example.com', password: PASSWORD };
  assert.equal((await v.go('/login', { ...creds, next: '/classes/1' })).location, '/classes/1');
  assert.equal((await browser().go('/login', { ...creds, next: '//evil.example' })).location, '/classes');
});

test('members cannot use organiser pages', async () => {
  const ann = await member('ann');
  for (const path of ['/admin', '/admin/members', '/admin/classes/new']) assert.equal((await ann.go(path)).status, 403);
  assert.equal((await ann.go('/admin/classes', CLASS)).status, 403);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM classes').get().n, 0);
});

test('past and cancelled classes cannot be booked', async () => {
  const boss = await admin();
  await boss.go('/admin/classes', { ...CLASS, weeks: '2' });
  await boss.go('/admin/classes/1/cancel', {});
  db.exec("UPDATE classes SET starts_at = '2020-01-01T10:00' WHERE id = 2");
  const ann = await member('ann');
  assert.equal((await ann.go('/classes/1/book', {})).status, 409);
  assert.equal((await ann.go('/classes/2/book', {})).status, 409);
  assert.doesNotMatch((await ann.go('/classes')).text, /li class="class[^]*Baby Yoga<\/a>/);
});

test('weekly repeats, and places cannot drop below bookings', async () => {
  const boss = await admin();
  await boss.go('/admin/classes', { ...CLASS, weeks: '3' });
  assert.deepEqual(db.prepare('SELECT starts_at FROM classes').all().map((c) => c.starts_at),
    ['2099-03-23T10:00', '2099-03-30T10:00', '2099-04-06T10:00']);
  await (await member('ann')).go('/classes/1/book', {});
  await (await member('bob')).go('/classes/1/book', {});
  assert.equal((await boss.go('/admin/classes/1/edit', { ...CLASS, capacity: '1' })).status, 400);
  assert.equal((await boss.go('/admin/classes/1/edit', { ...CLASS, capacity: '5' })).status, 303);
  assert.equal((await boss.go('/admin/classes', { ...CLASS, date: '2020-01-01' })).status, 400);
});

test('reset link works once and signs out old sessions', async () => {
  const ann = await member('ann');
  const { text } = await (await admin()).go('/admin/members/2/reset', {});
  const path = text.match(/\/reset\/[\w-]+/)[0];
  assert.equal((await browser().go(path, { password: 'a-brand-new-one' })).status, 303);
  assert.equal((await browser().go(path, { password: 'another-new-one' })).status, 410);
  assert.equal((await ann.go('/bookings')).location, '/login');
  assert.equal((await browser().go('/login', { email: 'ann@example.com', password: PASSWORD })).status, 401);
  assert.equal((await browser().go('/login', { email: 'ann@example.com', password: 'a-brand-new-one' })).status, 303);
});

test('repeated wrong passwords are blocked', async () => {
  const guess = () => browser().go('/login', { email: 'admin@example.com', password: 'wrong' });
  for (let i = 0; i < 8; i++) assert.equal((await guess()).status, 401);
  assert.equal((await guess()).status, 429);
});

test('user text is escaped, cross-site posts and duplicate emails refused', async () => {
  const ann = await member('ann');
  await ann.go('/account', { name: '<script>x</script>', phone: '07700900123' });
  const page = (await (await admin()).go('/admin/members')).text;
  assert.match(page, /&lt;script&gt;/);
  assert.doesNotMatch(page, /<script>/);
  assert.equal((await ann.go('/account', { name: 'x', phone: '07700900123' }, { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await browser().go('/register', { name: 'a', phone: '07700900123', email: 'ANN@example.com', password: PASSWORD })).status, 400);
});

test('date helpers', () => {
  assert.equal(isValidLocal('2099-02-30T10:00'), false);
  assert.equal(isValidLocal('2099-02-28T10:00'), true);
  assert.equal(addWeeks('2099-12-28T09:30', 1), '2100-01-04T09:30');
});

const mail = () => sent.map((m) => `${m.to.address} ${m.subject.split(':')[0]}`);
// Wait for the current delivery run, then make sure nothing due was left behind.
const settle = async () => { await mailer.flush(); await mailer.flush(); };

test('booking and cancelling each send the member one email', async () => {
  await (await admin()).go('/admin/classes', { ...CLASS, price: '£9' });
  const ann = await member('ann');
  await ann.go('/classes/1/book', {});
  await ann.go('/classes/1/book', {}); // already booked: no second email
  await settle();
  assert.deepEqual(mail(), ['ann@example.com Booked']);
  assert.match(sent[0].text, /Baby Yoga\nMonday 23 March, 10:00 to 10:45\nVillage Hall/);
  assert.match(sent[0].text, /My Babytime$/);
  assert.match((await ann.go('/')).text, /<title>Baby classes in Cheshire – My Babytime<\/title>/);
  assert.match(sent[0].text, /£9 - pay in class by card or cash/);
  assert.match((await ann.go('/classes/1')).text, /Pay in class by card or cash/);
  assert.match(sent[0].text, /https:\/\/classes\.example\/classes\/1\n/);
  await ann.go('/classes/1/unbook', {});
  await ann.go('/classes/1/unbook', {});
  await settle();
  assert.deepEqual(mail().slice(1), ['ann@example.com Booking cancelled']);
});

test('cancelling a class emails everyone still booked', async () => {
  const boss = await admin();
  await boss.go('/admin/classes', { ...CLASS, capacity: '3' });
  for (const n of ['ann', 'bob', 'cat']) await (await member(n)).go('/classes/1/book', {});
  await boss.go('/admin/classes/1/remove/2', {});
  await settle();
  sent.length = 0;
  await boss.go('/admin/classes/1/cancel', {});
  await boss.go('/admin/classes/1/cancel', {});
  await settle();
  assert.deepEqual(mail(), ['bob@example.com Class cancelled', 'cat@example.com Class cancelled']);
  assert.match((await boss.go('/admin/classes/1')).text, /Emailed/);
});

test('a mail outage never blocks booking; emails are retried, then flagged', async () => {
  const boss = await admin();
  await boss.go('/admin/classes', CLASS);
  const ann = await member('ann');
  sendError = Object.assign(new Error('down'), { code: 'ECONNECTION' });
  assert.equal((await ann.go('/classes/1/book', {})).status, 303);
  await boss.go('/admin/classes/1/cancel', {});
  await settle();
  // The undelivered confirmation is superseded by the cancellation.
  assert.deepEqual(db.prepare('SELECT kind, status FROM outbox').all().map((r) => ({ ...r })),
    [{ kind: 'class_cancelled', status: 'pending' }]);
  const makeDue = () => db.exec('UPDATE outbox SET next_attempt_at = 0');
  for (let i = 0; i < 5; i++) { makeDue(); await settle(); }
  assert.match((await boss.go('/admin/classes/1')).text, /Not delivered/);

  db.exec("UPDATE outbox SET status = 'pending', attempts = 1, next_attempt_at = 0");
  sendError = null;
  await settle();
  assert.deepEqual(mail(), ['ann@example.com Class cancelled']);
});

test('one member cannot trigger unlimited emails', async () => {
  await (await admin()).go('/admin/classes', CLASS);
  const ann = await member('ann');
  for (let i = 0; i < 25; i++) {
    await ann.go('/classes/1/book', {});
    await settle();
    await ann.go('/classes/1/unbook', {});
    await settle();
  }
  assert.equal(sent.length, 40);
});

test('moving a class emails people booked; other edits do not', async () => {
  const boss = await admin();
  await boss.go('/admin/classes', CLASS);
  await (await member('ann')).go('/classes/1/book', {});
  await settle();
  assert.match((await boss.go('/admin/classes/1/edit', { ...CLASS, capacity: '5' })).location, /updated$/);
  await settle();
  assert.equal(sent.length, 1);
  assert.match((await boss.go('/admin/classes/1/edit', { ...CLASS, time: '11:30' })).location, /updated-emailed/);
  await settle();
  assert.equal(mail()[1], 'ann@example.com Changed');
  assert.match(sent[1].text, /11:30 to 12:15/);
});

test('members can reset their own password; strangers learn nothing', async () => {
  await member('ann');
  const known = await browser().go('/forgot', { email: 'Ann@example.com' });
  const unknown = await browser().go('/forgot', { email: 'nobody@example.com' });
  assert.equal(known.text, unknown.text);
  assert.equal(sent.length, 1);
  const path = sent[0].text.match(/https:\/\/classes\.example(\/reset\/[\w-]+)/)[1];
  assert.equal((await browser().go(path, { password: 'a-brand-new-one' })).status, 303);
  for (let i = 0; i < 5; i++) await browser().go('/forgot', { email: 'ann@example.com' });
  assert.equal(sent.length, 3);
});

test('deleting an account needs the password and releases places', async () => {
  await (await admin()).go('/admin/classes', CLASS);
  const ann = await member('ann');
  await ann.go('/classes/1/book', {});
  assert.equal((await ann.go('/account/delete', { password: 'wrong' })).status, 401);
  assert.equal(booked(), 1);
  assert.equal((await ann.go('/account/delete', { password: PASSWORD })).status, 303);
  assert.equal(booked(), 0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM members WHERE email LIKE 'ann%'").get().n, 0);
  assert.equal((await (await admin()).go('/account/delete', { password: PASSWORD })).status, 403);
});

test('organisers can edit the drop-in timetable', async () => {
  const boss = await admin();
  const s = { day: '6', title: 'Saturday Special', starts: '10:00', ends: '10:45', location: 'Hall', price: '£8' };
  assert.equal((await boss.go('/admin/timetable', { ...s, ends: '09:00' })).status, 400);
  assert.equal((await boss.go('/admin/timetable', s)).status, 303);
  const { id } = db.prepare("SELECT id FROM dropins WHERE title = 'Saturday Special'").get();
  assert.match((await browser().go('/classes')).text, /Saturday Special/);
  await boss.go(`/admin/timetable/${id}`, { ...s, note: 'No session on 5 April' });
  assert.match((await browser().go('/')).text, /No session on 5 April/);
  await boss.go(`/admin/timetable/${id}`, { ...s, hidden: '1' });
  assert.doesNotMatch((await browser().go('/classes')).text, /Saturday Special/);
  await boss.go(`/admin/timetable/${id}/delete`, {});
  assert.equal((await boss.go(`/admin/timetable/${id}`)).status, 404);
  assert.equal((await (await member('ann')).go('/admin/timetable', s)).status, 403);
});

test('information pages load and old web addresses redirect', async () => {
  const v = browser();
  for (const p of ['/', '/classes', '/parties', '/about-us', '/cancellations', '/privacy', '/forgot']) {
    assert.equal((await v.go(p)).status, 200, p);
  }
  assert.equal((await v.go('/book-online')).location, '/classes');
  assert.equal((await v.go('/service-page/monday-cranage-boogietime-baby')).location, '/classes');
  assert.equal((await v.go('/service-page/boogietime-or-diddi-disco-parties')).location, '/parties');
});
