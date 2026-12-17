# Shānti: agent guide

Shānti is a mobile-first app for spending a few quiet minutes with the Gītā, Upaniṣads, mantras, stotras, divine names and subhāṣitas. It shows full-screen verse cards in Devanagari, with transliteration and plain English. Today it is a web app. **A native mobile app is planned soon**, so treat the API as a public contract and keep logic out of the web client (see "Mobile readiness").

README.md has the feature list, the full API reference and deployment steps. This file covers what you need in order to change the code safely.

## Layout

npm workspaces monorepo, TypeScript everywhere, ES modules, Node 20+ (CI runs 22).

```
apps/server/      Express 5 API  (@shanti/server)
  src/app.ts        createApp(db): middleware, routes, serves the built web app in production
  src/config.ts     env vars, validated with Zod (exits on bad config)
  src/db/           schema.ts (Drizzle), client.ts (open, migrate and seed on boot), seed.ts
  src/lib/          auth.ts (session, requireUser, hasPlus), http.ts (HttpError, parse, errorHandler),
                    dates.ts (timezone-aware days, streaks), serialize.ts (DB rows to API shapes)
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

The dev SQLite file is `apps/server/data/shanti.db` (gitignored). Deleting it gives you a fresh database on the next start.

## Conventions

**Server**
- Each route file exports `xxxRoutes(db: DB)` that returns a `Router`. The DB is passed in, never imported as a global, so tests can use `createDb(':memory:')`.
- Validate every body or query with a Zod schema through `parse(schema, data)`. Signal errors with `throw new HttpError(status, message)`. Express 5 forwards thrown and rejected errors to `errorHandler`, so don't wrap handlers in try/catch.
- Errors are JSON `{ error, details? }`. Clients read `error` as a human-readable message.
- Use `requireUser` for routes that need a session. `req.user` is the full `UserRow`. Always return users through `toUser()` and never send `passwordHash`.
- Check Plus access with `hasPlus(user)`. It reads `plan` and `plusUntil`.
- "Today", streaks and daily counts use the client's timezone from the `x-timezone` header (`req.tz`, default `Asia/Kolkata`). Use `localDay(req.tz)` and never `new Date().toISOString()` for a calendar day.
- better-sqlite3 is synchronous: use `.get()`, `.all()` and `.run()` with no `await`. Use `db.transaction()` for multi-step writes.
- State-changing `/api` requests with a body must be `application/json` (basic CSRF defence in `app.ts`).

**Database**
- Edit `apps/server/src/db/schema.ts`, run `npm run db:generate`, and commit the generated SQL and meta files. Never hand-edit an existing migration. Migrations run automatically on boot.
- Use only portable column types (text, integer, timestamps as `timestamp_ms`, JSON in text) so that a later move to Postgres stays a dialect swap.

**Content**
- Verses and journeys live in `packages/shared/src/content.ts` and are upserted into the DB on every start (`seed.ts`). To add or change content, edit that file and restart. Don't write content migrations.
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
- **Auth for native clients:** `sessionMiddleware` already accepts `Authorization: Bearer <jwt>`, but `/auth/guest`, `/auth/register` and `/auth/login` only set the cookie and don't return the token. Before the mobile app ships, return the token in the response body for native clients (without breaking the cookie flow for the web).
- **Browser-only features** in the web app need native equivalents later: `speechSynthesis` (Listen), `navigator.share`, `navigator.vibrate`, and `localStorage` (reflection drafts). Keep them in small, isolated spots rather than spreading them across components.
- When the mobile app starts, move `apps/web/src/api.ts` into a shared package (e.g. `packages/api-client`) with injectable base URL and token storage, so both clients use one typed client.
- **Payments:** Plus is planned at ₹499/year (Razorpay on the web). App Store and Play Store rules on in-app purchases for digital subscriptions apply to the mobile app, so check them before designing the billing flow. Keep entitlement on the server (`plan`, `plusUntil`), set by webhooks or receipt checks, never by the client.

## Gotchas

- `JWT_SECRET` (32+ characters) is required in production. Dev uses a built-in default. Changing it signs everyone out, guests included, and guests then can't recover their data.
- Logout only clears the cookie. JWTs are valid for 365 days and can't be revoked yet.
- SQLite means one server instance with a persistent disk (Docker volume at `/data`). Serverless hosts (Vercel or Netlify functions) won't work for the API.
- In production the API serves the built web app from `WEB_DIST`. If the web app is hosted separately, set `VITE_API_URL` at web build time and `CORS_ORIGIN` on the API.
- Cookies are `Secure` in production, so production needs HTTPS.
- The trial (`POST /billing/trial`) really unlocks Plus, but no payment collection exists yet.

## Roadmap (from README)

Payments (Razorpay), the full Gītā with glosses, recorded chanting audio instead of browser speech, sunrise/sunset times from location, a PWA service worker, password reset and email verification, a Postgres option for multi-instance hosting, and the native mobile app.
