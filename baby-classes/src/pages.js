import { CONTACT } from './content.js';
import { DAYS } from './dates.js';
import { bookAction, byDay, errorBox, field, html, left, row } from './views.js';

const phone = html`<a href="tel:${CONTACT.phoneLink}">${CONTACT.phone}</a>`;
const email = html`<a href="mailto:${CONTACT.email}">${CONTACT.email}</a>`;

const session = (s) => html`<li class="class">
  <p class="time"><strong>${s.starts}</strong><span>to ${s.ends}</span></p>
  <div class="about"><h4>${s.title}</h4><p>${s.age_range}</p><p>${s.location}</p>
    ${s.note && html`<p class="tag bad">${s.note}</p>`}
    <details class="more"><summary>About this session</summary>
      ${s.doors && html`<p>Arrive from ${s.doors}.</p>`}<p>${s.price}</p><p class="desc">${s.description}</p></details></div>
  <p class="act tag good">Just drop in</p></li>`;

const timetable = (sessions) => html`<section id="boogietime"><h2 class="big">Boogietime</h2>
  <p>Our weekly music and movement sessions are drop-in, so there’s no need to book. Pay in class by card or cash, or we can text you a payment link. We never charge extra for twins or triplets.</p>
  ${sessions.length
    ? [...Map.groupBy(sessions, (s) => s.day)].map(([day, list]) => html`<div class="day"><h3>${DAYS[day]}</h3><ul>${list.map(session)}</ul></div>`)
    : html`<p class="empty">There are no Boogietime sessions at the moment. Check our <a href="${CONTACT.facebook}">Facebook page</a> for news.</p>`}</section>`;

const bookable = (ctx, classes, bookedIds) =>
  byDay(classes, (c) => row(c, bookAction(ctx, c, bookedIds.has(c.id))));

export const home = (ctx, classes, bookedIds, sessions) => html`
  <div class="intro"><h1>Welcome to My Babytime</h1>
    <p>We’re a multi-award-winning and family-trusted company based in Cheshire, with classes that help you get the most out of your treasured time in the early years, from birth onwards.</p>
    <p><a class="btn" href="/classes">Book a class</a> <a class="btn quiet" href="#boogietime">See Boogietime times</a></p></div>
  ${classes.length > 0 && html`<h2 class="big">Next classes to book</h2>${bookable(ctx, classes, bookedIds)}
    <p><a href="/classes">See every class you can book</a></p>`}
  ${timetable(sessions)}
  <p class="empty">We provide refreshments at some sessions, so please tell us about any allergies.</p>`;

export const classes = (ctx, list, bookedIds, sessions) => html`
  <div class="intro"><h1>Classes</h1>
    <p>Baby Massage, Baby Yoga, Fun and Sign and our special events have limited places, so please book in advance. <a href="#boogietime">Boogietime</a> is drop-in.</p>
    ${!ctx.member && html`<p><a class="btn" href="/register">Join to book</a> <span class="aside">Already a member? <a href="/login">Log in</a></span></p>`}</div>
  <h2 class="big">Classes to book</h2>
  ${list.length ? bookable(ctx, list, bookedIds)
    : html`<p class="empty">No dates are open for booking just now. New dates appear here as soon as they’re added, or call ${phone} to ask what’s coming up.</p>`}
  ${timetable(sessions)}`;

export const parties = () => html`<div class="intro"><h1>Parties</h1>
    <p>Whether you are arranging a special celebration for your child or planning a large corporate event, our team of entertainers are there to make it memorable.</p></div>
  <article class="panel prose"><h2>Boogietime parties</h2>
    <p>Specially designed for the under 5s. We can entertain in your living room for a small group of friends, or in a hall or garden for a larger number of children.</p>
    <p>Prepare for an action packed hour with lots of singing, dancing and parachute fun. With our light show and optional snow machine at the end, your children are sure to have a party they will never forget.</p>
    <p>We can match our songs to your party theme. Dinosaurs, Unicorns, Under the Sea, Jungle, Cowboy and Rainbow are some of the parties we have recently hosted.</p>
    <dl><dt>Up to 15 children</dt><dd>£180</dd><dt>Up to 30 children</dt><dd>£200</dd><dt>Up to 40 children</dt><dd>£220</dd></dl></article>
  <article class="panel prose"><h2>Diddi Disco parties</h2>
    <p>Specially designed for children aged 3 to 7. With our state of the art sound system and fantastic light show, we play a selection of our tunes mixed with your chart favourites. We don’t just play the music: we interact with the children and include party games, silly dances, parachute play, percussion and dress up. We even have a bubble and smoke machine (if the venue allows) and a snow machine. Character mascots are included in the price.</p>
    <p>The party lasts 2 hours with 2 entertainers: usually an hour of entertainment, a 30 minute break for food, then a final 30 minutes.</p>
    <dl><dt>2 hour party</dt><dd>£300</dd></dl></article>
  <article class="panel prose"><h2>Book a party</h2>
    <p>Every party is personalised. To check availability or book, call or message ${phone}, or email ${email}.</p>
    <p>Prices are for parties within 10 miles of CW4 8FU. Beyond that we charge 50p per mile (return) for travel. All our staff are insured and DBS checked.</p></article>`;

