# Shānti — Gītā & mantras

**Scroll with purpose.** Shānti is a mobile-first web app that swaps mindless scrolling for a few quiet minutes with the Bhagavad Gītā, the Upaniṣads, mantras, stotras, divine names and subhāṣitas: full-screen cards in Devanagari with transliteration and plain English beside it.

This repository turns the original clickable prototype into a complete full-stack app: a React front end, a Node/Express API, a real database, accounts, and a working Plus trial.

## Features

| Area | What it does |
| --- | --- |
| **Verse feed** | Vertical, snap-scrolling cards, loaded 10 at a time as you scroll. "For you" puts unread verses for your mood first, then other unread verses, mixing categories in an order that changes daily. Filter by Gītā, Upaniṣad, Mantras, Stotras, Names, Subhāṣita. Keyboard ↑/↓ on desktop. |
| **On every verse** | Listen (Sanskrit then English, via the browser's speech engine), Save (or double-tap, with an ॐ burst), Reflect, Word-by-word meaning, Share (native share sheet or copy). |
| **Japa** | A 108-bead counter card in the feed for your chosen iṣṭa devatā's mantra. Taps are batched to the server; mālās are tracked. |
| **Sandhyā** | Sunrise / sunset check-in card and a daily prātaḥ · madhyāhna · sāyam tracker. |
| **Mindful daily limit** | Optional gentle stop after 10 or 20 verses. |
| **Explore** | Accent-insensitive search (type `karmany` or `असतो`), browse by mood or collection. |
| **Journeys** | Guided multi-day paths (Gītā in 18 days, 41-day mandala…) with per-user progress. Plus journeys are locked for free users. |
| **You** | Streak, verses read, japa, weekly activity, reflections notebook, saved verses, feed settings. |
| **Accounts** | No sign-up needed: each visitor gets a private guest profile. Creating an account upgrades the guest in place, so nothing is lost. Sign in on another device to sync. |
| **Shānti Plus** | 7-day free trial that really unlocks Plus content on the account. Payment collection is the next integration (see below). |
| **Onboarding** | Name, mood, iṣṭa devatā, daily goal and sandhyā check-in, saved to the profile. |

Light and dark themes follow the system setting.

## Tech stack

- **Web:** React 18, TypeScript, Vite. Styles carried over from the prototype as plain CSS.
- **API:** Node 20+, Express 5, TypeScript, Zod validation, Helmet, rate limiting on auth.
- **Database:** Postgres (Supabase in production) via Drizzle ORM and node-postgres, with versioned SQL migrations. Development and tests use PGlite, an embedded Postgres, so no database server is needed locally.
- **Auth:** bcrypt password hashes, JWT in an httpOnly, SameSite=Lax cookie (a Bearer header also works for future native clients).
- **Tests:** Vitest + Supertest against an in-memory Postgres (PGlite).
- **Ops:** Dockerfile, docker-compose, GitHub Actions CI.

## Project layout

```
shanti/
├── apps/
│   ├── server/            Express API
│   │   ├── src/
│   │   │   ├── db/        schema.ts, client.ts (migrate + seed on boot), seed.ts
│   │   │   ├── lib/       auth, dates/streaks, errors, serializers
│   │   │   ├── routes/    auth, content (meta/verses/feed), me, journeys, billing
│   │   │   ├── app.ts     builds the Express app
│   │   │   └── index.ts   starts the server
│   │   ├── drizzle/       SQL migrations
│   │   └── test/          API tests
│   └── web/               React app
│       └── src/
│           ├── components/  Feed, Explore, Journeys, You, Onboarding, Sheets
│           ├── api.ts       typed API client
│           └── store.tsx    app state (user, summary, toasts, sheets)
└── packages/
    └── shared/            Types used by both sides + the verse/journey content
```

## Getting started

Requirements: Node 20 or newer (22 recommended) and npm.

```bash
npm install
cp .env.example .env        # optional in development
npm run dev                 # API on :4000, web on :5173 (proxies /api)
```

Open http://localhost:5173. With no `DATABASE_URL`, a local Postgres (PGlite) is created at `apps/server/data/pglite` on first start, migrations run, and the built-in verses and journeys are loaded automatically. To develop against Supabase instead, put its connection string in `.env`.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | API (auto-reload) and web dev server together |
| `npm test` | API test suite |
| `npm run typecheck` | TypeScript across all packages |
| `npm run build` | Builds the web app and the API bundle |
| `npm start` | Runs the built API, which also serves the built web app when `WEB_DIST` is set |
| `npm run db:generate` | After editing `schema.ts`, creates a new SQL migration |
| `npm run db:migrate` | Applies migrations and content (also happens on every start) |
| `npm run supabase:start` | Starts local Supabase in Docker (the backend the app is moving to) |
| `npm run supabase:reset` | Re-applies `supabase/migrations` and the content in `supabase/seed.sql` |
| `npm run supabase:test` | Runs the database access tests in `supabase/tests` and the web app's Supabase client tests (needs the stack running) |
| `npm run supabase:types` | Regenerates the database types in `apps/web/src/backend/database.types.ts` after a migration |
| `npm run content:sql` | Regenerates `supabase/seed.sql` from `packages/shared` after content changes |

### Environment

See [`.env.example`](.env.example). In production `JWT_SECRET` (32+ characters) and `DATABASE_URL` (a `postgres://` URL) are required.

The web app reads [`apps/web/.env.example`](apps/web/.env.example) (copy it to `apps/web/.env.local`). `VITE_BACKEND=supabase` sends sign-in, the feed, search and daily practice to Supabase (set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from `npx supabase status`); journeys and Plus still use the Express API while the move is in progress.

## Deploying

**Database (Supabase):**

1. Create a Supabase project. Choose the region closest to where the API runs (e.g. Mumbai for an Indian audience): every signed-in request reads the user from the database.
2. Project → **Connect** → copy the **Session pooler** connection string (it works over IPv4; the direct connection is IPv6-only) and fill in the database password.
3. Set it as `DATABASE_URL` on the API. Tables are created by migrations on the first start. Every table has row level security enabled with no policies, so Supabase's public Data API can't read them; only the API server, connecting as the owner, can.
4. Optional: set `DATABASE_CA_CERT` to Supabase's SSL certificate (Database settings → SSL configuration) so the connection verifies the server, not just encrypts.
5. Supabase's free plan has no backups. Schedule a nightly `pg_dump` (e.g. a GitHub Action) before you have real users.

**API + web (one container):** the Dockerfile builds both. Any container host works (Railway, Render, Fly.io, a VPS); no disk is needed, since the data is in Postgres. Set `JWT_SECRET` and `DATABASE_URL`, and put it behind HTTPS: cookies are marked `Secure` in production.

**Self-hosting with Docker Compose** (a local Postgres included):

```bash
echo "JWT_SECRET=$(openssl rand -hex 32)" > .env
docker compose up -d --build     # http://localhost:4000, data in the shanti-pg volume
```

**Payments (Supabase backend):** the `billing` Edge Function takes Razorpay webhooks and creates and cancels subscriptions.

1. In Razorpay (test mode first), create a yearly ₹499 plan, and a webhook to `https://<project>.supabase.co/functions/v1/billing/webhook` with a secret, for the `subscription.*` events.
2. Fill in `supabase/functions/.env` from [`supabase/functions/.env.example`](supabase/functions/.env.example), then `npx supabase secrets set --env-file supabase/functions/.env` and `npx supabase functions deploy billing`.
3. The web app has no checkout screen yet: `POST /functions/v1/billing/subscribe` returns the `subscriptionId` and `keyId` that Razorpay Checkout needs.

If you'd rather host the web app on a CDN (Vercel, Netlify, Cloudflare Pages), build `apps/web` with `VITE_API_URL=https://api.your-domain` and set `CORS_ORIGIN` on the API to the web origin.

## API reference

All endpoints are under `/api`, take and return JSON, and read the user's timezone from an `x-timezone` header (IANA name, default `Asia/Kolkata`) for streaks and daily counts.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | – | Liveness check |
| GET | `/auth/me` | – | Current user or `null` |
| POST | `/auth/guest` | – | Create a guest profile and session |
| POST | `/auth/register` | – | `{email, password, name?}`; upgrades a signed-in guest |
| POST | `/auth/login` | – | `{email, password}` |
| POST | `/auth/logout` | – | Clears the session |
| GET | `/meta` | – | Categories, filters, moods, deities, goals, Plus pricing |
| GET | `/verses?category=&mood=&q=` | – | Browse and search |
| GET | `/verses/:id` | – | One verse |
| GET | `/feed?filter=&limit=&cursor=` | optional | Personalised, ordered feed. With `limit` (1–50) it pages: send the response's `nextCursor` back as `cursor` until it is `null`. Without `limit`, the whole feed in one response. |
| PATCH | `/me/profile` | user | Name, mood, deity, goal, display settings, onboarding |
| GET | `/me/summary` | user | Streak, week, counts, japa, today's sandhyā, saved ids |
| POST | `/me/views` | user | `{verseId}` marks a verse as read |
| GET / PUT / DELETE | `/me/saved[/:verseId]` | user | Saved verses |
| GET / POST / DELETE | `/me/reflections[/:id]` | user | Private reflections |
| POST | `/me/japa` | user | `{count}` adds repetitions |
| PUT | `/me/sandhya/:slot` | user | `{done}` for `pratah`, `madhya`, `sayam` |
| DELETE | `/me` | user | Deletes the user and all their data |
| GET | `/journeys` | optional | Journeys with progress and lock state |
| POST | `/journeys/:id/advance` | user | Completes the next day (402 for locked Plus journeys) |
| GET | `/billing/status` | user | Plan, expiry, trial availability |
| POST | `/billing/trial` | account | Starts the one-time free trial |
| POST | `/billing/cancel` | user | Ends Plus |

## Data model

`users` (profile, settings, japa total, plan) · `verses` · `journeys` · `saved_verses` · `reflections` · `verse_views` (first read per verse) · `activity_days` (one row per user per local day, drives streaks) · `sandhya` · `journey_progress`. See [`apps/server/src/db/schema.ts`](apps/server/src/db/schema.ts).

## Adding content

Verses and journeys live in [`packages/shared/src/content.ts`](packages/shared/src/content.ts) and are upserted into the database on every start, so editing that file and restarting is enough. Each verse has a category, Devanagari text, transliteration, an English rendering, a source, mood tags, a short note and an optional word-by-word gloss.

The English renderings are plain translations written for this app; the Sanskrit texts are traditional. Have a Sanskrit scholar review any new content before release.

## What's next

- **Payments:** the Razorpay side is built on the Supabase backend (subscriptions, webhooks, entitlement). What's left is the checkout screen in the web app (Razorpay Checkout with the id from `billing/subscribe`), and a test of the whole flow in Razorpay test mode.
- **Content:** all 700 Gītā verses with word-by-word glosses and commentary for Plus; days for the Sahasranāma and Upaniṣad-stories journeys.
- **Audio:** recorded chanting by real reciters, cached for offline use, instead of browser speech.
- **Sandhyā times:** exact sunrise and sunset from the user's location, plus optional web push reminders.
- **PWA:** a service worker for offline reading and "Add to Home Screen".
- **Backups:** a scheduled `pg_dump` of the Supabase database (the free plan has none).
- **Password reset** and email verification once an email provider is chosen.
