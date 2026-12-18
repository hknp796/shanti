-- Journeys, the trial and Razorpay payments (supabase/migrations/…_plus.sql).
begin;
create extension if not exists pgtap with schema extensions;
select plan(38);

insert into auth.users (id, email, aud, role, is_anonymous) values
  ('11111111-1111-1111-1111-111111111111', 'a@example.com', 'authenticated', 'authenticated', false),
  ('22222222-2222-2222-2222-222222222222', null, 'authenticated', 'authenticated', true),
  ('33333333-3333-3333-3333-333333333333', 'c@example.com', 'authenticated', 'authenticated', false);

-- A Razorpay webhook body for a subscription event (the shape Razorpay sends; only the fields used here).
create function pg_temp.event(ev text, sub_id text, status text, period_end timestamptz, notes jsonb) returns jsonb
language sql as $$
  select jsonb_build_object('entity', 'event', 'event', ev, 'contains', jsonb_build_array('subscription'),
    'payload', jsonb_build_object('subscription', jsonb_build_object('entity', jsonb_build_object(
      'id', sub_id, 'entity', 'subscription', 'plan_id', 'plan_test', 'status', status,
      'current_end', floor(extract(epoch from period_end))::bigint, 'notes', notes))),
    'created_at', extract(epoch from now())::bigint)
$$;
create function pg_temp.plus_until(uid uuid) returns timestamptz language sql security definer as $$
  select plus_until from public.entitlements where user_id = uid
$$;
grant execute on function pg_temp.event(text, text, text, timestamptz, jsonb), pg_temp.plus_until(uuid)
  to anon, authenticated, service_role;

-- ---- Signed out -----------------------------------------------------------------------------------
set local role anon;
select is(jsonb_array_length(public.get_journeys() -> 'journeys'), 6, 'anyone can list journeys');
select is((select count(*)::int from jsonb_array_elements(public.get_journeys() -> 'journeys') j where (j ->> 'locked')::boolean),
  2, 'Plus journeys are locked without Plus');
