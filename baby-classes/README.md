# My Babytime

The My Babytime website: information pages, the weekly Boogietime timetable, and booking for classes with limited places. Members join, see the schedule and book a place; organisers schedule classes with a fixed number of places.

## Run it

Needs Node.js 22.13 or later.

```sh
npm install
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='at-least-10-characters' npm start
```

Open http://localhost:3000 and log in with that email and password. **Organise** then appears in the menu. The two `ADMIN_` settings are only needed the first time.

Run the tests with `npm test`.

## Settings (environment variables)

| Name | Default | Purpose |
| --- | --- | --- |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | none | Creates the organiser account. If the email is already an ordinary member, it becomes an organiser and takes this password. |
| `SITE_NAME` | `My Babytime` | Name shown on every page |
| `TIME_ZONE` | `Europe/London` | Time zone the classes run in |
| `SMTP_URL` | none | Your email provider's SMTP login, e.g. `smtps://user:password@smtp.example.com:465`. Emails are off without it. Percent-encode special characters in the user or password (`@` becomes `%40`). |
| `MAIL_FROM` | none | Sender, e.g. `My Babytime <hello@example.com>`. Needed with `SMTP_URL`. |
| `SITE_URL` | none | The site's public address, used for links in emails. Needed with `SMTP_URL`. |
| `DATABASE_PATH` | `data/baby-classes.db` | Where members and bookings are stored |
| `PORT` | `3000` | Port to listen on |
| `NODE_ENV` | none | Set to `production` when live. Logins then need HTTPS, and the app expects to sit behind one reverse proxy. |

## Putting it online

It needs a host that runs Node.js, provides HTTPS and has a **persistent disk**. GitHub Pages can't run it. Point `DATABASE_PATH` at the persistent disk (otherwise bookings can be lost on each deploy), back that file up, and run a single instance.

## How it behaves

- One booking is one place, covering an adult and baby. A member can hold one place per class.
- Members can cancel until the class starts, and the place is released immediately.
- With email set up, members are emailed when they book, when they cancel, when an organiser removes their booking, and when a class is cancelled. Failed emails are retried for several hours. A cancelled class's page shows who has been emailed and who needs a call.
- "Emailed" means the email provider accepted the message; one that bounces later isn't detected.
- Without email set up, contact the people on a class's list yourself after cancelling it.
- Changing a class's time, length or place emails everyone booked on it.
- Members can reset their own password by email, and delete their own account.
- The Boogietime timetable is edited under **Organise > Boogietime timetable**. It is filled in once, when the database is first created, from `src/content.js`.
- The wording of the information pages is in `src/pages.js`.
- If someone can't get the reset email, create a reset link under **Organise > Members** and send it on.
