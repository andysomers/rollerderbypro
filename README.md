# Roller Derby Pro

A web app for running a roller derby league: training courses and skill sign-offs,
rules tests and flash cards, and game statistics (leagues, teams, line-ups, jam-by-jam
scoring and live stats). Several leagues can share one installation.

## What's inside

| Part | Technology | Folder |
|---|---|---|
| Web app | Angular 22, served by nginx | `frontend/` |
| API | Django 6 + Django REST Framework | `backend/` |
| Sign-in | Keycloak 26 (OpenID Connect, authorization code + PKCE) | `docker/keycloak/` |
| Database | MySQL 8.4 (one database for the app, one for Keycloak) | `docker/mysql/` |

```
browser ──► web (nginx)
              ├── /        Angular app
              ├── /api/  ──► api (Django + gunicorn) ──► mysql: rollerderbypro
              └── /auth/ ──► keycloak                ──► mysql: keycloak
```

Everything runs behind one address, so the browser never deals with cross-origin calls.

## Try it on your own machine

You need Docker with Docker Compose. Nothing else.

```bash
git clone https://github.com/<you>/<your-fork>.git rollerderbypro
cd rollerderbypro
docker compose up --build
```

The first start takes a few minutes: it builds the images, creates the databases,
runs the migrations and imports the Keycloak realm. When the `web` container is up, open:

| What | URL | Login |
|---|---|---|
| Roller Derby Pro | http://localhost:8080 | `admin@rollerderby.pro` / `password` |
| Keycloak admin console | http://localhost:8080/auth/admin | `admin` / `admin` |

The app starts empty, with one league (tenant) called **Home League**.

This demo is for your own computer only: it listens on `127.0.0.1`, uses fixed
passwords and imports a demo administrator (`docker/keycloak/demo/`). Port 8080 taken?
Run `WEB_PORT=8090 docker compose up --build`; every URL follows the port.

To stop: `docker compose down`. To start over from nothing (this **deletes all data**):
`docker compose down -v`.

## Running it for real

Use `docker-compose.prod.yml`. It needs your own secrets, runs Keycloak in production
mode and imports **no** accounts.

1. Point a domain at your server and put a reverse proxy with HTTPS in front of it
   (Caddy, Traefik, nginx, a Cloudflare tunnel...). The proxy forwards everything to the
   `web` container on `127.0.0.1:8080` and sends `X-Forwarded-Proto: https`.
2. `cp .env.example .env` and fill in every value: `PUBLIC_URL` (for example
   `https://derby.example.org`), `ALLOWED_HOSTS`, the passwords and the secret key.
   Set them **before the first start**: the database passwords are stored in the volume,
   and the Keycloak admin account is only created once.
3. `docker compose -f docker-compose.prod.yml up -d --build`
4. Create the first administrator: open `PUBLIC_URL/auth/admin`, sign in with
   `KEYCLOAK_ADMIN` / `KEYCLOAK_ADMIN_PASSWORD`, switch to the **rollerderbypro** realm,
   add a user (*Users → Add user*, set a password under *Credentials*) and give them the
   realm role **administrator** (*Role mapping → Assign role*).
5. That person signs in at `PUBLIC_URL`, renames *Home League* and uploads its logo
   (*Admin → Tenants*), and adds the rest of the league (see below).

Also:

- Only the `web` port should be reachable, and only from your proxy. Never publish the
  MySQL or Keycloak ports.
- Consider limiting `/auth/admin` (the Keycloak admin console) to trusted networks in
  your proxy.
- Back up the `mysql-data` volume: it holds both the app and the Keycloak databases.
- The realm file `docker/keycloak/import/rollerderbypro-realm.json` is imported only when
  the realm does not exist yet; later changes go through the Keycloak admin console. Its
  URLs come from `PUBLIC_URL`, so moving to another address means updating the client
  `rollerderbypro-ui` there (*Root URL*, *Valid redirect URIs*).

## Users and roles

**Keycloak handles identity**: usernames, passwords, email addresses, password resets and
sessions. **The app handles permissions**: roles and league memberships.

Adding someone:

1. **Keycloak:** create the user in the *rollerderbypro* realm and set a password (or
   enable self-registration or social login in Keycloak, if you want that).
2. **They sign in** to the app once. That creates their app account, linked to their
   Keycloak user id. New accounts join the first league and have no roles yet, so they only
   see their profile.
3. **App:** an administrator opens *Admin → Users*, picks the person and gives them roles
   and leagues.

Accounts are linked by Keycloak's user id only, never by username or email.

| Role | Can do | Where it is set |
|---|---|---|
| Administrator | Everything, including users and leagues | Keycloak: realm role `administrator` |
| Trainer | Manage courses, skills, tests, games and stats in their league | App |
| Skater | Join courses, take tests, view games and stats | App |
| Contact safe | (skaters) Sees and joins only contact-safe courses | App |
| Bench crew | View and edit games and live stats | App |

Administrator rights are read from the Keycloak token on every request. Removing the role
in Keycloak takes effect when the person's access token is renewed (within 5 minutes).

### Disabling and deleting users

On a person's page in *Admin → Users*:

- **Disable** blocks sign-in but keeps everything (roles, leagues, course progress, test
  results). **Enable** undoes it. The Keycloak account is disabled or enabled with it.