export const about = () => html`<div class="intro"><h1>About My Babytime</h1>
    <p>Established in 2006, My Babytime is neither a franchise nor a small organisation.</p></div>
  <article class="panel prose">
    <p>All our classes, from Baby Massage and Yoga to our fun, educational Boogietime Music and Movement and Fun and Sign classes, are individually prepared for each attending group and reflect the personality of our class leaders and the infants who attend.</p>
    <p>Our classes are carefully structured, and family and infant-led. They continue throughout the school holidays, and we run occasional classes on weekends so that other family members can join in the fun.</p>
    <h2>Our class leaders</h2>
    <p>Our class leaders love being part of My Babytime. They love spending time with other parents, and they love helping your child to feel safe, secure and adored. They are fully IAIM* qualified and certified practitioners of each activity they lead, and they are friendly, approachable, tenacious and good company.</p>
    <h2>Effectively planned classes</h2>
    <p>The content of each activity is well researched and meticulously planned to ensure sessions that are family-centred, engaging and of high quality. Our classes have been developed to follow the Government guidelines for the Early Years Foundation Stage and work towards the five “Every Child Matters” outcomes.</p>
    <p class="aside">*International Association of Infant Massage. Its mission is to promote nurturing touch and communication through training, education and research, so that parents, caregivers and children are loved, valued and respected throughout the community.</p>
  </article>`;

export const cancellations = () => html`<div class="intro"><h1>Cancellations and refunds</h1></div>
  <article class="panel prose">
    <p>We are a very accommodating company, and as parents ourselves we understand that situations beyond your control may arise in the early days. If you need to cancel or postpone, please call ${phone} or email ${email} for a friendly chat in confidence.</p>
    <h2>Courses and special events</h2>
    <p>Baby Massage, Baby Yoga, Fun and Sign and any special events require full payment at the time of booking. Refunds for courses are:</p>
    <dl><dt>Three weeks’ notice</dt><dd>100% refund, minus £2 admin and card charges</dd><dt>Two weeks’ notice</dt><dd>50% refund</dd><dt>One week’s notice</dt><dd>25% refund</dd></dl>
    <h2>Mini Memories</h2>
    <p>With at least 24 hours’ notice we can release your space to be resold. Within 24 hours we are unable to refund your place, but you may pass it on to another parent. Free class and comeback vouchers can’t be used for these sessions.</p>
    <h2>Boogietime at Ruby’s</h2>
    <p>This session is booking only. To cancel with 24 hours’ notice, please contact the class leader. Within 24 hours there are no refunds, but you may offer your place to a friend as a gift.</p>
    <p>Full terms and conditions are available on request.</p></article>`;

export const privacy = (siteName) => html`<div class="intro"><h1>Privacy</h1><p>What ${siteName} keeps about you when you use this website, and why.</p></div>
  <article class="panel prose">
    <h2>What we keep</h2>
    <p>When you join, we keep your name, email address, phone number and, if you give it, your baby’s first name. We also keep a record of the classes you book. Your password is stored in a scrambled form that we can’t read.</p>
    <h2>Why we need it</h2>
    <p>We use it to run the classes you book: to hold your place, know who is coming, and contact you about your bookings. We don’t sell it or use it for advertising.</p>
    <h2>Who can see it</h2>
    <p>Our organisers can see it. The companies that host this website and deliver our emails store it on our behalf.</p>
    <h2>How long we keep it</h2>
    <p>We keep it while you are a member. You can delete your account at any time under My details, which removes your details and bookings from the website straight away. Copies of emails we send about your bookings are cleared from the website after about 30 days.</p>
    <h2>Cookies</h2>
    <p>We use one cookie, which keeps you logged in. There are no advertising or tracking cookies.</p>
    <h2>Your rights</h2>
    <p>You can ask for a copy of what we hold, or ask us to correct or delete it, by emailing ${email}. If you’re unhappy with how we’ve handled it, you can complain to the Information Commissioner’s Office at <a href="https://ico.org.uk">ico.org.uk</a>.</p></article>`;

