# Shānti: agent guide

Shānti is a mobile-first app for spending a few quiet minutes with the Gītā, Upaniṣads, mantras, stotras, divine names and subhāṣitas. It shows full-screen verse cards in Devanagari, with transliteration and plain English. Today it is a web app. **A native mobile app is planned soon**, so treat the API as a public contract and keep logic out of the web client (see "Mobile readiness").

README.md has the feature list, the full API reference and deployment steps. This file covers what you need in order to change the code safely.

## Layout

npm workspaces monorepo, TypeScript everywhere, ES modules, Node 20+ (CI runs 22).

```
apps/server/      Express 5 API  (@shanti/server)
  src/app.ts        createApp(db): middleware, routes, serves the built web app in production
  src/config.ts     env vars, validated with Zod (exits on bad config)
  src/db/           schema.ts (Drizzle, Postgres), client.ts (open, migrate and seed on boot), seed.ts
  src/lib/          auth.ts (session, requireUser, hasPlus), http.ts (HttpError, parse, errorHandler),
                    dates.ts (timezone-aware days, streaks), serialize.ts (DB rows to API shapes),
                    feed.ts (feed order and paging cursor), verses.ts (in-memory verse cache)
  src/routes/       auth, content (meta/verses/feed), me, journeys, billing
  drizzle/          generated SQL migrations (committed)
  test/api.test.ts  Vitest + Supertest against an in-memory DB
apps/web/         React 18 + Vite SPA  (@shanti/web)
  src/api.ts        the only place that calls the API (typed client)
  src/store.tsx     app state via React context (user, summary, toasts, sheets)
  src/components/   Feed, Explore, Journeys, You, Onboarding, Sheets
  src/styles.css    plain CSS, no framework
packages/shared/  @shanti/shared: types used by both sides + all verse/journey content
  src/types.ts      API request/response types
  src/content.ts    VERSES, JOURNEYS (source of truth for content)
```

## Commands

```bash
npm install
npm run dev          # API on :4000 (tsx watch) + web on :5173 (Vite proxies /api)
npm test             # server tests (Vitest)
npm run typecheck    # tsc across all workspaces
npm run build        # web (vite) then server (tsup)
npm run db:generate  # after editing schema.ts: writes a new migration in apps/server/drizzle/
```

Before you call a change done, run `npm run typecheck && npm test`. CI (`.github/workflows/ci.yml`) runs typecheck, test and build on every push and PR.

The database is Postgres: Supabase in production, PGlite (Postgres compiled to WebAssembly, no install) in development and tests. With no `DATABASE_URL`, dev data lives in `apps/server/data/pglite` (gitignored); delete that folder for a fresh database. Tests use an in-memory PGlite per test file and truncate `users` (which cascades) before each test.

## Conventions

