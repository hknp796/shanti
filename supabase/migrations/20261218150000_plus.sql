-- Phase 4: journeys, Shānti Plus, the free trial and Razorpay payments.
--
-- Entitlement (plan, plus_until) is only ever written here: by start_trial/cancel_plus for the trial, and by
-- apply_razorpay_event for payments, which only the billing Edge Function (service role) can call.
-- Errors raised for the client, besides 22023/P0002/42501 (see …_practice.sql): PTxxx means HTTP status xxx
-- (PostgREST answers with that status): PT402 needs Plus, PT403 not allowed for guests, PT409 conflict.

-- The Razorpay subscription paying for Plus, if any, and its last known status
-- (created, authenticated, active, pending, halted, paused, cancelled, completed, expired).
alter table public.entitlements
  add column razorpay_subscription_id text unique,
  add column subscription_status text;

-- Every Razorpay webhook event, once: Razorpay delivers at least once, so retries are recognised by event id.
create table private.payment_events (
  id text primary key,                                   -- the x-razorpay-event-id header
  event text not null,
  user_id uuid references public.profiles (id) on delete set null,
  outcome text not null,
  payload jsonb not null,
  received_at timestamptz not null default now()
);
alter table private.payment_events enable row level security;   -- no policies: only the owner reads it

-- Same rule as get_me(): Plus with no end date, or one that hasn't passed.
create or replace function private.has_plus(uid uuid) returns boolean
language sql stable set search_path = '' as $$
  select coalesce((select plan = 'plus' and (plus_until is null or plus_until > now())
                   from public.entitlements where user_id = uid), false)
$$;

