# AkShelf Production Deployment Guide 🚀

**Target Architecture**: Next.js (Render web service) + PostgreSQL (Supabase with Connection Pooling)  
**Edition**: v1.3.0 / January 2027

---

## 1. Architecture & Production Invariants

AkShelf is designed as a single-owner, high-performance entertainment notebook. In production, it runs on:

- **Hosting**: [Render](https://render.com/) web service that runs `npm start` (Next.js 16 App Router, Server Actions, Route Handlers). [Vercel and Railway](#other-hosts) work too.
- **Primary Database**: [Supabase](https://supabase.com/) managed PostgreSQL.
- **Connection Strategy**: Supabase Transaction Pooler (Port `6543`) with `pgbouncer=true` for the app + Direct Connection (Port `5432`) for Prisma CLI migrations.
- **Authentication**: Auth.js (NextAuth) v5 with server-only JWT encryption and single-owner credentials.
- **Metadata Integration**: TMDB v4 Bearer Read Access Token (Server-only) + AniList GraphQL API (Direct).

---

## 2. Prerequisites

Before starting deployment, ensure you have:

1. **A GitHub repository** containing your AkShelf code.
2. **A Supabase account** ([supabase.com](https://supabase.com)).
3. **A Render account** ([render.com](https://render.com)).
4. **A TMDB API Read Access Token** from [The Movie Database API Settings](https://www.themoviedb.org/settings/api).

---

## 3. Step-by-Step Deployment Instructions

### Step 1: Configure Supabase Database & Connection Pooling

1. Log into your Supabase Dashboard and click **New Project**.
2. Choose a project name (e.g. `akshelf-prod`), a strong database password, and select the region closest to your Render region. Render offers Oregon, Ohio, Virginia, Frankfurt and Singapore, and a service cannot be moved later.
3. Once the database is provisioned, go to **Project Settings** &rarr; **Database**:
   - Scroll down to **Connection parameters** &rarr; **Connection pooling**.
   - Note the **Transaction pooler** string (Port `6543`).
   - Note the **Direct connection** string (Port `5432`).
4. Format your connection strings:
   ```env
   # Pooled connection for Next.js application queries (Transaction mode)
   DATABASE_URL="postgresql://postgres.[PROJECT_REF]:[PASSWORD]@aws-0-[REGION].pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=5"

   # Direct connection for Prisma CLI migrations
   DIRECT_URL="postgresql://postgres.[PROJECT_REF]:[PASSWORD]@aws-0-[REGION].pooler.supabase.com:5432/postgres"
   ```

`connection_limit` is how many queries can run at once. Use `5` for one server that keeps running, such as Render, and `1` on Vercel, where every request can start another server.

The app reads `connection_limit`, `connect_timeout`, `pool_timeout` and `sslmode` from `DATABASE_URL` (`src/lib/db/connection.ts`). Prisma commands read `DIRECT_URL` (`prisma.config.ts`).

#### Encryption

The app encrypts its connection to every database that is not on the same computer. You do not need to add anything to the address.

By default it does not check who signed the server's certificate, because Supabase signs its own. To check that too:

1. In Supabase, open the database settings, find **SSL Configuration** and download the certificate.
2. Add the file to the project, for example as `prisma/supabase-ca.crt`. It is public, so it can be committed.
3. Add `&sslmode=verify-full&sslrootcert=prisma/supabase-ca.crt` to `DATABASE_URL`.
4. On Vercel only: list the file under `outputFileTracingIncludes` in `next.config.ts`, or it is left out of the deployment.

The same page can refuse unencrypted connections from everyone (**Enforce SSL on incoming connections**). The app works with that switched on.

---

### Step 2: Apply Database Migrations in Production

Run Prisma migration deploy against your production database using `DIRECT_URL`:

```bash
# Reads DIRECT_URL from .env.local and applies pending migrations
npm run db:deploy
```

This applies all versioned migrations (`prisma/migrations/*`) and ensures the relational schema (`users`, `titles`, `seasons`, `episodes`, `user_titles`, `user_episodes`, `watch_history`, `auth_sessions`, `login_attempts`, `security_events`, `two_factor`, `watches`, `tags`, `title_tags`, `releases`, `calendar_links`) is created identically to your development environment.

---

#### Closing the Supabase Data API

Supabase publishes every table in the `public` schema through a REST and GraphQL API. Without row level security, anyone who has the project's public `anon` key can read and change those tables, including `users.password_hash`. The Security Advisor reports this as **RLS Disabled in Public** and **Sensitive Columns Exposed**.

The migration `20261230120000_secure_public_schema` closes it by enabling row level security on every table, revoking the `anon` and `authenticated` grants, and adding explicit deny policies. AkShelf itself is unaffected, because Prisma connects as the owner of the tables. The migration changes permissions only; it does not touch your data.

How to apply it depends on how the database was created:

| Your database was created with             | Do this                                                                                                                                                                           |
| :----------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `migrate deploy` or `migrate dev`          | `npm run db:deploy`                                                                                                                                                               |
| `prisma db push` (no `_prisma_migrations`) | `npm run db:baseline` once, then `npm run db:deploy`                                                                                                                              |
| You only have the Supabase dashboard       | Paste [`migration.sql`](../prisma/migrations/20261230120000_secure_public_schema/migration.sql) into the **SQL Editor** and run it. It is safe to run again later via `db:deploy` |

Then confirm it:

1. `npm run deploy:check` must show **Row Level Security: PASS**.
2. In Supabase, open **Advisors → Security Advisor** and press **Rerun linter**. The errors for these tables should be gone.

If the advisor warned about `users.password_hash`, treat the old hash as exposed: change your password in **Settings → Change Password** after the migration, and rotate `AUTH_SECRET`, which also signs out every existing session.

AkShelf does not use the Data API at all, so you can also switch it off under **Project Settings → Data API**.

> [!WARNING]
> Never add `FORCE ROW LEVEL SECURITY`. That applies the policies to the table owner too, and the app would see an empty database.

---

### Step 3: Generate Production Secrets

Generate a cryptographically secure 32-byte secret for session signing:

```bash
# On Linux/macOS/Git Bash:
openssl rand -base64 32

# Or via Auth.js CLI:
npx auth secret
```

Generate the owner password bcrypt hash:

```bash
# Hash your chosen strong owner password (cost factor 10):
node -e "const b=require('bcryptjs'); console.log(b.hashSync('YourStrongPasswordHere', 10));"
```

> [!IMPORTANT]
> When pasting `OWNER_PASSWORD_HASH` into environment files or command lines, make sure `$` signs are escaped as `\$` (e.g. `\$2b\$10\$...`) to prevent shell variable expansion.

---

### Step 4: Deploy to Render

1. In the [Render Dashboard](https://dashboard.render.com), click **New** > **Web Service**. Connect your GitHub account if asked, and choose the repository.
2. Fill in the form:

   | Field         | Value                                        |
   | :------------ | :------------------------------------------- |
   | Name          | Becomes part of your address                 |
   | Region        | The one closest to your database             |
   | Branch        | `main`                                       |
   | Language      | `Node`                                       |
   | Build Command | `npm install --include=dev && npm run build` |
   | Start Command | `npm start`                                  |

3. Under **Advanced**, set the health check path to `/api/health`. Render then switches to a new version only when that version can reach your database. Until then the old one stays live. The downside: while the database is down, Render restarts the app and shows its own error page. Use `/login` instead if you prefer AkShelf's own message, but then a wrong `DATABASE_URL` can go live.
4. Add the environment variables:

   | Variable                     | Value                                                                                                                          |
   | :--------------------------- | :----------------------------------------------------------------------------------------------------------------------------- |
   | `DATABASE_URL`               | Supabase pooled address (port 6543, with `?pgbouncer=true&connection_limit=5`)                                                 |
   | `DIRECT_URL`                 | Supabase direct address (port 5432). Only Prisma commands use it                                                               |
   | `AUTH_SECRET`                | The secret from step 3                                                                                                         |
   | `ENCRYPTION_KEY`             | Another random value: click **Generate**. Locks the two-factor secret, so that a copy of the database is not enough to read it |
   | `CRON_SECRET`                | Another random value: click **Generate**. Lets the scheduler start the [daily jobs](#daily-jobs)                               |
   | `NEXTAUTH_URL`               | Your address, for example `https://your-app.onrender.com`. Change it if you add a domain                                       |
   | `OWNER_EMAIL`                | The email you sign in with                                                                                                     |
   | `OWNER_PASSWORD_HASH`        | The password hash from step 3. A password changed in the app replaces it                                                       |
   | `TMDB_API_READ_ACCESS_TOKEN` | TMDB read access token                                                                                                         |
   | `TMDB_API_KEY`               | TMDB API key, if you do not use the token                                                                                      |

5. Click **Deploy web service** and follow the log on the **Deploys** page.

Render reads the Node.js version from `.nvmrc` and sets `PORT` itself. Leave `NODE_ENV` alone: Render sets it when the app runs.

#### Updating

- By default, every merge into `main` goes live by itself. In **Settings**, set **Auto-Deploy** to **After CI Checks Pass**, so a version that fails its checks does not.
- When a version contains a new migration, apply it before you merge: run `npm run db:deploy`, or paste its `migration.sql` into the Supabase **SQL Editor** and run it. The changelog says when there is one.
- To deploy by hand, open **Deploys** and choose **Manual Deploy** > **Deploy latest commit**.
- To go back, choose **Manual Deploy** > **Deploy a specific commit**. This switches automatic deploys off, so turn them on again afterwards.
- After changing an environment variable, choose **Save and deploy**. **Save only** waits for the next deploy.

#### Daily jobs

Release dates are refreshed by a job that GitHub starts twice a day (`.github/workflows/daily-jobs.yml`). It needs your address and the same secret that the app has:

1. In Render, open **Environment** and copy the value of `CRON_SECRET`.
2. On GitHub, open **Settings** > **Secrets and variables** > **Actions** of your repository, and add two secrets with **New repository secret**:

   | Name          | Secret                                                    |
   | :------------ | :-------------------------------------------------------- |
   | `CRON_SECRET` | The value from Render                                     |
   | `AKSHELF_URL` | Your address, for example `https://your-app.onrender.com` |

3. Open **Actions** > **Daily jobs** and choose **Run workflow** to try it. A green check means that it worked. Without the two secrets it is green too, but says "Not set up yet".

GitHub sends you an email when a run fails. `401` in its log means that the two values of `CRON_SECRET` differ, or that Render has not been deployed since you added it. If nobody commits to a public repository for 60 days, GitHub switches the schedule off and tells you by email; you can turn it on again on the same page.

#### Free plan

A free service goes to sleep after 15 minutes without visitors, and the next visit takes about a minute. It has 512 MB of memory and no permanent disk, which is fine here because everything is stored in the database.

#### When something fails

| What you see                                                | Likely cause                                                                                                                                              |
| :---------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `husky` or `prisma` not found during the build              | `NODE_ENV=production` is set for the build, which skips the tools. Remove it, or use the build command above                                              |
| The build works, but the deploy never goes live             | The health check fails. Open `/api/health` on your address, and check `DATABASE_URL` and the log                                                          |
| `The server does not support SSL connections`               | Your database is not on Supabase and cannot encrypt. Add `sslmode=disable` only if it is on a private network                                             |
| Sign-in works, but the shelf says it cannot load            | A migration is missing. Apply it, see **Updating**                                                                                                        |
| Signed out everywhere after a deploy                        | `AUTH_SECRET` changed, or you updated from 1.1 or older. Sign in again                                                                                    |
| "Too many sign in attempts", and you cannot wait 15 minutes | Run `DELETE FROM login_attempts;` in the Supabase **SQL Editor**. Restarting the app does not clear it                                                    |
| Settings asks for `ENCRYPTION_KEY`                          | Render: **Environment** > **Edit** > **Add variable**, type `ENCRYPTION_KEY`, click **Generate**, and save. Keep a copy in your password manager          |
| Codes of the authenticator app stopped working              | The clock of the phone is wrong, or `ENCRYPTION_KEY` changed. If it changed, sign in with a recovery code, remove the app in Settings and set it up again |
| Phone and recovery codes are both lost                      | Run `DELETE FROM two_factor;` in the Supabase **SQL Editor**. Signing in then needs only the password, and you can set it up again                        |
| Sign-in and every page say that the shelf cannot be reached | The database is down, or the migration `20261231150000_sign_in_security` is missing. Apply it, see **Updating**                                           |

#### Other hosts

- **Vercel**: import the repository and add the same variables, with `connection_limit=1`. `vercel.json` contains the build settings.
- **Railway**: create a project from the repository, add the same variables, then generate a domain under **Networking**.

---

### Step 5: Post-Deployment Smoke Test & Verification

1. **Verify Health Endpoint**:
   Visit `https://your-app.onrender.com/api/health` in your browser.
   You should receive an HTTP `200 OK` response:

   ```json
   {
     "status": "ok",
     "app": "AkShelf",
     "version": "1.3.0",
     "services": {
       "database": {
         "status": "connected"
       }
     }
   }
   ```

2. **Verify Single-Owner Login**:
   - Open `https://your-app.onrender.com/login`.
   - Enter your `OWNER_EMAIL` and password.
   - Verify that you are redirected to the clean dashboard (`/`).

3. **Verify Search & Tracking**:
   - Open `/search`, search for a real movie or TV show, and click to view details.
   - Set status to **Watching** or **Watched**, rate with a decimal float (e.g. `8.5`), and check your **Library** (`/library`) and **History** (`/history`).

---

### Step 6: Backup & Data Safety Routine

To maintain 100% data ownership:

- **Web UI Backups**: Navigate to **Settings** (`/settings`) &rarr; **Your Data & Backups** and download:
  - `Export JSON (Full Backup)`: Complete snapshot of all tracked titles, ratings, episode progress, and history.
  - `Export CSV (Spreadsheet)`: Tabular library file compatible with Excel or Google Sheets.
- **Automated CLI Backups**: Run `npm run db:export` anytime from your local workstation to generate timestamped backup files in `backups/`.