- **Delete** is permanent: the app account *and the Keycloak account* go, with the person's
  course progress, test results and league memberships. The dialog asks for confirmation
  and the API requires the username as `confirm`. Games and stats are not touched.
- You cannot disable or delete yourself or the last active administrator.
- Role, league and disable/enable/delete changes are written to an audit log, shown on the
  person's page (`GET /api/user/users/events/`).
- **Sync with Keycloak** (Users list, or `manage.py sync_keycloak_users`) disables the app
  accounts whose Keycloak account was deleted or disabled in the Keycloak console. It never
  deletes from the screen; the command's `--delete` flag does.

This needs the confidential client `rollerderbypro-admin` in the realm, with its service
account holding the `manage-users` and `view-users` roles of `realm-management`, and its
secret in `KEYCLOAK_ADMIN_CLIENT_SECRET`. A new install gets the client from the realm
file. **For an existing realm** (the file is only imported once), create the client by hand
(*Clients → Create*, client authentication on, service accounts roles on, no other flows),
assign the two roles under *Service accounts roles*, add the client scope `kc-admin-api` under *Client scopes* (Keycloak 26.8 needs it for admin API tokens; without it the API gets a 401), and copy its secret from *Credentials*. A client that exists already without the scope only needs that scope added.
Without the secret the app still disables and deletes its own accounts but leaves Keycloak
alone, and says so.

### Leagues (tenants)

Each tenant is a separate league with its own courses, tests, games and stats catalogue
(leagues, teams, skaters, line-ups). People can belong to several tenants and switch
between them; everything they see and change is limited to the active one. Trainers only
see the people in their active league. Test results are visible to the person who took the
test and to trainers.

## Configuration reference

The demo needs no configuration. `docker-compose.prod.yml` reads `.env`:

| Variable | Used for |
|---|---|
| `PUBLIC_URL` | Public address of the app; Keycloak's hostname, the token issuer and the redirect URIs derive from it |
| `ALLOWED_HOSTS` | Host names the API answers to |
| `MYSQL_ROOT_PASSWORD`, `DB_PASSWORD`, `KEYCLOAK_DB_PASSWORD` | Database passwords |
| `DJANGO_SECRET_KEY` | Django's secret key: a long random string |
| `KEYCLOAK_ADMIN`, `KEYCLOAK_ADMIN_PASSWORD` | The Keycloak administrator (master realm), created on the first start |
| `KEYCLOAK_ADMIN_CLIENT_SECRET` | Secret of the realm client `rollerderbypro-admin`, which the API uses to disable or delete Keycloak accounts (see *Disabling and deleting users*) |
| `BIND_ADDRESS`, `WEB_PORT` | Where the `web` container listens for your proxy (default `127.0.0.1:8080`) |

The Keycloak login pages use the theme in `docker/keycloak/themes/rollerderbypro`
(colours, font and logo of the app).

## Development

Backend tests (they use SQLite, so no database container is needed):

```bash
cd backend
docker build -t rollerderbypro-api .
docker run --rm -v "$PWD":/app -e DJANGO_SETTINGS_MODULE=config.settings.dev \
  --entrypoint python rollerderbypro-api manage.py test
```

Frontend with live reload, against the running demo stack:

```bash
docker compose up -d          # API, Keycloak and database on :8080
cd frontend
npm ci
npm start                     # http://localhost:4200, proxies /api and /auth to :8080
```

The demo already accepts sign-ins from `localhost:4200`. If you run the demo on another
`WEB_PORT`, change the targets in `frontend/proxy.conf.json` too.

Frontend unit tests: `npm test` (Vitest with jsdom, no browser needed; add `--watch=false`
for a single run). `npm run test:coverage` runs them once with a coverage report that
counts every file under `src/app`, tested or not (HTML report in `frontend/coverage/`).

After changing a model, create a migration:

```bash
docker compose exec api python manage.py makemigrations
```

### Project layout

```
backend/
  apps/authentication/   Keycloak token check (keycloak.py) and the /api/auth/session/ endpoint
  apps/users/            users, roles (scopes.py), leagues (tenants)
  apps/courses/          courses, skills, participants, skill sign-offs
  apps/learning/         tests, questions, submissions, flash cards
  apps/stats/            leagues, teams, skaters, lines, games, jams
  config/settings/       base, dev (tests) and prod settings
frontend/
  src/app/components/    one folder per page or widget
  src/app/services/      API clients; session.service.ts talks to Keycloak
docker/
  web/                   nginx image: builds the Angular app, proxies /api and /auth
  keycloak/import/       the realm (no users)
  keycloak/demo/         the demo administrator, imported by docker-compose.yml only
  keycloak/themes/       login page theme
  mysql/                 creates the Keycloak database on first start
```

### Keeping dependencies up to date

When this copy was published, every dependency was at its latest release (TypeScript stays
on 6.0 because Angular 22 requires it), and `npm audit` and `pip-audit` reported no known
vulnerabilities. That will change. In your fork, regularly:

- `cd frontend && npm outdated && npm audit`, then update `package.json`
  (Angular packages together, with `ng update`)
- check `backend/requirements.txt` against PyPI and run `pip-audit`
- bump the image tags in both compose files and the Dockerfiles
  (`mysql`, `keycloak`, `python`, `node`, `nginx`)

## License

MIT, see `LICENSE`. The bundled font and icons keep their own licenses, see
`THIRD_PARTY_NOTICES.md`.