-- A subscription Razorpay is still collecting for (or may collect for).
create or replace function private.subscription_is_live(status text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(status in ('created', 'authenticated', 'active', 'pending', 'halted', 'paused'), false)
$$;

-- ---- Journeys -------------------------------------------------------------------------------------

-- Every journey with the caller's progress, in the shape of the app's `JourneyWithProgress` type.
-- Plus journeys are locked without Plus. Returns { journeys }.
create or replace function public.get_journeys() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('journeys', coalesce(jsonb_agg(jsonb_build_object(
      'id', j.id, 'title', j.title, 'description', j.description, 'icon', j.icon, 'color', j.color,
      'isPlus', j.is_plus, 'days', to_jsonb(j.days),
      'daysDone', coalesce(p.days_done, 0),
      'locked', j.is_plus and not private.has_plus((select auth.uid())))
    order by j.sort_order), '[]'::jsonb))
  from public.journeys j
  left join public.journey_progress p on p.journey_id = j.id and p.user_id = (select auth.uid())
$$;

-- Completes the next day of a journey. Returns { journeyId, daysDone, total, complete }.
create or replace function public.advance_journey(journey text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  j public.journeys;
  done integer;
begin
  select * into j from public.journeys where id = journey;
  if j.id is null then
    raise exception 'Journey not found' using errcode = 'P0002';
  end if;
  if j.is_plus and not private.has_plus(uid) then
    raise exception 'This journey is part of Shānti Plus' using errcode = 'PT402';
  end if;
  insert into public.journey_progress as p (user_id, journey_id, days_done) values (uid, j.id, least(1, cardinality(j.days)))
  on conflict (user_id, journey_id) do update set days_done = least(p.days_done + 1, cardinality(j.days)), updated_at = now()
  returning days_done into done;
  return jsonb_build_object('journeyId', j.id, 'daysDone', done, 'total', cardinality(j.days),
                            'complete', done >= cardinality(j.days));
end $$;

-- ---- Plus: the trial ------------------------------------------------------------------------------

-- Starts the free trial (once per account; guests must create an account first). Returns { user }.
create or replace function public.start_trial() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  e public.entitlements;
begin
  if coalesce((select is_anonymous from auth.users where id = uid), false) then
    raise exception 'Create an account to start your free trial' using errcode = 'PT403';
  end if;
  select * into e from public.entitlements where user_id = uid for update;
  if e.trial_used_at is not null then
    raise exception 'Your free trial has already been used' using errcode = 'PT409';
  end if;
  if private.subscription_is_live(e.subscription_status) and private.has_plus(uid) then
    raise exception 'You already have Shānti Plus' using errcode = 'PT409';
  end if;
  update public.entitlements
    set plan = 'plus',
        plus_until = now() + make_interval(days => (private.plus_offer() ->> 'trialDays')::integer),
        trial_used_at = now()
    where user_id = uid;
  return jsonb_build_object('user', public.get_me());
end $$;

-- Ends the trial now. A paid subscription is cancelled at Razorpay instead, by the billing Edge Function
-- (POST /functions/v1/billing/cancel; this raises PT409 with hint 'subscription' to say so), and Plus stays on
-- until the end of the period already paid for. Returns { user }.
create or replace function public.cancel_plus() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  e public.entitlements;
begin
  select * into e from public.entitlements where user_id = uid for update;
  if private.subscription_is_live(e.subscription_status) then
    raise exception 'Your Plus subscription is cancelled through billing'
      using errcode = 'PT409', hint = 'subscription';
  end if;
  if e.razorpay_subscription_id is null then
    update public.entitlements set plan = 'free', plus_until = null where user_id = uid;
  end if;                                                -- else: already cancelled; paid time runs out by itself
  return jsonb_build_object('user', public.get_me());
end $$;

-- ---- Plus: payments (service role only) -----------------------------------------------------------

-- The billing Edge Function created a subscription for this user at Razorpay.
create or replace function public.link_subscription(uid uuid, subscription_id text) returns void
language sql volatile security definer set search_path = '' as $$
  update public.entitlements set razorpay_subscription_id = subscription_id, subscription_status = 'created'
  where user_id = uid
$$;

-- Applies a Razorpay webhook event whose signature the billing Edge Function has checked. Safe to call again
-- with the same event (Razorpay retries) and in any order (Plus is only ever extended, never shortened, by a
-- charge). Returns what happened: applied, duplicate, ignored or unknown_subscription.
--
-- A subscription is linked to its user by notes.user_id (set when it was created) or by its id.
-- activated / charged / resumed with a paid period: Plus until the end of that period, plus a day's grace for
-- the next charge to arrive. Other events (pending, halted, cancelled, completed…) only record the status:
-- what was paid for stays paid for, and Plus simply runs out at plus_until.
create or replace function public.apply_razorpay_event(event_id text, body jsonb) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  ev text := body ->> 'event';
  sub jsonb := body #> '{payload,subscription,entity}';
  uid uuid;
  period_end timestamptz;
  outcome text;
begin
  if event_id is null or ev is null then
    raise exception 'event id and event are required' using errcode = '22023';
  end if;
  if exists (select 1 from private.payment_events where id = event_id) then
    return 'duplicate';
  end if;

  if sub is null or sub ->> 'id' is null then
    outcome := 'ignored';
  else
    -- notes is an object, or [] when empty.
    if jsonb_typeof(sub -> 'notes') = 'object' and sub #>> '{notes,user_id}' ~ '^[0-9a-f-]{36}$' then
      select user_id into uid from public.entitlements where user_id = (sub #>> '{notes,user_id}')::uuid;
    end if;
    if uid is null then
      select user_id into uid from public.entitlements where razorpay_subscription_id = sub ->> 'id';
    end if;

    if uid is null then
      outcome := 'unknown_subscription';
    else
      update public.entitlements
        set razorpay_subscription_id = sub ->> 'id', subscription_status = sub ->> 'status'
        where user_id = uid;
      if ev in ('subscription.activated', 'subscription.charged', 'subscription.resumed')
         and jsonb_typeof(sub -> 'current_end') = 'number' then
        period_end := to_timestamp((sub ->> 'current_end')::double precision) + interval '1 day';
        update public.entitlements
          set plan = 'plus',
              plus_until = case when plan = 'plus' and plus_until > period_end then plus_until else period_end end
          where user_id = uid;
      end if;
      outcome := 'applied';
    end if;
  end if;

  insert into private.payment_events (id, event, user_id, outcome, payload) values (event_id, ev, uid, outcome, body);
  return outcome;
end $$;

-- ---- Privileges -----------------------------------------------------------------------------------

grant execute on function public.get_journeys() to anon, authenticated;
grant execute on function public.advance_journey(text), public.start_trial(), public.cancel_plus() to authenticated;
grant execute on function public.link_subscription(uuid, text), public.apply_razorpay_event(text, jsonb) to service_role;
