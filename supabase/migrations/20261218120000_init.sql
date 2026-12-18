-- Shānti: initial schema for the Supabase-only backend.
--
-- Access model (see AGENTS.md):
--   * Content (categories, moods, deities, verses, journeys) is public: anyone may read it, nobody may write it
--     through the API. It is loaded from packages/shared by supabase/seed.sql (npm run content:sql).
--   * Each user reads only their own rows (row level security, user_id = auth.uid()).
--   * Clients write directly only where nothing valuable is at stake (profile settings, saved verses,
--     reflections), and only the columns granted below. Everything else (views, streak days, japa, sandhyā,
--     journeys, Plus) is written by SQL functions added in later migrations.
--   * Privileges are granted explicitly. New tables and functions in public start with no access for
--     anon/authenticated (default privileges below), so forgetting a grant fails closed.

-- Fail closed for everything created from here on.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
-- Functions: PostgreSQL grants EXECUTE to PUBLIC on every new function, and a per-schema default cannot take that
-- away; only a global default can. So functions anywhere start callable by nobody, and each gets an explicit grant.
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;

-- Internal helpers live outside the API-exposed public schema.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.is_valid_timezone(tz text) returns boolean
language plpgsql immutable as $$
begin
  perform now() at time zone tz;
  return true;
exception when others then
  return false;
end $$;

-- ---- Content --------------------------------------------------------------------------------------

create table public.categories (
  id text primary key,
  label text not null,
  mark text not null,
  sort_order integer not null default 0
);

create table public.moods (
  id text primary key,
  sanskrit text not null,
  label text not null,
  color text not null,
  sort_order integer not null default 0
);

create table public.deities (
  id text primary key,
  sanskrit text not null,
  label text not null,
  mantra text not null,
  mantra_translit text not null,
  sort_order integer not null default 0
);

create table public.verses (
  id text primary key,                                  -- stable key; never rename or reuse
  category text not null references public.categories (id),
  sanskrit text not null,
  translit text not null,
  english text not null,
  source text not null,
  note text not null default '',
  moods text[] not null default '{}',
  words jsonb,                                          -- [[sanskrit word, meaning], ...] or null
  is_name boolean not null default false,
  sort_order integer not null default 0
);
create index verses_category_idx on public.verses (category, sort_order);

create table public.journeys (
  id text primary key,
  title text not null,
  description text not null,
  icon text not null,
  color text not null,
  is_plus boolean not null default false,
  days text[] not null default '{}',
  sort_order integer not null default 0
);

-- ---- Users ----------------------------------------------------------------------------------------

-- One row per Supabase Auth user (anonymous "guest" users included), created by a trigger on auth.users.
-- Email, password and guest status live in auth.users; this table holds the app's settings.
-- Used by a check constraint on profiles, so the roles that update profiles need to be able to call it.
grant execute on function private.is_valid_timezone(text) to authenticated;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 40),
  mood text not null default 'cinta' references public.moods (id),
  deity text not null default 'shiva' references public.deities (id),
  goal integer not null default 7 check (goal between 1 and 108),
  show_translit boolean not null default true,
  sanskrit_size integer not null default 30 check (sanskrit_size between 18 and 48),
  daily_limit integer not null default 0 check (daily_limit between 0 and 200),
  sandhya_ask boolean not null default true,
  feed_filter text not null default 'foryou' check (char_length(feed_filter) <= 20),
  onboarded boolean not null default false,
  timezone text not null default 'Asia/Kolkata' check (private.is_valid_timezone(timezone)),
  japa_count integer not null default 0 check (japa_count >= 0),
  created_at timestamptz not null default now()
);

-- Plus entitlement. Clients can read their own row but never write it: it is set by the trial function and,
-- later, by payment webhooks.
create table public.entitlements (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'plus')),
  plus_until timestamptz,
  trial_used_at timestamptz
);

create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id);
  insert into public.entitlements (user_id) values (new.id);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---- Practice -------------------------------------------------------------------------------------

create table public.saved_verses (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  verse_id text not null references public.verses (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, verse_id)
);

