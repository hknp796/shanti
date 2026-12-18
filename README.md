# Shānti — Gītā & mantras

**Scroll with purpose.** Shānti is a mobile-first web app that swaps mindless scrolling for a few quiet minutes with the Bhagavad Gītā, the Upaniṣads, mantras, stotras, divine names and subhāṣitas: full-screen cards in Devanagari with transliteration and plain English beside it.

It is a React app served as a static site, with [Supabase](https://supabase.com) as the whole backend: Postgres with row level security and SQL functions for the business rules, Supabase Auth for accounts, and one Edge Function for payments. There is no app server to run.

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
| **Accounts** | No sign-up needed: each visitor is a private guest (a Supabase anonymous user). Creating an account links an email to the same user, so nothing is lost. Sign in on another device to sync. |
| **Shānti Plus** | A 7-day free trial that really unlocks Plus. Razorpay subscriptions and webhooks are built on the backend; the checkout screen is not yet. |
| **Onboarding** | Name, mood, iṣṭa devatā, daily goal and sandhyā check-in, saved to the profile. |

Light and dark themes follow the system setting.

## Tech stack

- **Web:** React 18, TypeScript, Vite, plain CSS. A static site: any static host works.
- **Backend:** Supabase. Postgres tables with row level security; SQL functions for the feed, streaks, japa, journeys and Plus; Supabase Auth (anonymous guests, email and password); one Deno Edge Function for Razorpay.
- **Tests:** pgTAP in the database (access rules and every function), and Vitest running the web app's own client against a local Supabase stack.
- **Ops:** GitHub Actions for CI and a nightly encrypted database backup.

## Project layout

```
shanti/
├── supabase/
│   ├── migrations/        SQL: tables, policies, grants, functions
│   ├── tests/database/    pgTAP tests
│   ├── functions/billing/ Razorpay Edge Function
│   ├── seed.sql           content (generated from packages/shared)
│   └── config.jsonc       local Supabase settings
├── apps/web/              React app
│   ├── src/
│   │   ├── components/    Feed, Explore, Journeys, You, Onboarding, Sheets
│   │   ├── backend/       Supabase client (supabase.ts), generated database types
│   │   ├── api.ts         the app's API: api.feed(), api.save()…
│   │   └── store.tsx      app state (user, summary, toasts, sheets)
│   └── test/              client tests against local Supabase
├── packages/shared/       API types + the verse/journey content
└── scripts/               Gītā import, seed.sql generator
```

## Getting started

Requirements: Node 20 or newer (22 recommended), npm, and Docker (Docker Desktop on a Mac) for the local Supabase stack.

```bash
npm install
npm run supabase:start      # local Supabase in Docker; the first run downloads the images
npm run dev                 # http://localhost:5173
```

`supabase:start` applies the migrations and loads the content from `supabase/seed.sql`. The dev server uses the local stack's URL and key from `apps/web/.env.development`; to point it at another project, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `apps/web/.env.local`. Supabase Studio, to look at the data, is at http://localhost:54323.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Web dev server, against local Supabase |
| `npm test` | All tests: pgTAP, then the web client tests (the stack must be running) |
| `npm run typecheck` | TypeScript across all packages |
| `npm run build` | Builds the static site into `apps/web/dist` |
| `npm run preview` | Serves the built site locally |
| `npm run supabase:start` / `supabase:stop` | Starts / stops the local stack |
| `npm run supabase:reset` | Fresh local database: migrations, then `seed.sql` |
| `npm run supabase:types` | Regenerates `apps/web/src/backend/database.types.ts` after a migration |
| `npm run supabase:deploy` | Pushes migrations and content to the linked project and deploys the billing function |
| `npm run content:sql` | Regenerates `supabase/seed.sql` after content changes |
| `npm run content:import-gita` | Re-imports the Gītā from the vedicscriptures API (see AGENTS.md) |

## Deploying

**1. Supabase project**

1. Create a project at supabase.com. Mumbai is the closest region for an Indian audience.
2. Link this repository to it and push the schema, content and billing function:
   ```bash
   npx supabase login
   npx supabase link --project-ref <project-ref>
   npm run supabase:deploy
   ```
3. In the dashboard, **Authentication**:
   - Sign In / Providers: turn on **anonymous sign-ins** (every visitor starts as a guest) and keep Email on.
   - URL Configuration: set the **Site URL** to the web app's address and add it to the redirect URLs.
   - "Confirm email" is on by default: new accounts get a link first, and the app says so. Supabase's built-in email sender allows only a few emails an hour, so set up SMTP before launch.
   - Consider CAPTCHA protection, since each guest is a new Auth user.
4. Later releases: `npm run supabase:deploy` again. It applies only the new migrations and re-applies the content.

**2. Web app (static site)**

Any static host works: Cloudflare Pages, Netlify, Vercel, GitHub Pages. The app has a single page, so no rewrite rules are needed.

- Build command: `npm run build`. Output folder: `apps/web/dist`. Node 22.
- Environment variables, needed at build time: `VITE_SUPABASE_URL` (`https://<project-ref>.supabase.co`) and `VITE_SUPABASE_PUBLISHABLE_KEY` (Project Settings → API keys). The publishable key is meant for browsers; row level security decides what it can do.

**3. Payments (Razorpay)**

1. In Razorpay (test mode first), create a yearly ₹499 plan, and a webhook to `https://<project-ref>.supabase.co/functions/v1/billing/webhook` with a secret, for the `subscription.*` events.
2. Fill in `supabase/functions/.env` from [`supabase/functions/.env.example`](supabase/functions/.env.example), then `npx supabase secrets set --env-file supabase/functions/.env`.
3. The web app has no checkout screen yet: `POST /functions/v1/billing/subscribe` returns the `subscriptionId` and `keyId` that Razorpay Checkout needs.

**4. Backups**

The free plan keeps no backups. [`.github/workflows/backup.yml`](.github/workflows/backup.yml) dumps the database every night (roles, schema and data, Auth users included), encrypts it and keeps it as a workflow artifact for 30 days. Turn it on with two repository secrets:

- `SUPABASE_DB_URL`: Connect → **Session pooler** connection string, with the database password.
- `BACKUP_PASSPHRASE`: a long random passphrase. Keep a copy somewhere other than GitHub.

To restore, download the artifact and decrypt it with `gpg -d shanti-<date>.tar.gz.gpg | tar -xzf -`. That gives `roles.sql`, `schema.sql` and `data.sql`; load them into a new project as Supabase's "backup and restore using the CLI" guide describes. Try a restore once before you rely on it.

## API reference

Components call `api.*` from [`apps/web/src/api.ts`](apps/web/src/api.ts). Each call is one Supabase request: a SQL function (`rpc`), a direct table operation that row level security allows, or Supabase Auth. The SQL functions return JSON in the shapes of [`packages/shared/src/types.ts`](packages/shared/src/types.ts), so a mobile client can call the same functions.

| `api.` | Supabase | Who |
| --- | --- | --- |
| `me()` | `get_me()` (and keeps the profile's timezone in step with the device) | signed in |
| `guest()` | Auth: anonymous sign-in | anyone |
| `register(email, password, name?)` | Auth: link email to the guest (`updateUser`), or sign up | anyone |
| `login(email, password)` / `logout()` | Auth: password sign-in / sign-out | anyone |
| `updateProfile(fields)` | `update profiles` (only the settings columns are writable) | signed in |
| `deleteAccount()` | `delete_account()`: the user and all their rows | signed in |
| `meta()` | `get_meta()`: categories, filters, moods, deities, goals, Plus offer | anyone |
| `feed(filter, limit, cursor?)` | `get_feed(filter_id, page_size, page_cursor)`: one page; send `nextCursor` back until it is `null` | anyone |
| `search(q)` / `verse(id)` | `search_verses(query)` / `get_verse(verse)` | anyone |
| `summary()` | `get_summary()`: streak, week, counts, japa, today's sandhyā, saved ids | signed in |
| `view(id)` | `record_view(verse)`: marks a verse read | signed in |
| `japa(count)` | `add_japa(repetitions)` | signed in |
| `sandhya(slot, done)` | `set_sandhya(slot_id, done)` for `pratah`, `madhya`, `sayam` | signed in |
| `saved()` / `save(id)` / `unsave(id)` | `get_saved()` / insert / delete on `saved_verses` | signed in |
| `reflections()` / `addReflection(text, verseId)` / `deleteReflection(id)` | select / insert / delete on `reflections` | signed in |
| `journeys()` / `advanceJourney(id)` | `get_journeys()` / `advance_journey(journey)` (402 for locked Plus journeys) | anyone / signed in |
| `startTrial()` / `cancelPlus()` | `start_trial()` (accounts, once) / `cancel_plus()`, or the billing function for a paid subscription | signed in |

The billing Edge Function (`/functions/v1/billing/…`): `subscribe` and `cancel` for signed-in accounts, and `webhook` for Razorpay.

## Data model

Content: `categories`, `moods`, `deities`, `goals`, `verses`, `journeys` (readable by anyone, written only by `seed.sql`). Per user: `profiles` (settings, japa total), `entitlements` (plan, Plus end date, trial, Razorpay subscription), `saved_verses`, `reflections`, `verse_views` (first read per verse), `activity_days` (one row per user per local day; drives streaks), `sandhya`, `journey_progress`. Payment events are kept in `private.payment_events`. See [`supabase/migrations`](supabase/migrations).

## Adding content

Verses and journeys live in [`packages/shared/src/content.ts`](packages/shared/src/content.ts). After editing it, run `npm run content:sql` and commit `supabase/seed.sql`; `npm run supabase:reset` loads it locally and `npm run supabase:deploy` in production. Each verse has a category, Devanagari text, transliteration, an English rendering, a source, mood tags, a short note and an optional word-by-word gloss.

The English renderings are plain translations written for this app; the Sanskrit texts are traditional. Have a Sanskrit scholar review any new content before release.

## What's next

- **Payments:** the checkout screen (Razorpay Checkout with the id from `billing/subscribe`), then a test of the whole flow in Razorpay test mode.
- **Content:** all 700 Gītā verses with word-by-word glosses and commentary for Plus; days for the Sahasranāma and Upaniṣad-stories journeys.
- **Audio:** recorded chanting by real reciters in Supabase Storage, cached for offline use, instead of browser speech.
- **Sandhyā times:** exact sunrise and sunset from the user's location, plus optional web push reminders.
- **PWA:** a service worker for offline reading and "Add to Home Screen".
- **Password reset**, with an email provider set up for Supabase Auth.
- **Mobile app:** React Native / Expo on the same Supabase backend (see AGENTS.md).
