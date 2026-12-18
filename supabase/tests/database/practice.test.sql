-- Content reads, the feed and daily practice (supabase/migrations/…_practice.sql).
-- Inside one transaction now() doesn't move, so "earlier" views are inserted with explicit times.
begin;
create extension if not exists pgtap with schema extensions;
select plan(53);

insert into auth.users (id, email, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'a@example.com', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'b@example.com', 'authenticated', 'authenticated');
update public.profiles set mood = 'cinta', daily_limit = 25 where id = '11111111-1111-1111-1111-111111111111';
update public.profiles set timezone = 'Pacific/Kiritimati' where id = '22222222-2222-2222-2222-222222222222';

-- Feed ids as a text array, for comparing orders.
create function pg_temp.ids(feed jsonb) returns text[] language sql as $$
  select coalesce(array_agg(v ->> 'id' order by n), '{}') from jsonb_array_elements(feed -> 'verses') with ordinality as x(v, n)
$$;
grant execute on function pg_temp.ids(jsonb) to anon, authenticated;

-- ---- Signed out -----------------------------------------------------------------------------------
set local role anon;

select is(jsonb_array_length(public.get_meta() -> 'categories'), 6, 'meta: six categories');
select is(public.get_meta() #>> '{categories,0,cssClass}', 'c-gita', 'meta: categories keep their CSS class');
select is(public.get_meta() #>> '{filters,0,id}', 'foryou', 'meta: "For you" is the first filter');
select is(public.get_meta() #>> '{filters,4,label}', 'Stotras', 'meta: filters have their own labels');
select is(public.get_meta() #>> '{goals,1,perDay}', '7', 'meta: goals');
select is((public.get_meta() #>> '{plus,trialDays}')::int, 7, 'meta: the Plus offer');

select ok(public.search_verses('karmany') -> 'verses' @> '[{"id": "g2_47"}]', 'search ignores accents');
select ok(public.search_verses('असतो') -> 'verses' @> '[{"id": "asato"}]', 'search matches Devanagari');
select is(jsonb_array_length(public.search_verses('') -> 'verses'), 709, 'an empty search returns every verse');
select throws_ok($$ select public.search_verses(repeat('a', 101)) $$, '22023', null, 'search is limited to 100 characters');
select is(public.get_verse('g2_47') #>> '{verse,source}', 'Bhagavad Gītā 2.47', 'get_verse returns the verse');
select is(public.get_verse('g2_47') #> '{verse,isName}', 'false'::jsonb, 'in the app''s Verse shape');
select throws_ok($$ select public.get_verse('nope') $$, 'P0002', 'Verse not found', 'an unknown verse is not found');

select is(jsonb_array_length(public.get_feed(null, 10) -> 'verses'), 10, 'the feed comes in pages');
select is(public.get_feed(null, 10) ->> 'filter', 'foryou', 'signed out, the feed is "For you"');
select is(pg_temp.ids(public.get_feed(null, 10)), pg_temp.ids(public.get_feed(null, 10)), 'the same order on every load');
select is(
  pg_temp.ids(public.get_feed(null, 10)) || pg_temp.ids(public.get_feed(null, 10, public.get_feed(null, 10) ->> 'nextCursor')),
  pg_temp.ids(public.get_feed(null, 20)),
  'the next page carries on where the last one ended');
select is(jsonb_array_length(public.get_feed(null) -> 'verses'), (select count(*)::int from public.verses where id !~ '^g1_'),
  'without a page size, the whole feed (all but Gītā chapter 1)');
select ok(public.get_feed(null) -> 'nextCursor' = 'null'::jsonb, 'with no next page');
select is((select count(*)::int from unnest(pg_temp.ids(public.get_feed(null))) id where id ~ '^g1_'), 0,
  'Gītā chapter 1 is not in "For you"');
select is((select count(distinct v ->> 'category')::int from jsonb_array_elements(public.get_feed(null, 6) -> 'verses') v), 6,
  'categories take turns: six verses, six categories');
select results_eq(
  $$ select id from unnest(pg_temp.ids(public.get_feed('gita'))) with ordinality x(id, n) where id in ('g10_1', 'g2_10', 'g2_9') order by n $$,
  $$ values ('g2_9'), ('g2_10'), ('g10_1') $$,
  'a category filter shows the Gītā in book order');
select is((public.get_feed('gita', 5) -> 'verses' -> 0 ->> 'id'), 'g1_1', 'and starts at 1.1');
select is(jsonb_array_length(public.get_feed('nothing', 5) -> 'verses'), 0, 'an unknown filter is empty');
select throws_ok($$ select public.get_feed(null, 5, 'garbage') $$, '22023', 'Invalid cursor', 'a made-up cursor is rejected');
select throws_ok($$ select public.get_feed(null, 0) $$, '22023', null, 'page size at least 1');
select throws_ok($$ select public.get_feed(null, 51) $$, '22023', null, 'page size at most 50');

select throws_ok($$ select public.record_view('g2_47') $$, '42501', null, 'signed out: no views');
select throws_ok($$ select public.add_japa(1) $$, '42501', null, 'signed out: no japa');
select throws_ok($$ select public.get_summary() $$, '42501', null, 'signed out: no summary');

-- ---- User A (mood: anxious) -----------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';

select is(public.get_feed(null, 5) -> 'dailyLimit', '25'::jsonb, 'the feed carries the daily limit');
select ok((select bool_and(v -> 'moods' ? 'cinta') from jsonb_array_elements(
             public.get_feed(null, (select count(*)::int from public.verses where 'cinta' = any (moods) and id !~ '^g1_')) -> 'verses') v),
  'unread verses for the user''s mood come first');

select is(public.record_view('g2_47'), '{"new": true}'::jsonb, 'the first view of a verse is new');
select is(public.record_view('g2_47'), '{"new": false}'::jsonb, 'the second is not');
select throws_ok($$ select public.record_view('nope') $$, 'P0002', 'Verse not found', 'views need a real verse');

-- A view from before this scroll started moves the verse to the end; one stamped later changes nothing.
reset role;
insert into public.verse_views (user_id, verse_id, created_at) values ('11111111-1111-1111-1111-111111111111', 'g6_5', now() - interval '1 minute');
set local role authenticated;
select is((pg_temp.ids(public.get_feed(null)))[cardinality(pg_temp.ids(public.get_feed(null)))], 'g6_5', 'verses already read come last');
select set_config('test.cursor', public.get_feed(null, 10) ->> 'nextCursor', true);
select set_config('test.page2', array_to_string(pg_temp.ids(public.get_feed(null, 10, current_setting('test.cursor'))), ','), true);
reset role;
insert into public.verse_views (user_id, verse_id, created_at)
  values ('11111111-1111-1111-1111-111111111111', split_part(current_setting('test.page2'), ',', 1), now() + interval '1 minute');
set local role authenticated;
select is(array_to_string(pg_temp.ids(public.get_feed(null, 10, current_setting('test.cursor'))), ','), current_setting('test.page2'),
  'a verse read after the scroll started does not reorder its later pages');

select is(public.add_japa(110), '{"total": 110, "malas": 1, "current": 2}'::jsonb, 'japa adds up, in malas of 108');
select throws_ok($$ select public.add_japa(0) $$, '22023', null, 'japa needs at least one repetition');
select throws_ok($$ select public.add_japa(1009) $$, '22023', null, 'and at most 1008 at a time');
select is(public.set_sandhya('pratah', true), '{"slot": "pratah", "done": true}'::jsonb, 'sandhyā can be marked');
select throws_ok($$ select public.set_sandhya('noon', true) $$, '22023', null, 'only the three sandhyā times');
insert into public.saved_verses (verse_id) values ('g2_47');
reset role;
insert into public.saved_verses (user_id, verse_id, created_at) values ('11111111-1111-1111-1111-111111111111', 'g6_5', now() + interval '1 second');
-- Practice yesterday and the day before, and four days ago: a streak of three, counting today.
insert into public.activity_days (user_id, day) select '11111111-1111-1111-1111-111111111111', (now() at time zone 'Asia/Kolkata')::date - n
  from unnest(array[1, 2, 4]) n;
set local role authenticated;

select is((public.get_summary() ->> 'streak')::int, 3, 'the streak counts consecutive days up to today');
select is((public.get_summary() ->> 'todayRead')::int, 2, 'every view counts toward today');
select is((public.get_summary() ->> 'versesRead')::int, 3, 'verses read counts each verse once (g2_47 twice, two others)');
select is(public.get_summary() #> '{japa,total}', '110'::jsonb, 'the summary has the japa total');
select is(public.get_summary() -> 'sandhyaToday', '{"pratah": true, "madhya": false, "sayam": false}'::jsonb, 'and today''s sandhyā');
select is(public.get_summary() -> 'saved', '["g6_5", "g2_47"]'::jsonb, 'and saved verses, newest first');
select is(pg_temp.ids(public.get_saved()), array['g6_5', 'g2_47'], 'get_saved returns the saved verses, newest first');
select is(jsonb_path_query_array(public.get_summary() -> 'week', '$[*].active'), '[false, false, true, false, true, true, true]'::jsonb,
  'the week shows the last seven days, oldest first');
select public.set_sandhya('pratah', false);
select is(public.get_summary() #> '{sandhyaToday,pratah}', 'false'::jsonb, 'sandhyā can be unmarked');

-- ---- User B (timezone UTC+14) ---------------------------------------------------------------------
set local request.jwt.claims to '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}';
insert into public.reflections (text) values ('Let go of the fruits.');
select is((public.get_summary() ->> 'streak')::int, 1, 'writing a reflection counts as practice');
reset role;
select is((select day from public.activity_days where user_id = '22222222-2222-2222-2222-222222222222'),
  (now() at time zone 'Pacific/Kiritimati')::date, 'practice days follow the user''s timezone');

select * from finish();
rollback;
