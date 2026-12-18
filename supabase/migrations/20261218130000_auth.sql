-- Phase 2: sign-in with Supabase Auth.
-- Guests are Supabase anonymous users; creating an account links an email and password to the same user,
-- so everything a guest saved carries over. Email, password and "is this a guest" live in auth.users.

-- The signed-in user in the shape of the app's `User` type (packages/shared/src/types.ts). Plus status is
-- worked out here, not in the client, so web and mobile agree on it.
create or replace function public.get_me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id,
    'email', u.email,
    'isGuest', coalesce(u.is_anonymous, false),
    'plan', case when e.plan = 'plus' and (e.plus_until is null or e.plus_until > now()) then 'plus' else 'free' end,
    'plusUntil', e.plus_until,
    'japaCount', p.japa_count,
    'createdAt', p.created_at,
    'profile', jsonb_build_object(
      'name', p.name,
      'mood', p.mood,
      'deity', p.deity,
      'goal', p.goal,
      'showTranslit', p.show_translit,
      'sanskritSize', p.sanskrit_size,
      'dailyLimit', p.daily_limit,
      'sandhyaAsk', p.sandhya_ask,
      'filter', p.feed_filter,
      'onboarded', p.onboarded
    )
  )
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.entitlements e on e.user_id = p.id
  where p.id = (select auth.uid());
$$;

-- Deletes the signed-in user and, through foreign keys, everything that belongs to them. For a guest this
-- is "reset and start again".
create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  delete from auth.users where id = auth.uid();
end $$;

grant execute on function public.get_me() to authenticated;
grant execute on function public.delete_account() to authenticated;
