import { CONTACT } from './content.js';
import { endTime, formatDay, formatTime } from './dates.js';

class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const render = (v) =>
  v instanceof Safe ? v.s
  : Array.isArray(v) ? v.map(render).join('')
  : v == null || v === false ? ''
  : String(v).replace(/[&<>"']/g, (c) => ESC[c]);
/** Tagged template that escapes every interpolated value unless it is itself html``. */
export const html = (strings, ...values) =>
  new Safe(strings.reduce((out, s, i) => out + render(values[i - 1]) + s));

const NOTICES = {
  booked: 'You’re booked in. See you there!',
  already: 'You already have a place on this class.',
  unbooked: 'Your booking is cancelled and the place has been released.',
  saved: 'Your details are saved.',
  scheduled: 'Scheduled. Members can book now.',
  updated: 'Class updated.',
  'updated-tell': 'Class updated. The time or place changed, so please tell the people already booked.',
  'updated-emailed': 'Class updated. Everyone booked is being emailed the new time and place.',
  timetable: 'Timetable updated.',
  deleted: 'Your account and bookings are deleted.',
  cancelled: 'Class cancelled. Nobody is told automatically, so please contact the people on the list.',
  'cancelled-emailed': 'Class cancelled. Everyone booked is being emailed; the list below shows who has been told.',
  removed: 'Booking removed and the place released. They aren’t told automatically, so please contact them.',
  'removed-emailed': 'Booking removed and the place released. They’re being told by email.',
  password: 'Password changed. Log in with your new one.',
};

export function layout(ctx, title, body, { status } = {}) {
  const { member, siteName, path } = ctx;
  const link = (href, text) => html`<a href="${href}" ${path === href && html`aria-current="page"`}>${text}</a>`;
  return html`<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} – ${siteName}</title>
<meta name="description" content="Baby massage, baby yoga, signing and Boogietime music and movement classes in Cheshire, from birth onwards.">
<link rel="stylesheet" href="/styles.css">
<link rel="icon" href="/favicon.png" type="image/png">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header>
${path === '/' && html`<div class="banner"><img src="/banner.webp" width="1320" height="417" alt="${siteName}: puppets and friends in a grassy meadow"></div>`}
<div class="top ${path === '/' ? 'home' : ''}"><div class="wrap">
  ${path !== '/' && html`<a class="brand" href="/"><img src="/logo.png" alt="" width="60" height="60">${siteName}</a>`}
  <nav aria-label="Main">
    ${link('/', 'Home')}${link('/classes', 'Classes')}${link('/parties', 'Parties')}${link('/about-us', 'About us')}
  </nav>
  <nav aria-label="Your account">
    ${member
      ? html`${link('/bookings', 'My bookings')}${link('/account', 'My details')}${member.is_admin ? link('/admin', 'Organise') : ''}
        <form method="post" action="/logout"><button class="linkish">Log out</button></form>`
      : html`${link('/login', 'Log in')}${link('/register', 'Join')}`}
  </nav>
</div></div></header>
<main id="main" class="wrap">
  ${NOTICES[status] && html`<p class="notice" role="status">${NOTICES[status]}</p>`}
  ${body}
</main>
<footer><div class="wrap">
  <p><a href="tel:${CONTACT.phoneLink}">${CONTACT.phone}</a><a href="mailto:${CONTACT.email}">${CONTACT.email}</a></p>
  <p><a href="${CONTACT.facebook}">Facebook</a><a href="${CONTACT.instagram}">Instagram</a><a href="/cancellations">Payment and cancellations</a><a href="/privacy">Privacy</a></p>
</div></footer>
</body></html>`.toString();
}

export const errorBox = (error) => error && html`<p class="error" role="alert">${error}</p>`;

export function field(name, label, values, { hint, type = 'text', ...attrs } = {}) {
  const extra = Object.entries(attrs).map(([k, v]) =>
    v === true ? html` ${k}` : v === false ? '' : html` ${k}="${v}"`);
  return html`<div class="field"><label for="${name}">${label}</label>
    ${hint && html`<p class="hint" id="${name}-hint">${hint}</p>`}
    <input id="${name}" name="${name}" type="${type}" ${type !== 'password' && html`value="${values[name]}"`}
      ${hint && html`aria-describedby="${name}-hint"`}${extra}></div>`;
}

export const left = (c) => Math.max(0, c.capacity - c.booked);

function places(c) {
  const n = left(c);
  return html`<div class="places">
    ${c.capacity <= 24 && html`<span class="dots" aria-hidden="true">${Array.from({ length: c.capacity },
      (_, i) => html`<i class="${i < c.booked ? 'taken' : ''}"></i>`)}</span>`}
    <span>${n === 0 ? 'Fully booked' : `${n} of ${c.capacity} places left`}</span></div>`;
}

const meta = (c) => [c.location, c.age_range, c.price].filter(Boolean).join(' · ');

export function row(c, action, flag) {
  return html`<li class="class ${c.cancelled ? 'off' : ''}">
    <p class="time"><strong>${formatTime(c.starts_at)}</strong><span>to ${endTime(c)}</span></p>
    <div class="about"><h3><a href="/classes/${c.id}">${c.title}</a></h3><p>${meta(c)}</p>
      ${c.cancelled ? html`<p class="tag bad">Class cancelled</p>` : places(c)}</div>
    <div class="act">${flag}${action}</div></li>`;
}

export function byDay(classes, toRow) {
  const days = Map.groupBy(classes, (c) => c.starts_at.slice(0, 10));
  return [...days.values()].map((list) => html`<section class="day">
    <h2>${formatDay(list[0].starts_at)}</h2><ul>${list.map(toRow)}</ul></section>`);
}

export function bookAction(ctx, c, isBooked) {
  if (isBooked) return html`<span class="tag good">You’re booked</span>`;
  if (left(c) === 0) return html`<span class="tag">Full</span>`;
  if (!ctx.member) return html`<a class="btn" href="/login?next=/classes/${c.id}">Log in to book</a>`;
  return html`<form method="post" action="/classes/${c.id}/book"><button class="btn">Book a place<span class="sr"> on ${c.title}, ${formatDay(c.starts_at)}</span></button></form>`;
}

const confirm = (action, ask, yes) => html`<details class="confirm"><summary>${ask}</summary>
  <form method="post" action="${action}"><button class="btn danger">${yes}</button></form></details>`;

export const classPage = (ctx, c, isBooked, open, error) => html`
  <p class="back"><a href="/classes">All classes</a></p>
  ${errorBox(error)}
  <article class="panel"><h1>${c.title}</h1>
    <p class="when">${formatDay(c.starts_at)}, ${formatTime(c.starts_at)} to ${endTime(c)}</p>
    <dl><dt>Where</dt><dd>${c.location}</dd>
      ${c.age_range && html`<dt>Ages</dt><dd>${c.age_range}</dd>`}
      ${c.price && html`<dt>Price</dt><dd>${c.price}<br>Pay in class by card or cash</dd>`}</dl>
    ${c.description && html`<p class="desc">${c.description}</p>`}
    ${c.cancelled ? html`<p class="tag bad">Class cancelled</p>`
      : !open ? html`<p class="tag">Booking has closed</p>`
      : html`${places(c)}<div class="actions">${bookAction(ctx, c, isBooked)}
        ${isBooked && confirm(`/classes/${c.id}/unbook`, 'Can’t make it?', 'Cancel my booking')}</div>`}
    <p class="aside"><a href="/cancellations">Payment and cancellations</a></p>
    ${ctx.member?.is_admin ? html`<p><a href="/admin/classes/${c.id}">Manage this class</a></p>` : ''}
  </article>`;

export const myBookings = (ctx, classes) => html`<h1>My bookings</h1>
  ${classes.length
    ? byDay(classes, (c) => row(c, c.cancelled ? '' :
        confirm(`/classes/${c.id}/unbook`, 'Can’t make it?', 'Cancel my booking')))
    : html`<p class="empty">You have no classes booked. <a href="/classes">See what’s coming up</a>.</p>`}`;

const PW = { type: 'password', required: true, minlength: 10, maxlength: 200, autocomplete: 'new-password', hint: 'At least 10 characters.' };
const details = (v) => html`
  ${field('name', 'Your name', v, { required: true, maxlength: 100, autocomplete: 'name' })}
  ${field('phone', 'Phone', v, { type: 'tel', required: true, maxlength: 30, autocomplete: 'tel', hint: 'So we can reach you if a class changes.' })}
  ${field('baby_name', 'Baby’s first name (optional)', v, { maxlength: 100, autocomplete: 'off' })}`;

export const register = (v, next, error) => html`<div class="narrow"><h1>Join</h1>
  <p>Membership is free and lets you book classes.</p>${errorBox(error)}
  <form method="post" action="/register" class="panel"><input type="hidden" name="next" value="${next}">
    ${details(v)}
    ${field('email', 'Email', v, { type: 'email', required: true, maxlength: 200, autocomplete: 'email' })}
    ${field('password', 'Choose a password', v, PW)}
    <p class="hint">We use these details to run your bookings. See our <a href="/privacy">privacy notice</a>.</p>
    <button class="btn">Join</button></form>
  <p>Already a member? <a href="/login${next && `?next=${next}`}">Log in</a></p></div>`;

export const login = (v, next, error) => html`<div class="narrow"><h1>Log in</h1>${errorBox(error)}
  <form method="post" action="/login" class="panel"><input type="hidden" name="next" value="${next}">
    ${field('email', 'Email', v, { type: 'email', required: true, autocomplete: 'email' })}
    ${field('password', 'Password', v, { type: 'password', required: true, autocomplete: 'current-password' })}
    <button class="btn">Log in</button></form>
  <p>Not a member yet? <a href="/register${next && `?next=${next}`}">Join</a></p>
  <p><a href="/forgot">Forgotten your password?</a></p></div>`;

export const account = (member, v, error) => html`<div class="narrow"><h1>My details</h1>${errorBox(error)}
  <form method="post" action="/account" class="panel"><p>Logged in as ${member.email}</p>${details(v)}
  <button class="btn">Save details</button></form>
  ${!member.is_admin && html`<p><a href="/account/delete">Delete my account</a></p>`}</div>`;

export const reset = (token, error) => html`<div class="narrow"><h1>Choose a new password</h1>${errorBox(error)}
  <form method="post" action="/reset/${token}" class="panel">${field('password', 'New password', {}, PW)}
  <button class="btn">Change password</button></form></div>`;

export const message = (title, text) => html`<div class="narrow"><h1>${title}</h1><p>${text}</p><p><a href="/classes">See all classes</a></p></div>`;

const adminRow = (c) => row(c, html`<a class="btn quiet" href="/admin/classes/${c.id}">${c.booked} booked<span class="sr">: manage ${c.title}</span></a>`);

export const admin = (upcoming, past) => html`<div class="head"><h1>Organise</h1>
  <p><a class="btn" href="/admin/classes/new">Schedule a class</a> <a class="btn quiet" href="/admin/timetable">Boogietime timetable</a> <a class="btn quiet" href="/admin/members">Members</a></p></div>
  ${upcoming.length ? byDay(upcoming, adminRow) : html`<p class="empty">Nothing scheduled yet. Add your first class and members can start booking.</p>`}
  ${past.length > 0 && html`<details class="past"><summary>Past classes</summary>${byDay(past, adminRow)}</details>`}`;

export const classForm = (v, error, id) => html`<div class="narrow">
  <p class="back"><a href="${id ? `/admin/classes/${id}` : '/admin'}">Back</a></p>
  <h1>${id ? 'Edit class' : 'Schedule a class'}</h1>${errorBox(error)}
  <form method="post" action="${id ? `/admin/classes/${id}/edit` : '/admin/classes'}" class="panel">
    ${field('title', 'Class name', v, { required: true, maxlength: 100 })}
    <div class="pair">${field('date', 'Date', v, { type: 'date', required: true })}
    ${field('time', 'Start time', v, { type: 'time', required: true })}</div>
    <div class="pair">${field('duration_minutes', 'Length in minutes', v, { type: 'number', required: true, min: 5, max: 480 })}
    ${field('capacity', 'Number of places', v, { type: 'number', required: true, min: 1, max: 200 })}</div>
    ${!id && field('weeks', 'Repeat weekly for', v, { type: 'number', required: true, min: 1, max: 26, hint: 'Number of weeks. Leave at 1 for a single class.' })}
    ${field('location', 'Location', v, { required: true, maxlength: 200 })}
    <div class="pair">${field('age_range', 'Ages (optional)', v, { maxlength: 60, placeholder: '0–6 months' })}
    ${field('price', 'Price (optional)', v, { maxlength: 60, placeholder: '£8' })}</div>
    <div class="field"><label for="description">Description (optional)</label>
      <textarea id="description" name="description" rows="4" maxlength="2000">${v.description}</textarea></div>
    <button class="btn">${id ? 'Save changes' : 'Schedule class'}</button></form></div>`;

const EMAIL_STATUS = {
  sent: 'Emailed', pending: 'Sending', failed: html`<strong class="tag bad">Not delivered, please call</strong>`,
};

export const manageClass = (c, people, open) => html`
  <p class="back"><a href="/admin">All classes</a></p>
  <h1>${c.title}</h1><p class="when">${formatDay(c.starts_at)}, ${formatTime(c.starts_at)} to ${endTime(c)}</p>
  <p>${meta(c)}</p>${c.cancelled ? html`<p class="tag bad">Class cancelled</p>` : places(c)}
  ${open && html`<div class="actions"><a class="btn quiet" href="/admin/classes/${c.id}/edit">Edit class</a>
    ${confirm(`/admin/classes/${c.id}/cancel`, 'Cancel this class', 'Yes, cancel the class')}</div>`}
  <h2>Who’s booked</h2>
  ${people.length ? html`<div class="scroll"><table class="people"><thead><tr><th>Name</th><th>Baby</th><th>Phone</th><th>Email</th><th>${c.cancelled ? 'Told' : ''}</th></tr></thead>
    <tbody>${people.map((p) => html`<tr><td>${p.name}</td><td>${p.baby_name}</td><td><a href="tel:${p.phone.replace(/[^+\d]/g, '')}">${p.phone}</a></td><td><a href="mailto:${p.email}">${p.email}</a></td>
      <td>${c.cancelled ? EMAIL_STATUS[p.cancel_email] ?? 'Not emailed' : ''}${open && confirm(`/admin/classes/${c.id}/remove/${p.id}`, 'Remove', `Remove ${p.name}`)}</td></tr>`)}</tbody></table></div>`
    : html`<p class="empty">No bookings yet.</p>`}`;

export const members = (list, link) => html`<p class="back"><a href="/admin">Organise</a></p><h1>Members</h1>
  ${link && html`<div class="notice" role="status"><p>Send this link to ${link.name}. It works once, for 24 hours.</p><p><code>${link.url}</code></p></div>`}
  <div class="scroll"><table class="people"><thead><tr><th>Name</th><th>Baby</th><th>Phone</th><th>Email</th><th></th></tr></thead>
  <tbody>${list.map((m) => html`<tr><td>${m.name}${m.is_admin ? ' (organiser)' : ''}</td><td>${m.baby_name}</td><td><a href="tel:${m.phone.replace(/[^+\d]/g, '')}">${m.phone}</a></td><td><a href="mailto:${m.email}">${m.email}</a></td>
    <td><form method="post" action="/admin/members/${m.id}/reset"><button class="linkish">Create password reset link</button></form></td></tr>`)}</tbody></table></div>`;