create table public.reflections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  verse_id text references public.verses (id) on delete set null,
  text text not null check (char_length(btrim(text)) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index reflections_user_idx on public.reflections (user_id, created_at desc);

-- First time a user read each verse. created_at is the database's clock, so the feed can tell which views
-- happened before a scroll started.
create table public.verse_views (
  user_id uuid not null references public.profiles (id) on delete cascade,
  verse_id text not null references public.verses (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, verse_id)
);

-- One row per user per local calendar day with any practice; drives streaks.
create table public.activity_days (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,                                    -- in the user's timezone
  verses_read integer not null default 0,
  japa integer not null default 0,
  primary key (user_id, day)
);

create table public.sandhya (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  slot text not null check (slot in ('pratah', 'madhya', 'sayam')),
  created_at timestamptz not null default now(),
  primary key (user_id, day, slot)
);

create table public.journey_progress (
  user_id uuid not null references public.profiles (id) on delete cascade,
  journey_id text not null references public.journeys (id) on delete cascade,
  days_done integer not null default 0 check (days_done >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, journey_id)
);

-- ---- Row level security ---------------------------------------------------------------------------
-- (select auth.uid()) is evaluated once per query rather than once per row.

alter table public.categories enable row level security;
alter table public.moods enable row level security;
alter table public.deities enable row level security;
alter table public.verses enable row level security;
alter table public.journeys enable row level security;
alter table public.profiles enable row level security;
alter table public.entitlements enable row level security;
alter table public.saved_verses enable row level security;
alter table public.reflections enable row level security;
alter table public.verse_views enable row level security;
alter table public.activity_days enable row level security;
alter table public.sandhya enable row level security;
alter table public.journey_progress enable row level security;

create policy "content is public" on public.categories for select to anon, authenticated using (true);
create policy "content is public" on public.moods for select to anon, authenticated using (true);
create policy "content is public" on public.deities for select to anon, authenticated using (true);
create policy "content is public" on public.verses for select to anon, authenticated using (true);
create policy "content is public" on public.journeys for select to anon, authenticated using (true);

create policy "read own profile" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "read own entitlement" on public.entitlements for select to authenticated using (user_id = (select auth.uid()));

create policy "read own rows" on public.saved_verses for select to authenticated using (user_id = (select auth.uid()));
create policy "add own rows" on public.saved_verses for insert to authenticated with check (user_id = (select auth.uid()));
create policy "remove own rows" on public.saved_verses for delete to authenticated using (user_id = (select auth.uid()));

create policy "read own rows" on public.reflections for select to authenticated using (user_id = (select auth.uid()));
create policy "add own rows" on public.reflections for insert to authenticated with check (user_id = (select auth.uid()));
create policy "remove own rows" on public.reflections for delete to authenticated using (user_id = (select auth.uid()));

create policy "read own rows" on public.verse_views for select to authenticated using (user_id = (select auth.uid()));
create policy "read own rows" on public.activity_days for select to authenticated using (user_id = (select auth.uid()));
create policy "read own rows" on public.sandhya for select to authenticated using (user_id = (select auth.uid()));
create policy "read own rows" on public.journey_progress for select to authenticated using (user_id = (select auth.uid()));

-- ---- Privileges -----------------------------------------------------------------------------------
-- Start from nothing, then grant exactly what the policies above are meant to allow.

revoke all on all tables in schema public from anon, authenticated;

grant select on public.categories, public.moods, public.deities, public.verses, public.journeys to anon, authenticated;

grant select on public.profiles to authenticated;
grant update (name, mood, deity, goal, show_translit, sanskrit_size, daily_limit, sandhya_ask, feed_filter, onboarded, timezone)
  on public.profiles to authenticated;                 -- not id, japa_count or created_at

grant select on public.entitlements to authenticated;

grant select, delete on public.saved_verses to authenticated;
grant insert (verse_id) on public.saved_verses to authenticated;   -- user_id comes from auth.uid()

grant select, delete on public.reflections to authenticated;
grant insert (verse_id, text) on public.reflections to authenticated;

grant select on public.verse_views, public.activity_days, public.sandhya, public.journey_progress to authenticated;
