-- Phase 3: content reads and daily practice as SQL functions.
--
-- Everything that counts toward streaks or totals (verses read, japa, sandhyā) is written only by the functions
-- here, never directly by clients. "Today" is the user's local day, from profiles.timezone (the client keeps it
-- in step with the device). Errors raised for the client:
--   22023  bad input (message says what)        → 400
--   P0002  the verse doesn't exist               → 404
--   42501  not signed in                         → 403

-- ---- Content the app's settings screens need (was only in packages/shared) -------------------------

-- Label of each category's chip in the feed ("Mantras" for the category "Mantra"). Set by seed.sql.
alter table public.categories add column feed_label text not null default '';

create table public.goals (
  per_day integer primary key check (per_day between 1 and 108),
  label text not null,
  description text not null,
  sort_order integer not null default 0
);
alter table public.goals enable row level security;
create policy "content is public" on public.goals for select to anon, authenticated using (true);
grant select on public.goals to anon, authenticated;

-- What Plus costs and includes. Change it with a new migration (`create or replace`).
create or replace function private.plus_offer() returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'priceInr', 499,
    'trialDays', 7,
    'features', jsonb_build_array(
      'Word-by-word Sanskrit for all 700 Gītā verses',
      'Verse commentary, classical and modern',
      'Offline chanting by real reciters',
      'All journeys, including Sahasranāma in 30 days',
      'Family plan for up to 5 people'))
$$;

-- ---- Helpers (private: not callable through the API) -----------------------------------------------

-- A verse in the shape of the app's `Verse` type.
create or replace function private.verse_json(v public.verses) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'id', v.id, 'category', v.category, 'sanskrit', v.sanskrit, 'translit', v.translit, 'english', v.english,
    'source', v.source, 'moods', to_jsonb(v.moods), 'note', v.note, 'words', coalesce(v.words, 'null'::jsonb),
    'isName', v.is_name)
$$;

-- Lowercase without accents, for search: "Karmaṇy" → "karmany". Devanagari is left as it is.
create or replace function private.fold(s text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(normalize(lower(s), NFD), '[\u0300-\u036f]', '', 'g')
$$;

-- The caller, who must be signed in and have a profile.
create or replace function private.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  return uid;
end $$;

-- The user's local calendar day.
create or replace function private.today(uid uuid) returns date
language sql stable set search_path = '' as $$
  select (now() at time zone coalesce((select timezone from public.profiles where id = uid), 'Asia/Kolkata'))::date
$$;

-- Marks today as a practice day (for streaks) and adds to its counters.
create or replace function private.touch_day(uid uuid, add_read integer, add_japa integer) returns void
language sql set search_path = '' as $$
  insert into public.activity_days as a (user_id, day, verses_read, japa) values (uid, private.today(uid), add_read, add_japa)
  on conflict (user_id, day) do update set verses_read = a.verses_read + excluded.verses_read, japa = a.japa + excluded.japa
$$;

-- Writing a reflection counts as practice for the day. Clients insert reflections directly, so a trigger does it.
create or replace function private.on_reflection_added() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.touch_day(new.user_id, 0, 0);
  return null;
end $$;

create trigger reflection_counts_as_practice
  after insert on public.reflections
  for each row execute function private.on_reflection_added();

-- ---- Content --------------------------------------------------------------------------------------

-- Everything the app's pickers and labels need, in the shape of the app's `Meta` type.
create or replace function public.get_meta() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'categories', (select jsonb_agg(jsonb_build_object('id', id, 'label', label, 'cssClass', 'c-' || id, 'mark', mark)
                   order by sort_order) from public.categories),
    'filters', jsonb_build_array(jsonb_build_object('id', 'foryou', 'label', 'For you'))
               || (select jsonb_agg(jsonb_build_object('id', id, 'label', feed_label) order by sort_order) from public.categories),
    'moods', (select jsonb_agg(jsonb_build_object('id', id, 'sanskrit', sanskrit, 'label', label, 'color', color)
              order by sort_order) from public.moods),
    'deities', (select jsonb_agg(jsonb_build_object('id', id, 'sanskrit', sanskrit, 'label', label, 'mantra', mantra,
                'mantraTranslit', mantra_translit) order by sort_order) from public.deities),
    'goals', (select jsonb_agg(jsonb_build_object('perDay', per_day, 'label', label, 'description', description)
              order by sort_order) from public.goals),
    'plus', private.plus_offer())
$$;

-- Search across English, transliteration (accents ignored) and source, or Devanagari as typed.
-- An empty query returns every verse. Returns { verses }.
create or replace function public.search_verses(query text default '') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  q text := btrim(coalesce(query, ''));
  folded text := private.fold(q);
