-- Access rules for the Supabase-only backend: what each role can and cannot read or write.
-- Run with `npm run supabase:test` (needs `npm run supabase:start`). Everything runs in one transaction and
-- is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

-- Two users. The auth.users trigger creates their profiles and entitlements.
insert into auth.users (id, email, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'a@example.com', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'b@example.com', 'authenticated', 'authenticated');

select is((select count(*)::int from public.profiles where id in ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222')),
  2, 'signing up creates a profile');
select is((select plan from public.entitlements where user_id = '11111111-1111-1111-1111-111111111111'),
  'free', 'signing up creates a free entitlement');

-- Every function the API exposes is granted on purpose. Adding one means adding it here too.
select results_eq($$
  select p.proname::text collate "default" from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') order by 1
$$, $$ values ('get_feed'), ('get_journeys'), ('get_meta'), ('get_verse'), ('search_verses') $$, 'signed-out visitors can call only the content functions');
select results_eq($$
  select p.proname::text collate "default" from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'execute') order by 1
$$, $$ values ('add_japa'), ('advance_journey'), ('cancel_plus'), ('delete_account'), ('get_feed'), ('get_journeys'), ('get_me'),
  ('get_meta'), ('get_saved'), ('get_summary'), ('get_verse'), ('record_view'), ('search_verses'), ('set_sandhya'), ('start_trial') $$, 'signed-in users can call exactly the functions meant for them');

-- ---- Signed out (anon) ----------------------------------------------------------------------------
set local role anon;

select is((select count(*)::int from public.verses), 709, 'anyone can read all verses');
select is((select count(*)::int from public.journeys), 6, 'anyone can read journeys');
select is((select english from public.verses where id = 'g2_47'), 'Your right is to the work alone, never to its fruits. Do not let results be your motive, and do not cling to doing nothing.',
  'hand-written verses take precedence over the imported Gītā');
select is((select moods from public.verses where id = 'g2_47'), array['cinta', 'moha'], 'mood tags are a text array');
select throws_ok($$ select * from public.profiles $$, '42501', null, 'anon cannot read profiles');
select throws_ok($$ insert into public.verses (id, category, sanskrit, translit, english, source) values ('x', 'gita', '', '', '', '') $$,
  '42501', null, 'anon cannot write content');

-- ---- User A ---------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';

select is((select count(*)::int from public.profiles), 1, 'a user sees only their own profile');
select is((select mood from public.profiles), 'cinta', 'profile starts with the default mood');
select lives_ok($$ update public.profiles set name = 'Asha', mood = 'soka', timezone = 'Europe/London' where id = auth.uid() $$,
  'a user can change their own settings');
select is((select name from public.profiles), 'Asha', 'the change is saved');
select throws_ok($$ update public.profiles set japa_count = 100000 $$, '42501', null, 'a user cannot set their japa count directly');
select throws_ok($$ update public.profiles set mood = 'not-a-mood' where id = auth.uid() $$, '23503', null, 'mood must be a known mood');
select throws_ok($$ update public.profiles set timezone = 'Mars/Olympus' where id = auth.uid() $$, '23514', null, 'timezone must be a real timezone');
select throws_ok($$ update public.profiles set goal = 0 where id = auth.uid() $$, '23514', null, 'goal must be 1 to 108');
update public.profiles set name = 'hacked' where id = '22222222-2222-2222-2222-222222222222';

select is((select plan from public.entitlements), 'free', 'a user can read their own entitlement');
select throws_ok($$ update public.entitlements set plan = 'plus' $$, '42501', null, 'a user cannot give themselves Plus');
select throws_ok($$ insert into public.entitlements (user_id, plan) values (auth.uid(), 'plus') $$, '42501', null, 'a user cannot insert an entitlement');

select lives_ok($$ insert into public.saved_verses (verse_id) values ('g2_47') $$, 'a user can save a verse');
select throws_ok($$ insert into public.saved_verses (user_id, verse_id) values ('22222222-2222-2222-2222-222222222222', 'asato') $$,
  '42501', null, 'a user cannot save a verse for someone else');
select throws_ok($$ insert into public.saved_verses (verse_id) values ('no-such-verse') $$, '23503', null, 'only real verses can be saved');
select lives_ok($$ insert into public.reflections (verse_id, text) values ('g2_47', 'Let go of the outcome.') $$, 'a user can write a reflection');
select throws_ok($$ insert into public.reflections (text) values ('   ') $$, '23514', null, 'an empty reflection is rejected');
select throws_ok($$ insert into public.verse_views (user_id, verse_id) values (auth.uid(), 'g2_47') $$, '42501', null,
  'views are recorded by functions, not written directly');
select throws_ok($$ insert into public.activity_days (user_id, day) values (auth.uid(), current_date) $$, '42501', null,
  'streak days are written by functions, not directly');

-- ---- User B ---------------------------------------------------------------------------------------
set local request.jwt.claims to '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}';

select is((select count(*)::int from public.saved_verses), 0, 'a user cannot see another user''s saved verses');
select is((select count(*)::int from public.reflections), 0, 'a user cannot see another user''s reflections');
delete from public.reflections;

-- ---- Checks as the database owner -----------------------------------------------------------------
reset role;

select is((select name from public.profiles where id = '22222222-2222-2222-2222-222222222222'), '', 'a user cannot change another user''s profile');
select is((select count(*)::int from public.reflections where user_id = '11111111-1111-1111-1111-111111111111'), 1,
  'a user cannot delete another user''s reflections');

delete from auth.users where id = '11111111-1111-1111-1111-111111111111';
select is((select count(*)::int from public.profiles where id = '11111111-1111-1111-1111-111111111111'), 0, 'deleting the account deletes the profile');
select is((select count(*)::int from public.saved_verses where user_id = '11111111-1111-1111-1111-111111111111'), 0,
  'deleting the account deletes their saved verses');

select * from finish();
rollback;
