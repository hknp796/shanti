-- get_me() and delete_account(): the signed-in user's view of themselves, and deleting it.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into auth.users (id, email, aud, role, is_anonymous) values
  ('11111111-1111-1111-1111-111111111111', 'a@example.com', 'authenticated', 'authenticated', false),
  ('22222222-2222-2222-2222-222222222222', null, 'authenticated', 'authenticated', true);
update public.profiles set name = 'Asha', japa_count = 110 where id = '11111111-1111-1111-1111-111111111111';

set local role anon;
select throws_ok($$ select public.get_me() $$, '42501', null, 'signed-out visitors cannot call get_me');
select throws_ok($$ select public.delete_account() $$, '42501', null, 'signed-out visitors cannot call delete_account');

set local role authenticated;
set local request.jwt.claims to '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select is(public.get_me() ->> 'id', '11111111-1111-1111-1111-111111111111', 'get_me returns the caller');
select is(public.get_me() ->> 'email', 'a@example.com', 'with their email');
select is((public.get_me() ->> 'isGuest')::boolean, false, 'an email account is not a guest');
select is(public.get_me() #>> '{profile,name}', 'Asha', 'with their profile');
select is((public.get_me() ->> 'japaCount')::int, 110, 'and their japa count');
select is(public.get_me() ->> 'plan', 'free', 'a new user is on the free plan');

reset role;
update public.entitlements set plan = 'plus', plus_until = now() - interval '1 day' where user_id = '11111111-1111-1111-1111-111111111111';
set local role authenticated;
select is(public.get_me() ->> 'plan', 'free', 'Plus that has run out counts as free');
reset role;
update public.entitlements set plus_until = now() + interval '7 days' where user_id = '11111111-1111-1111-1111-111111111111';
set local role authenticated;
select is(public.get_me() ->> 'plan', 'plus', 'Plus that has not run out counts as Plus');

set local request.jwt.claims to '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated", "is_anonymous": true}';
select is((public.get_me() ->> 'isGuest')::boolean, true, 'an anonymous user is a guest');
select public.delete_account();

reset role;
select results_eq(
  $$ select id::text from auth.users where id in ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222') $$,
  $$ values ('11111111-1111-1111-1111-111111111111') $$,
  'delete_account deletes the caller and nobody else');

select * from finish();
rollback;