select is(public.get_journeys() #> '{journeys,0,daysDone}', '0'::jsonb, 'with no progress');
select throws_ok($$ select public.advance_journey('calm') $$, '42501', null, 'signed out: no progress');
select throws_ok($$ select public.start_trial() $$, '42501', null, 'signed out: no trial');
select throws_ok($$ select public.apply_razorpay_event('evt', '{}') $$, '42501', null, 'signed out: no payments');

-- ---- User A ---------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';

select is(public.advance_journey('calm'), '{"journeyId": "calm", "daysDone": 1, "total": 7, "complete": false}'::jsonb,
  'advancing a journey completes its next day');
select is((public.advance_journey('calm') ->> 'daysDone')::int, 2, 'and the one after');
select is((select (j ->> 'daysDone')::int from jsonb_array_elements(public.get_journeys() -> 'journeys') j where j ->> 'id' = 'calm'),
  2, 'progress shows in the list');
select throws_ok($$ select public.advance_journey('nope') $$, 'P0002', 'Journey not found', 'an unknown journey is not found');
select throws_ok($$ select public.advance_journey('vsn') $$, 'PT402', 'This journey is part of Shānti Plus', 'Plus journeys need Plus');
select throws_ok($$ select public.apply_razorpay_event('evt', '{}') $$, '42501', null, 'users cannot apply payments themselves');
select throws_ok($$ select public.link_subscription(auth.uid(), 'sub_x') $$, '42501', null, 'or link subscriptions');
select throws_ok($$ update public.entitlements set plan = 'plus' $$, '42501', null, 'or write their entitlement');

select is(public.start_trial() #>> '{user,plan}', 'plus', 'the trial turns Plus on');
select ok(pg_temp.plus_until(auth.uid()) = now() + interval '7 days', 'for seven days');
select is((select (j ->> 'locked')::boolean from jsonb_array_elements(public.get_journeys() -> 'journeys') j where j ->> 'id' = 'vsn'),
  false, 'Plus unlocks Plus journeys');
select is((public.advance_journey('vsn') ->> 'total')::int, 0, 'which can then be advanced');
select throws_ok($$ select public.start_trial() $$, 'PT409', 'Your free trial has already been used', 'the trial is once per account');
select is(public.cancel_plus() #>> '{user,plan}', 'free', 'cancelling the trial ends Plus now');
select throws_ok($$ select public.start_trial() $$, 'PT409', null, 'even after cancelling');

-- ---- Guest ----------------------------------------------------------------------------------------
set local request.jwt.claims to '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated", "is_anonymous": true}';
select throws_ok($$ select public.start_trial() $$, 'PT403', 'Create an account to start your free trial', 'guests cannot start a trial');

-- ---- Payments (as the billing Edge Function) ------------------------------------------------------
set local role service_role;

select is(public.apply_razorpay_event('evt_1', pg_temp.event('subscription.charged', 'sub_C', 'active', now() + interval '365 days',
  '{"user_id": "33333333-3333-3333-3333-333333333333"}')), 'applied', 'a charge is applied');
select ok(pg_temp.plus_until('33333333-3333-3333-3333-333333333333') = date_trunc('second', now()) + interval '366 days',
  'Plus runs to the end of the paid period, plus a day''s grace');
select is((select razorpay_subscription_id || ' ' || subscription_status from public.entitlements
           where user_id = '33333333-3333-3333-3333-333333333333'), 'sub_C active', 'the subscription is linked to the user');
select is(public.apply_razorpay_event('evt_1', pg_temp.event('subscription.charged', 'sub_C', 'active', now() + interval '999 days',
  '{"user_id": "33333333-3333-3333-3333-333333333333"}')), 'duplicate', 'a retried event is recognised');
select ok(pg_temp.plus_until('33333333-3333-3333-3333-333333333333') = date_trunc('second', now()) + interval '366 days', 'and changes nothing');
select is(public.apply_razorpay_event('evt_0', pg_temp.event('subscription.activated', 'sub_C', 'active', now() + interval '30 days', '[]')),
  'applied', 'an event with empty notes is matched by subscription id');
select ok(pg_temp.plus_until('33333333-3333-3333-3333-333333333333') = date_trunc('second', now()) + interval '366 days',
  'an older event arriving late does not shorten Plus');
select is(public.apply_razorpay_event('evt_x', pg_temp.event('subscription.charged', 'sub_unknown', 'active', now(), '[]')),
  'unknown_subscription', 'an unknown subscription is recorded, not applied');
select is(public.apply_razorpay_event('evt_p', '{"event": "payment.captured", "payload": {}}'), 'ignored', 'non-subscription events are ignored');
reset role;
select is((select count(*)::int from private.payment_events), 4, 'every event is kept once, retries included');

-- With a live subscription, cancelling goes through billing; once Razorpay has cancelled it, Plus runs out by itself.
set local role authenticated;
set local request.jwt.claims to '{"sub": "33333333-3333-3333-3333-333333333333", "role": "authenticated"}';
select is(public.get_me() ->> 'plan', 'plus', 'a paying user has Plus');
select throws_ok($$ select public.cancel_plus() $$, 'PT409', 'Your Plus subscription is cancelled through billing',
  'a live subscription is cancelled through billing, not here');
select throws_ok($$ select public.start_trial() $$, 'PT409', 'You already have Shānti Plus', 'a paying user cannot start a trial');
set local role service_role;
select is(public.apply_razorpay_event('evt_2', pg_temp.event('subscription.cancelled', 'sub_C', 'cancelled', now() + interval '365 days', '[]')),
  'applied', 'a cancellation is applied');
set local role authenticated;
select is(public.cancel_plus() #>> '{user,plan}', 'plus', 'after it, paid time is kept');
select ok(pg_temp.plus_until('33333333-3333-3333-3333-333333333333') = date_trunc('second', now()) + interval '366 days', 'until the end of the paid period');

select * from finish();
rollback;