**Server**
- Each route file exports `xxxRoutes(db: DB)` that returns a `Router`. The DB is passed in, never imported as a global, so tests can use `createDb(':memory:')`.
- Validate every body or query with a Zod schema through `parse(schema, data)`. Signal errors with `throw new HttpError(status, message)`. Express 5 forwards thrown and rejected errors to `errorHandler`, so don't wrap handlers in try/catch.
- Errors are JSON `{ error, details? }`. Clients read `error` as a human-readable message.
- Use `requireUser` for routes that need a session. `req.user` is the full `UserRow`. Always return users through `toUser()` and never send `passwordHash`.
- Check Plus access with `hasPlus(user)`. It reads `plan` and `plusUntil`.
- "Today", streaks and daily counts use the client's timezone from the `x-timezone` header (`req.tz`, default `Asia/Kolkata`). Use `localDay(req.tz)` and never `new Date().toISOString()` for a calendar day.
- Every query is async: `await` it. For one row use `first(query)` from `db/client.ts`; to get written rows back use `.returning()` (don't re-select); multi-step writes go in `await db.transaction(async (tx) => …)`.
- Verses are read once per process and kept in memory (`verseStore(db)` in `lib/verses.ts`). Use it instead of querying the `verses` table; it is what keeps the feed fast against a remote database.
- State-changing `/api` requests with a body must be `application/json` (basic CSRF defence in `app.ts`).

**Database**
- Edit `apps/server/src/db/schema.ts`, run `npm run db:generate`, and commit the generated SQL and meta files. Never hand-edit an existing migration. Migrations run automatically on boot.
- Postgres types: `timestamp` with time zone (`mode: 'date'`), `jsonb`, `boolean`.
- Every table must call `.enableRLS()`. Supabase exposes the public schema through its Data API to anyone with the anon key; RLS with no policies hides the tables from it, while the server (the owner) is unaffected.
- If `db:generate` fails with "Please install latest version of drizzle-orm", npm has nested `drizzle-orm` under `apps/server/node_modules` where the root `drizzle-kit` can't see it. Installing and then uninstalling `drizzle-orm` at the root re-hoists it.

**Supabase (`supabase/`)**
- `npm run supabase:start` runs the local stack in Docker (Studio at http://localhost:54323); `npm run supabase:reset` re-applies migrations and `seed.sql`; `npm run supabase:test` runs the pgTAP tests in `supabase/tests/`.
- New schema change: add a migration in `supabase/migrations/` (`npx supabase migration new <name>`). Never edit one that has been applied to production.
- Access is explicit. Default privileges give anon/authenticated nothing on new tables and functions in `public`, so every table needs RLS enabled, policies using `(select auth.uid())`, and `grant`s for exactly the columns clients may write. Internal helpers go in the `private` schema, which the API does not expose.
- Add a test in `supabase/tests/database/` for every access rule: both what a role can do and what it must not.
- Content reaches the database through `supabase/seed.sql`, generated from `packages/shared` by `npm run content:sql`. Regenerate and commit it after changing content. It must be applied before the first sign-up (profiles default to mood `cinta` and deity `shiva`).

**Content**
- Verses and journeys live in `packages/shared/src/content.ts` and are upserted into the DB on every start (`seed.ts`). To add or change content, edit that file and restart. Don't write content migrations.
- The full Bhagavad Gītā is imported from the public vedicscriptures API by `npm run content:import-gita` (`apps/server/scripts/import-gita.ts`) into `packages/shared/src/gita.generated.ts`, which is committed. Never edit the generated file; change the script and re-run it. The app never calls the API at runtime. Hand-written verses in `content.ts` with the same id (`g{chapter}_{verse}`) take precedence, so to improve an imported verse, add it to `content.ts`.
- Verse ids are stable keys referenced by user data (saved, views, reflections). Never rename or reuse an id.
- The Sanskrit is traditional and the English renderings are the app's own. Don't invent or "correct" Sanskrit text, transliteration or glosses. Flag uncertain content for review by a Sanskrit scholar instead.
- Search is accent-insensitive (`norm()` in `routes/content.ts` strips combining marks), so `karmany` finds `karmaṇy…` and `असतो` finds Devanagari. Keep both working; there are tests.

**Web**
- All network access goes through `src/api.ts`. Components never call `fetch` directly.
- Types come from `@shanti/shared`. Don't redeclare API shapes in the web app.
- Light and dark themes follow the system setting. Keep new styles in `styles.css` and use the existing CSS variables.

**Tests**
- Add or extend a test in `apps/server/test/api.test.ts` for every API behaviour change. Use the `guest()` helper for a signed-in agent.
- If you change content counts (e.g. add verses), update the count assertions in the tests.

## Mobile readiness (a native app is coming)

The plan is a React Native / Expo app in `apps/mobile` that reuses `@shanti/shared` and talks to the same API. Keep that path open:

- **The API is the product boundary.** Put business rules (feed ordering, streaks, gating, limits) on the server, not in React components, so web and mobile behave the same.
- **Change the API in backward-compatible ways.** Installed mobile apps can't be force-updated, so add fields rather than renaming or removing them, and make new request fields optional. If a breaking change is unavoidable, add a new route.
- **Keep `@shanti/shared` platform-neutral.** No DOM, `window`, CSS or React imports in it. (`Category.cssClass` is a web-only leftover. Don't add more like it.)
- **Backend: Supabase only (decided 2026-12-18; replaces the earlier "keep the Express server" decision).** Clients talk to Supabase directly; `apps/server` is being retired in phases:
  1. Schema, access rules and content in `supabase/` (done).
  2. Login with Supabase Auth; guests are anonymous users, upgraded by linking an email or Google/Apple.
  3. Feed, views, streaks, japa and summary as Postgres functions.
  4. Journeys, Plus and the trial as Postgres functions; payment webhooks in one Edge Function.
  5. Delete `apps/server`, host the web app as a static site, update the docs.
  Until phase 5 the Express server still serves the web app; don't add features to it.
- **Rules for the Supabase backend:**
  - Clients may read their own rows and write directly only where nothing valuable is at stake (profile settings, saved verses, reflections), and only the columns granted in the migration. Every write that affects streaks, counts, Plus or payments goes through a Postgres function.
  - All SQL (tables, policies, grants, functions) lives in `supabase/migrations/`, reviewed like code. Never change the schema in the dashboard.
  - Business rules stay in one place: Postgres functions, not React components, so web and mobile behave the same.
  - Keep the function names in `apps/web/src/api.ts` (`api.feed()`, `api.save()` …) and implement them with `supabase-js`, so components don't change and the mobile app can reuse the client.
  - Supabase Storage is for the planned chanting audio.
- **Auth for native clients:** `sessionMiddleware` already accepts `Authorization: Bearer <jwt>`, but `/auth/guest`, `/auth/register` and `/auth/login` only set the cookie and don't return the token. Before the mobile app ships, return the token in the response body for native clients (without breaking the cookie flow for the web).
- **Browser-only features** in the web app need native equivalents later: `speechSynthesis` (Listen), `navigator.share`, `navigator.vibrate`, and `localStorage` (reflection drafts). Keep them in small, isolated spots rather than spreading them across components.
- When the mobile app starts, move `apps/web/src/api.ts` into a shared package (e.g. `packages/api-client`) with injectable base URL and token storage, so both clients use one typed client.
- **Payments:** Plus is planned at ₹499/year (Razorpay on the web). App Store and Play Store rules on in-app purchases for digital subscriptions apply to the mobile app, so check them before designing the billing flow. Keep entitlement on the server (`plan`, `plusUntil`), set by webhooks or receipt checks, never by the client.

## Gotchas

- `JWT_SECRET` (32+ characters) is required in production. Dev uses a built-in default. Changing it signs everyone out, guests included, and guests then can't recover their data.
- Logout only clears the cookie. JWTs are valid for 365 days and can't be revoked yet.
- The API keeps no state on disk, so it can run as several instances. Two things are still per instance: the auth rate limiter (in memory) and the verse cache (fine: content only changes on restart).
- Supabase: use the Session pooler connection string (IPv4). The free plan pauses a project after a week with no activity and keeps no backups.
- Migrations and the content seed run on every start. Starting several instances at the same moment may race on a new migration; deploy one instance first when a release adds one.
- In production the API serves the built web app from `WEB_DIST`. If the web app is hosted separately, set `VITE_API_URL` at web build time and `CORS_ORIGIN` on the API.
- Cookies are `Secure` in production, so production needs HTTPS.
- The trial (`POST /billing/trial`) really unlocks Plus, but no payment collection exists yet.

## Roadmap (from README)

Payments (Razorpay), word-by-word glosses for the full Gītā, recorded chanting audio instead of browser speech, sunrise/sunset times from location, a PWA service worker, password reset and email verification, database backups, and the native mobile app.