export const forgot = (canEmail, error) => html`<div class="narrow"><h1>Forgotten your password?</h1>${errorBox(error)}
  ${canEmail ? html`<form method="post" action="/forgot" class="panel">
      ${field('email', 'Email', {}, { type: 'email', required: true, autocomplete: 'email', hint: 'We’ll send you a link to choose a new one.' })}
      <button class="btn">Send the link</button></form>`
    : html`<p class="empty">Call ${phone} or email ${email} and we’ll send you a link to choose a new one.</p>`}</div>`;

export const forgotSent = () => html`<div class="narrow"><h1>Check your email</h1>
  <p class="empty">If that address belongs to a member, a link is on its way. It works for 24 hours. If it doesn’t arrive, check your junk folder or call ${phone}.</p></div>`;

export const deleteAccount = (error) => html`<div class="narrow"><p class="back"><a href="/account">My details</a></p>
  <h1>Delete my account</h1>${errorBox(error)}
  <form method="post" action="/account/delete" class="panel">
    <p>This removes your details and all your bookings, and releases your places. It can’t be undone. It doesn’t arrange a refund, so please contact us first if you’ve paid for a class.</p>
    ${field('password', 'Your password', {}, { type: 'password', required: true, autocomplete: 'current-password' })}
    <button class="btn danger">Delete my account</button></form></div>`;

export const adminTimetable = (sessions) => html`<p class="back"><a href="/admin">Organise</a></p>
  <div class="head"><h1>Boogietime timetable</h1><p><a class="btn" href="/admin/timetable/new">Add a session</a></p></div>
  <p>These repeat every week and don’t take bookings.</p>
  ${[...Map.groupBy(sessions, (s) => s.day)].map(([day, list]) => html`<section class="day"><h2>${DAYS[day]}</h2><ul>${list.map((s) => html`<li class="class">
    <p class="time"><strong>${s.starts}</strong><span>to ${s.ends}</span></p>
    <div class="about"><h3>${s.title}</h3><p>${s.location}</p>${s.note && html`<p class="tag bad">${s.note}</p>`}
      ${s.hidden ? html`<p class="tag">Hidden from the website</p>` : ''}</div>
    <div class="act"><a class="btn quiet" href="/admin/timetable/${s.id}">Edit<span class="sr"> ${s.title}</span></a></div></li>`)}</ul></section>`)}`;

export const timetableForm = (v, error, id) => html`<div class="narrow"><p class="back"><a href="/admin/timetable">Timetable</a></p>
  <h1>${id ? 'Edit session' : 'Add a session'}</h1>${errorBox(error)}
  <form method="post" action="${id ? `/admin/timetable/${id}` : '/admin/timetable'}" class="panel">
    ${field('title', 'Session name', v, { required: true, maxlength: 100 })}
    <div class="pair"><div class="field"><label for="day">Day</label><select id="day" name="day">${DAYS.map((name, i) =>
      i > 0 && html`<option value="${i}" ${Number(v.day) === i && html`selected`}>${name}</option>`)}</select></div>
    ${field('doors', 'Arrive from (optional)', v, { type: 'time' })}</div>
    <div class="pair">${field('starts', 'Starts', v, { type: 'time', required: true })}${field('ends', 'Ends', v, { type: 'time', required: true })}</div>
    ${field('location', 'Location', v, { required: true, maxlength: 200 })}
    ${field('age_range', 'Ages (optional)', v, { maxlength: 60 })}
    ${field('price', 'Price', v, { required: true, maxlength: 200 })}
    <div class="field"><label for="description">Description (optional)</label><textarea id="description" name="description" rows="6" maxlength="2000">${v.description}</textarea></div>
    ${field('note', 'Notice (optional)', v, { maxlength: 100, hint: 'Shown in red, for example “No session on 5 April”.' })}
    <div class="field check"><input type="checkbox" id="hidden" name="hidden" value="1" ${v.hidden ? html`checked` : ''}><label for="hidden">Hide from the website</label></div>
    <button class="btn">${id ? 'Save changes' : 'Add session'}</button></form>
  ${id && html`<details class="confirm"><summary>Delete this session</summary><form method="post" action="/admin/timetable/${id}/delete"><button class="btn danger">Yes, delete it</button></form></details>`}</div>`;