begin
  if char_length(q) > 100 then
    raise exception 'Search is limited to 100 characters' using errcode = '22023';
  end if;
  return jsonb_build_object('verses', coalesce((
    select jsonb_agg(private.verse_json(v) order by v.sort_order)
    from public.verses v
    where q = ''
       or strpos(private.fold(v.english || ' ' || v.translit || ' ' || v.source), folded) > 0
       or strpos(v.sanskrit, q) > 0), '[]'::jsonb));
end $$;

-- One verse. Returns { verse }.
create or replace function public.get_verse(verse text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  found jsonb;
begin
  select private.verse_json(v) into found from public.verses v where v.id = verse;
  if found is null then
    raise exception 'Verse not found' using errcode = 'P0002';
  end if;
  return jsonb_build_object('verse', found);
end $$;

-- ---- Feed -----------------------------------------------------------------------------------------

-- The personal feed, one page at a time, in the shape of the app's `FeedResponse` type.
--
-- "For you": unread verses for the user's mood, then other unread verses, then ones already read. Gītā chapter 1
-- (mostly a roll call of the armies) is left out. Within each of those groups, each category is shuffled
-- (mood-tagged verses first) and the categories take turns: Gītā, mantra, Upaniṣad, Gītā… The shuffle is
-- seeded by user and local day: the same all day, different tomorrow and for each user.
-- A category filter returns that category, with the Gītā in book order.
--
-- Pass the previous page's nextCursor to continue. It carries the offset, filter, mood, day and when the scroll
-- started; verses read after that don't reorder the feed, so later pages never repeat or skip a verse.
-- Without page_size the whole feed comes back in one response.
create or replace function public.get_feed(filter_id text default null, page_size integer default null,
                                           page_cursor text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();                    -- null when signed out
  prof public.profiles;
  c jsonb;
  f text; m text; d date; t timestamptz; o integer;
  seed text;
  page jsonb;
  more boolean;
  b64 text;
begin
  if page_size is not null and page_size not between 1 and 50 then
    raise exception 'page_size must be between 1 and 50' using errcode = '22023';
  end if;
  select * into prof from public.profiles where id = uid;

  if page_cursor is not null then
    begin
      if char_length(page_cursor) > 500 then raise exception 'too long'; end if;
      b64 := translate(page_cursor, '-_', '+/');
      c := convert_from(decode(b64 || repeat('=', (4 - char_length(b64) % 4) % 4), 'base64'), 'UTF8')::jsonb;
      o := (c ->> 'o')::integer; t := (c ->> 't')::timestamptz; d := (c ->> 'd')::date; f := c ->> 'f'; m := c ->> 'm';
      if o is null or o < 0 or t is null or d is null or f is null or m is null then raise exception 'incomplete'; end if;
    exception when others then
      raise exception 'Invalid cursor' using errcode = '22023';
    end;
  else
    o := 0;
    t := now();
    f := coalesce(filter_id, prof.feed_filter, 'foryou');
    m := coalesce(prof.mood, 'any');
    d := (now() at time zone coalesce(prof.timezone, 'Asia/Kolkata'))::date;
  end if;
  seed := coalesce(uid::text, 'anon') || ':' || d;

  with pool as (
    select v as verse, v.id, v.category, v.sort_order, cardinality(v.moods) > 0 as tagged,
      case
        when f <> 'foryou' then 0
        when s.verse_id is null and m <> 'any' and m = any (v.moods) then 0   -- unread, for the user's mood
        when s.verse_id is null then 1                                        -- other unread
        else 2                                                                -- read before this scroll started
      end as grp
    from public.verses v
    left join public.verse_views s on f = 'foryou' and s.user_id = uid and s.verse_id = v.id and s.created_at < t
    where case when f = 'foryou' then v.id !~ '^g1_[0-9]+$' else v.category = f end
  ),
  dealt as (
    -- Each category's pile, shuffled with mood-tagged verses on top; rnd is the verse's turn within its pile.
    select p.*, row_number() over (partition by p.grp, p.category order by not p.tagged, md5(seed || ':' || p.id)) as rnd
    from pool p
  ),
  ordered as (
    select x.verse, row_number() over (order by
      x.grp,
      case when f = 'foryou' then x.rnd end,
      case when f = 'foryou' then md5(seed || ':' || x.grp || ':' || x.category) end,   -- the order piles take turns in
      case when x.id ~ '^g[0-9]+_[0-9]+$'                                               -- Gītā in book order
        then split_part(substr(x.id, 2), '_', 1)::integer * 1000 + split_part(x.id, '_', 2)::integer end nulls last,
      x.sort_order) as pos
    from dealt x
  )
  select
    coalesce(jsonb_agg(private.verse_json(verse) order by pos) filter (where page_size is null or pos <= o + page_size), '[]'::jsonb),
    coalesce(bool_or(pos > o + page_size), false)
  into page, more
  from ordered
  where pos > o and (page_size is null or pos <= o + page_size + 1);

  return jsonb_build_object(
    'filter', f,
    'verses', page,
    'dailyLimit', coalesce(prof.daily_limit, 0),
    'nextCursor', case when more then translate(encode(convert_to(
      jsonb_build_object('o', o + page_size, 't', t, 'd', d, 'f', f, 'm', m)::text, 'UTF8'), 'base64'), E'+/=\n', '-_') end);
end $$;

-- ---- Practice -------------------------------------------------------------------------------------

-- A verse card has been on screen: counts toward "verses read" and today's practice. Returns { new }, true the
-- first time this user reads this verse.
create or replace function public.record_view(verse text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  added integer;
begin
  if not exists (select 1 from public.verses v where v.id = verse) then
    raise exception 'Verse not found' using errcode = 'P0002';
  end if;
  insert into public.verse_views (user_id, verse_id) values (uid, verse) on conflict do nothing;
  get diagnostics added = row_count;
  perform private.touch_day(uid, 1, 0);
  return jsonb_build_object('new', added > 0);
end $$;

-- Adds japa repetitions (the client batches taps). Returns { total, malas, current }.
create or replace function public.add_japa(repetitions integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  total integer;
begin
  if repetitions is null or repetitions not between 1 and 1008 then
    raise exception 'repetitions must be between 1 and 1008' using errcode = '22023';
  end if;
  update public.profiles set japa_count = japa_count + repetitions where id = uid returning japa_count into total;
  perform private.touch_day(uid, 0, repetitions);
  return jsonb_build_object('total', total, 'malas', total / 108, 'current', total % 108);
end $$;

-- Marks or unmarks today's sandhyā (pratah, madhya or sayam). Returns { slot, done }.
create or replace function public.set_sandhya(slot_id text, done boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  today date := private.today(uid);
begin
  if slot_id is null or slot_id not in ('pratah', 'madhya', 'sayam') then
    raise exception 'Unknown sandhyā time' using errcode = '22023';
  end if;
  if done is null then
    raise exception 'done must be true or false' using errcode = '22023';
  end if;
  if done then
    insert into public.sandhya (user_id, day, slot) values (uid, today, slot_id) on conflict do nothing;
    perform private.touch_day(uid, 0, 0);
  else
    delete from public.sandhya s where s.user_id = uid and s.day = today and s.slot = slot_id;
  end if;
  return jsonb_build_object('slot', slot_id, 'done', done);
end $$;

-- The "You" screen, in the shape of the app's `Summary` type. The streak counts consecutive practice days ending
-- today, or ending yesterday if there is no practice yet today.
create or replace function public.get_summary() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  today date := private.today(uid);
  expect date;
  streak integer := 0;
  d date;
  japa_total integer;
begin
  expect := case when exists (select 1 from public.activity_days where user_id = uid and day = today) then today else today - 1 end;
  for d in select day from public.activity_days where user_id = uid and day <= expect order by day desc loop
    exit when d <> expect;
    streak := streak + 1;
    expect := expect - 1;
  end loop;
  select japa_count into japa_total from public.profiles where id = uid;

  return jsonb_build_object(
    'streak', streak,
    'week', (select jsonb_agg(jsonb_build_object(
               'date', today - i,
               'weekday', left(to_char(today - i, 'FMDay'), 1),
               'active', exists (select 1 from public.activity_days a where a.user_id = uid and a.day = today - i))
             order by i desc) from generate_series(0, 6) i),
    'versesRead', (select count(*) from public.verse_views where user_id = uid),
    'todayRead', coalesce((select verses_read from public.activity_days where user_id = uid and day = today), 0),
    'japa', jsonb_build_object('total', japa_total, 'malas', japa_total / 108, 'current', japa_total % 108),
    'sandhyaToday', (select jsonb_build_object(
                       'pratah', coalesce(bool_or(slot = 'pratah'), false),
                       'madhya', coalesce(bool_or(slot = 'madhya'), false),
                       'sayam', coalesce(bool_or(slot = 'sayam'), false))
                     from public.sandhya where user_id = uid and day = today),
    'reflections', (select count(*) from public.reflections where user_id = uid),
    'saved', coalesce((select jsonb_agg(verse_id order by created_at desc) from public.saved_verses where user_id = uid), '[]'::jsonb));
end $$;

-- Saved verses, most recently saved first. Returns { verses }.
create or replace function public.get_saved() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('verses', coalesce(jsonb_agg(private.verse_json(v) order by s.created_at desc), '[]'::jsonb))
  from public.saved_verses s join public.verses v on v.id = s.verse_id
  where s.user_id = (select private.require_user())
$$;

-- ---- Privileges -----------------------------------------------------------------------------------

grant execute on function public.get_meta(), public.search_verses(text), public.get_verse(text),
  public.get_feed(text, integer, text) to anon, authenticated;
grant execute on function public.record_view(text), public.add_japa(integer), public.set_sandhya(text, boolean),
  public.get_summary(), public.get_saved() to authenticated;
