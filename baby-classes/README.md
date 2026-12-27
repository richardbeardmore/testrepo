# Baby Classes

A booking site for baby classes. Members join, see the schedule and book a place; organisers schedule classes with a fixed number of places.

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
| `SITE_NAME` | `Baby Classes` | Name shown on every page |
| `TIME_ZONE` | `Europe/London` | Time zone the classes run in |
| `DATABASE_PATH` | `data/baby-classes.db` | Where members and bookings are stored |
| `PORT` | `3000` | Port to listen on |
| `NODE_ENV` | none | Set to `production` when live. Logins then need HTTPS, and the app expects to sit behind one reverse proxy. |

## Putting it online

It needs a host that runs Node.js, provides HTTPS and has a **persistent disk**. GitHub Pages can't run it. Point `DATABASE_PATH` at the persistent disk (otherwise bookings can be lost on each deploy), back that file up, and run a single instance.

## How it behaves

- One booking is one place, covering an adult and baby. A member can hold one place per class.
- Members can cancel until the class starts, and the place is released immediately.
- The site sends no email. After cancelling a class, contact the people on its list. For a forgotten password, create a reset link under **Organise > Members** and send it on.
