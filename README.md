# AkShelf 🎬📺✨

> **Your Personal Entertainment Notebook**  
> A private, distraction-free tracker for Movies, TV Shows, and Anime built to answer one question with zero friction: _"Did I watch this?"_

[![CI](https://github.com/abdu2030/AkShelf/actions/workflows/ci.yml/badge.svg)](https://github.com/abdu2030/AkShelf/actions/workflows/ci.yml)
[![Version](https://img.shields.io/badge/Version-v1.4.0-emerald.svg)](https://github.com/abdu2030/AkShelf/releases)
[![Next.js](https://img.shields.io/badge/Next.js-16.4-black.svg?logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue.svg?logo=typescript)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4-38B2AC.svg?logo=tailwind-css)](https://tailwindcss.com/)
[![Prisma](https://img.shields.io/badge/Prisma-6.x-2D3748.svg?logo=prisma)](https://www.prisma.io/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-336791.svg?logo=postgresql)](https://www.postgresql.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-purple.svg)](LICENSE)

---

## 🌟 Overview

Most tracking services are bloated with social feeds, follower counts, community arguments, and fragmented accounts—one app for movies (Letterboxd), another for TV shows (Trakt), and another for anime (MyAnimeList).

**AkShelf** brings everything into one unified, private personal dashboard:

- **Search any title** across global film, television, and anime databases in real time.
- **Answer instantly**: When searching, existing library titles show immediate status badges (`Watched • 9.5/10` or `Watching • S2 E4`) before you even click.
- **Total privacy & ownership**: Your data lives in your own database. No public profiles, no feeds, and no social algorithms.
- **Lightning speed**: Track an episode, mark a season as watched, or rate a movie in a single click.

```
Unified Search ───► Instant Status Badge ───► Track / Episode Checklist ───► Done!
```

---

## ✨ Features

### 🔍 Unified Multi-Source Search

- Search across millions of **Movies & TV Series** via **The Movie Database (TMDB)** and **Anime** via the **AniList GraphQL API** from a single search bar.
- Automatic debouncing and token-bucket rate limiting for fluid, responsive search.
- Disambiguation logic that seamlessly distinguishes between TV shows and movies sharing identical external IDs.

### 🏷️ Instant Status Badges

- Search results immediately display your personal library status:
  - 🟢 **Watched** with your score (e.g. `9.5/10`)
  - 🟣 **Watching** with current episode position (e.g. `S2 E4`)
  - 🟡 **Plan to Watch**
  - ⚪ **On Hold** / 🔴 **Dropped**

### 📺 Granular TV & Anime Episode Tracking

- Full season switcher tabs (`S1`, `S2`, `S3`...) with watched counts per season.
- Interactive episode checklists with air dates, runtimes, and episode titles.
- **"Continue Next Up"** button: Automatically calculates and jumps directly to your next unwatched episode across seasons.
- **Batch Season Actions**: Mark an entire season as watched (or reset) with one click, backed by a 6-second undo toast.
- **Episode Progress Retention**: Watched episodes persist accurately in your database and never reset on navigation.

### 🎬 Dedicated Feature Film Tracking

- Movies feature a streamlined one-click **"Mark as Watched"** button and quick date pickers (`startedAt`, `watchedAt`).

### 📝 Notes, Tags & Rewatches

- A private **note** on every title, saved while you type.
- Your own **tags** in eight colours, with a tag filter in the library.
- A **viewing timeline** with the date and rating of every rewatch.
- **Ctrl K** finds a title by a word from its note.

### 🗓️ Release Calendar

- A **calendar** of new episodes and films, as a list or a month with posters, in your own time zone.
- **Out now** on Home: unwatched episodes of what you are watching, marked with one click.
- An offer to **resume** a series you finished when a new season comes out.
- A private link for the **calendar of your phone**, Google Calendar or Outlook.
- Keeps working when TMDB or AniList are away.

### ⭐ Personal 1–10 Rating Scale

- Expressive decimal rating system (e.g. `8.5`, `9.0`, `10`) saved securely to your personal record.

### 📊 Dashboard & Analytics

- **Live Stats**: Instant counts of titles on your shelf (`Total Tracked`, `Watching`, `Watched`, `Plan to Watch`).
- **Continue Watching Shelf**: Quick-resume cards for in-progress series with episode progress bars.
- **Recently Watched**: Chronological feed of your latest completed films and series.
- **Viewing Analytics**: Breakdown by media type, average personal rating, and total episodes watched.

### 🔐 Account Protection

- Optional **two-factor sign-in** with an authenticator app and ten recovery codes.
- A **Security page** that lists every signed-in device, with sign-out for each, and an activity log.
- Every known way to break in has a test, listed in the [Architecture guide](docs/ARCHITECTURE.md#break-in-attempts).

### 📊 Insights

- **Hours, films and episodes** you watched, for a year or all time.
- Your **longest and current streak** of days in a row.
- A **heatmap** with a square for every day, which opens what you watched then.
- **Charts** of your months, genres and ratings, each with its numbers as a table.
- **Year in Review**: a full-screen story of your year that you swipe through. Every slide can be saved as an image, which is made on your device.
- Unknown lengths are named, never guessed.

### 📜 Chronological Watch History

- Dedicated `/history` page logging every action: title additions, status changes, ratings, and episode completions with timestamps.

### 💾 100% Data Ownership & Export

- One-click export of your complete library and history to both **JSON** and **CSV** formats directly from Settings.
- Restore a JSON backup in Settings, after a look at what it contains. Nothing is deleted, and restoring twice adds nothing twice.
- Zero vendor lock-in.

### 🎨 Dark Aesthetic & Responsive Design

- Modern obsidian glassmorphism UI with smooth animations.
- Fully responsive across desktop, tablet, and mobile devices (iPhone 14, Pixel 7, iPad, desktop monitors).

---

## 🛠️ Tech Stack

| Layer              | Technology                                                                    | Details                                                    |
| :----------------- | :---------------------------------------------------------------------------- | :--------------------------------------------------------- |
| **Framework**      | [Next.js 16](https://nextjs.org/) (App Router + Turbopack)                    | Server Components, Server Actions, Route Handlers          |
| **Language**       | [TypeScript 5](https://www.typescriptlang.org/)                               | Strict type-safety across models, APIs, and UI             |
| **Styling**        | [Tailwind CSS 3.4](https://tailwindcss.com/)                                  | Custom dark glassmorphic design system                     |
| **Database**       | [PostgreSQL](https://www.postgresql.org/) / [Supabase](https://supabase.com/) | Relational database with connection pooling                |
| **ORM**            | [Prisma 7](https://www.prisma.io/)                                            | Type-safe database queries and automated migrations        |
| **Authentication** | [Auth.js (NextAuth v5)](https://authjs.dev/)                                  | Secure single-owner session authentication                 |
| **Validation**     | [Zod 3](https://zod.dev/)                                                     | Strict runtime input validation for all actions            |
| **Metadata APIs**  | [TMDB API](https://www.themoviedb.org/) + [AniList API](https://anilist.co/)  | Movie, TV, and Anime external metadata                     |
| **Icons**          | [Lucide React](https://lucide.dev/)                                           | Clean, accessible SVG icons                                |
| **Testing**        | [Vitest](https://vitest.dev/) + [Playwright](https://playwright.dev/)         | 1,300+ unit/integration tests and end-to-end browser tests |

---

## 🚀 Quick Start (Local Development)

### 1. Prerequisites

- **Node.js**: v24 LTS recommended (v22.22.1 and newer 22.x, or v26, also work)
- **npm** or **pnpm**
- A **PostgreSQL** database (local or cloud like [Supabase](https://supabase.com), [Neon](https://neon.tech), or [Railway](https://railway.com))
- A free **TMDB API Key** (from [themoviedb.org/settings/api](https://www.themoviedb.org/settings/api))

### 2. Clone the Repository

```bash
git clone https://github.com/abdu2030/AkShelf.git
cd AkShelf
```

### 3. Install Dependencies

```bash
npm install
```

### 4. Configure Environment Variables

Copy the template file to `.env.local`:

```bash
cp .env.example .env.local
```

Fill in your configuration values in `.env.local`:

```env
# Database
DATABASE_URL="postgresql://user:password@host:port/database?pgbouncer=true"
DIRECT_URL="postgresql://user:password@host:port/database"

# Authentication
AUTH_SECRET="your-generated-random-32-byte-hex-secret"
OWNER_EMAIL="owner@example.com"
OWNER_PASSWORD_HASH="$2b$10$YourBcryptPasswordHashHere"

# Metadata Providers
TMDB_API_KEY="your-tmdb-api-key-here"
```

> 💡 **Generating Credentials**:
>
> - **`AUTH_SECRET`**: Run `npx auth secret` or `openssl rand -hex 32` in your terminal.
> - **`OWNER_PASSWORD_HASH`**: Run this command to hash your chosen password:
>   ```bash
>   node -e "console.log(require('bcryptjs').hashSync('your-password-here', 10))"
>   ```

### 5. Setup the Database

Apply the versioned migrations to your database:

```bash
npm run db:deploy
```

> 🔒 **Use migrations, not `prisma db push`.** The migrations also turn on row level security. `db push` creates the same tables without it, and on Supabase that leaves them readable through the public Data API.
>
> **Already created your database with `db push`?** Run `npm run db:baseline` once, then `npm run db:deploy`. See [Closing the Supabase Data API](docs/DEPLOYMENT_GUIDE.md#closing-the-supabase-data-api).

_(Optional)_ Provision your initial owner account:

```bash
npm run db:provision
```

### 6. Start the Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser. Log in with your configured `OWNER_EMAIL` and password.

---

## 🚢 Deployment

### Deploying to Render (Recommended)

You need a [Supabase](https://supabase.com) database (any other PostgreSQL works too) and a [Render](https://render.com) account.

1. **Prepare the database.** Put its two addresses in `.env.local` and run `npm run db:deploy`.
2. In Render, click **New** > **Web Service** and choose your GitHub repository.
3. Fill in the form:

   | Field         | Value                                        |
   | :------------ | :------------------------------------------- |
   | Region        | The one closest to your database             |
   | Branch        | `main`                                       |
   | Language      | `Node`                                       |
   | Build Command | `npm install --include=dev && npm run build` |
   | Start Command | `npm start`                                  |

4. Under **Advanced**, set the health check path to `/api/health` and add the [environment variables](#-environment-variables-reference).
5. Click **Deploy web service**. Your address ends in `.onrender.com` and uses HTTPS.
6. In the service's **Settings**, set **Auto-Deploy** to **After CI Checks Pass**, so a version that fails its checks never goes live.

The [Deployment Guide](docs/DEPLOYMENT_GUIDE.md) explains each step, how to update and go back, and what to do when something fails.

### Other hosts

AkShelf is a normal Next.js app, so it also runs on [Railway](https://railway.com/) and [Vercel](https://vercel.com/). Import the repository, add the same environment variables and use `npm run build` as the build command.

---

## 🔑 Environment Variables Reference

| Variable                     | Required | Description                                                                                                              | How to obtain                                                                  |
| :--------------------------- | :------: | :----------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------- |
| `DATABASE_URL`               | **Yes**  | PostgreSQL connection URL (pooler / transaction connection)                                                              | Supabase, Railway, Neon, or local PostgreSQL                                   |
| `DIRECT_URL`                 | **Yes**  | Direct PostgreSQL connection URL (session mode for migrations)                                                           | Database provider settings                                                     |
| `AUTH_SECRET`                | **Yes**  | Secret used to encrypt Auth.js session cookies                                                                           | Run `npx auth secret`                                                          |
| `ENCRYPTION_KEY`             | Optional | Locks the two-factor secret, so that a copy of the database is not enough to read it. Needed for two-factor sign-in      | Run `openssl rand -base64 32`                                                  |
| `CRON_SECRET`                | Optional | Lets the scheduler start the daily jobs. Needed for release dates, see [Daily jobs](docs/DEPLOYMENT_GUIDE.md#daily-jobs) | Run `openssl rand -base64 32`                                                  |
| `OWNER_EMAIL`                | **Yes**  | Email address allowed to sign into your personal shelf                                                                   | Choose your personal email                                                     |
| `OWNER_PASSWORD_HASH`        | **Yes**  | Bcrypt hash of your login password                                                                                       | `node -e "console.log(require('bcryptjs').hashSync('pwd', 10))"`               |
| `TMDB_API_KEY`               | **Yes**  | The Movie Database API Key or Read Access Token                                                                          | Free at [themoviedb.org/settings/api](https://www.themoviedb.org/settings/api) |
| `TMDB_API_READ_ACCESS_TOKEN` | Optional | TMDB v4 Bearer access token                                                                                              | Alternative to `TMDB_API_KEY`                                                  |

> 🔐 **Encryption**: The app encrypts its connection to every database that is not on the same computer. If your database cannot encrypt, for example inside a private container network, add `sslmode=disable` to `DATABASE_URL`. To also check the server's certificate, see the [Deployment Guide](docs/DEPLOYMENT_GUIDE.md#encryption).

> 🔒 **Security Notice**: Never commit `.env` or `.env.local` to public repositories. Always keep your credentials in your deployment provider's secret manager.

---

## 💻 Available npm Scripts

```bash
# Development & Build
npm run dev           # Start Next.js development server
npm run build         # Build production bundle with TypeScript checking
npm start             # Start production server locally

# Code Quality & Testing
npm run typecheck     # Typecheck entire codebase with TypeScript (tsc --noEmit)
npm run lint          # Run ESLint across all components and actions
npm run format        # Format codebase with Prettier
npm test              # Run 1,300+ unit and integration tests via Vitest
npm run test:e2e      # Run browser end-to-end test suite via Playwright
npm run test:smoke    # Run responsive viewport smoke tests

# Database & Utilities
npm run db:migrate    # Create and apply migrations during development
npm run db:deploy     # Apply pending migrations (production, first setup)
npm run db:baseline   # One-time step for databases created with `prisma db push`
npm run deploy:check  # Check configuration, connectivity and row level security
npm run db:provision  # Verify and provision clean owner account
npm run db:export     # Dump personal library data to JSON and CSV offline backups
```

---

## 📁 Project Structure

```
AkShelf/
├── src/
│   ├── actions/          # Next.js Server Actions (tracking, ratings, seasons, dates)
│   ├── app/              # Next.js App Router pages and API routes
│   │   ├── (auth)/login  # Private authentication login page
│   │   ├── api/          # Internal REST APIs (search, export, health)
│   │   ├── history/      # Chronological audit trail page
│   │   ├── library/      # Filterable personal media shelf
│   │   ├── search/       # Global search interface with instant badges
│   │   ├── settings/     # Owner preferences, backup, and data export
│   │   ├── title/[id]/   # Deep title view (synopsis, cast, season/episode list)
│   │   └── watchlist/    # Dedicated Plan to Watch queue
│   ├── components/       # Modular UI components
│   │   ├── dashboard/    # Shelves, stats tiles, continue watching cards
│   │   ├── layout/       # App shell, navigation bar, footer
│   │   ├── library/      # Filter bars, sorting dropdowns, view controls
│   │   ├── search/       # Search inputs, result rows, filter chips
│   │   ├── title/        # Title hero, season selector, episode rows, ratings
│   │   └── ui/           # Core design system primitives (buttons, badges, dialogs)
│   └── lib/              # Core business logic and service modules
│       ├── auth/         # NextAuth configuration and password verification
│       ├── dashboard/    # Metrics and shelf aggregation services
│       ├── db/           # Prisma client instance and retry wrappers
│       ├── history/      # Audit log formatter and query services
│       ├── library/      # Library query filters and sorting engine
│       ├── metadata/     # TMDB & AniList clients, translators, and rate limiters
│       ├── progress/     # Episode progress calculations and series math
│       └── validation/   # Zod schemas for all mutations and forms
├── prisma/
│   ├── schema.prisma     # Relational database schema
│   └── migrations/       # Migration history
├── docs/                 # Architectural specifications and operator manuals
└── public/               # Static assets, logos, and icons
```

---

## 📖 In-Depth Documentation

For advanced operational guides and deep architectural documentation, check the [`docs/`](docs/) directory:

- 📋 **[Requirements Specification (SRS)](docs/SRS.md)**: What the app does today, what version 2.0 adds, and the security requirements.
- 🗓️ **[Roadmap to 2.0](docs/ROADMAP.md)**: The eight-week plan, day by day.
- 📐 **[System Architecture Guide](docs/ARCHITECTURE.md)**: Network topology, serverless connection pooling, data model, and mutation lifecycles.
- 📘 **[User Manual & Operator Guide](docs/USER_MANUAL.md)**: Complete guide to searching, tracking, decimal ratings, episode checklists, and library filters.
- 🚀 **[Production Deployment Guide](docs/DEPLOYMENT_GUIDE.md)**: Step-by-step Supabase connection pooling and hosting setup.
- 🔒 **[Domain & SSL/TLS Guide](docs/DOMAIN_SSL_GUIDE.md)**: DNS setup, custom domains, Let's Encrypt certificates, and security headers.
- 💾 **[Backup & Disaster Recovery](docs/BACKUP_AND_RECOVERY.md)**: Offline JSON/CSV snapshots, transactional restores, and data safety.
- 📱 **[Cross-Device Smoke Testing](docs/SMOKE_TESTING_REPORT.md)**: Viewport testing report across mobile, tablet, and desktop devices.
- 🔍 **[Final Audit Report](docs/FINAL_AUDIT_REPORT.md)**: Full verification matrix and test passes.

---

## ⚖️ Third-Party Attributions

- This product uses the [TMDB API](https://www.themoviedb.org/) for movie and television metadata, but is not endorsed or certified by TMDB.
- Anime metadata and episode details are provided by the [AniList API](https://anilist.co/).

---

## 📄 License

This project is open-source software licensed under the [MIT License](LICENSE).
