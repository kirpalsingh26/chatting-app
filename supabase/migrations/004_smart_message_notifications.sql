-- ============================================================================
-- Connect: Smart Message Push Notifications & Multi-Device Active Chat Tracking
-- (004_smart_message_notifications.sql)
-- ============================================================================

-- 1. Per-device / per-session active conversation & push token tracking
create table if not exists public.user_device_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  device_id text not null,
  platform text not null default 'android',
  expo_push_token text,
  active_conversation_id uuid references public.conversations(id) on delete set null,
  is_foreground boolean not null default false,
  last_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint valid_device_platform check (platform in ('android', 'ios', 'web')),
  constraint unique_user_device unique (user_id, device_id)
);

create index if not exists idx_user_device_sessions_user
  on public.user_device_sessions (user_id);
create index if not exists idx_user_device_sessions_active_conv
  on public.user_device_sessions (user_id, active_conversation_id, is_foreground, last_seen_at);

drop trigger if exists trg_user_device_sessions_updated_at on public.user_device_sessions;
create trigger trg_user_device_sessions_updated_at
  before update on public.user_device_sessions
  for each row execute function public.set_updated_at();

alter table public.user_device_sessions enable row level security;

drop policy if exists "device_sessions_select_own" on public.user_device_sessions;
create policy "device_sessions_select_own"
  on public.user_device_sessions for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "device_sessions_insert_own" on public.user_device_sessions;
create policy "device_sessions_insert_own"
  on public.user_device_sessions for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "device_sessions_update_own" on public.user_device_sessions;
create policy "device_sessions_update_own"
  on public.user_device_sessions for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "device_sessions_delete_own" on public.user_device_sessions;
create policy "device_sessions_delete_own"
  on public.user_device_sessions for delete
  to authenticated
  using (auth.uid() = user_id);

-- 2. Push delivery log for idempotent deduplication (prevents duplicate pushes)
create table if not exists public.push_delivery_logs (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  device_id text not null,
  status text not null default 'sent',
  created_at timestamptz not null default now(),
  constraint unique_message_device_push unique (message_id, user_id, device_id)
);

alter table public.push_delivery_logs enable row level security;
-- No client policies on push_delivery_logs; accessed strictly by service-role / SECURITY DEFINER backend.

-- 3. Authenticated server-side RPCs for device presence & active conversation tracking
create or replace function public.upsert_device_presence(
  p_device_id text,
  p_platform text default 'android',
  p_active_conversation_id uuid default null,
  p_is_foreground boolean default true,
  p_expo_push_token text default null
)
returns public.user_device_sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean_device_id text := nullif(trim(coalesce(p_device_id, '')), '');
  v_platform text := case when p_platform in ('android', 'ios', 'web') then p_platform else 'android' end;
  v_validated_conv_id uuid := null;
  v_row public.user_device_sessions;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_clean_device_id is null then
    raise exception 'Device ID is required';
  end if;

  -- Never trust client-supplied active conversation without verifying membership
  if p_active_conversation_id is not null and p_is_foreground then
    if not public.is_conversation_member(p_active_conversation_id, v_uid) then
      raise exception 'Access denied: user is not a member of this conversation';
    end if;
    v_validated_conv_id := p_active_conversation_id;
  else
    v_validated_conv_id := null;
  end if;

  insert into public.user_device_sessions (
    user_id,
    device_id,
    platform,
    expo_push_token,
    active_conversation_id,
    is_foreground,
    last_seen_at
  )
  values (
    v_uid,
    v_clean_device_id,
    v_platform,
    nullif(trim(coalesce(p_expo_push_token, '')), ''),
    v_validated_conv_id,
    p_is_foreground,
    now()
  )
  on conflict (user_id, device_id) do update
  set platform = excluded.platform,
      expo_push_token = coalesce(excluded.expo_push_token, public.user_device_sessions.expo_push_token),
      active_conversation_id = excluded.active_conversation_id,
      is_foreground = excluded.is_foreground,
      last_seen_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.upsert_device_presence(text, text, uuid, boolean, text) to authenticated;

create or replace function public.clear_device_active_conversation(
  p_device_id text,
  p_is_foreground boolean default true
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean_device_id text := nullif(trim(coalesce(p_device_id, '')), '');
begin
  if v_uid is null or v_clean_device_id is null then
    return;
  end if;

  update public.user_device_sessions
  set active_conversation_id = null,
      is_foreground = p_is_foreground,
      last_seen_at = now()
  where user_id = v_uid
    and device_id = v_clean_device_id;
end;
$$;

grant execute on function public.clear_device_active_conversation(text, boolean) to authenticated;

create or replace function public.deactivate_device_session(p_device_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean_device_id text := nullif(trim(coalesce(p_device_id, '')), '');
begin
  if v_uid is null or v_clean_device_id is null then
    return;
  end if;

  update public.user_device_sessions
  set active_conversation_id = null,
      is_foreground = false,
      expo_push_token = null,
      last_seen_at = now()
  where user_id = v_uid
    and device_id = v_clean_device_id;
end;
$$;

grant execute on function public.deactivate_device_session(text) to authenticated;

-- 4. Server-side per-device push eligibility query (used by send-message-push Edge Function)
create or replace function public.get_eligible_message_push_targets(
  p_recipient_id uuid,
  p_conversation_id uuid,
  p_stale_after_seconds int default 90
)
returns table (
  device_id text,
  platform text,
  expo_push_token text,
  show_message_preview boolean
)
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_push_enabled boolean := true;
  v_messages_enabled boolean := true;
  v_show_preview boolean := false;
  v_has_device_rows boolean := false;
begin
  if not public.is_conversation_member(p_conversation_id, p_recipient_id) then
    return;
  end if;

  select
    coalesce(us.push_enabled, true),
    coalesce(us.messages, true),
    coalesce(us.show_message_preview, false)
  into v_push_enabled, v_messages_enabled, v_show_preview
  from public.user_settings us
  where us.user_id = p_recipient_id;

  if not coalesce(v_push_enabled, true) or not coalesce(v_messages_enabled, true) then
    return;
  end if;

  select exists (
    select 1 from public.user_device_sessions d
    where d.user_id = p_recipient_id
  ) into v_has_device_rows;

  if v_has_device_rows then
    return query
    select
      d.device_id,
      d.platform,
      d.expo_push_token,
      coalesce(v_show_preview, false)
    from public.user_device_sessions d
    where d.user_id = p_recipient_id
      and d.expo_push_token is not null
      and char_length(trim(d.expo_push_token)) > 0
      -- Core Smart Notification Rule evaluated per device:
      -- Suppress ONLY if this specific device is in foreground AND viewing this exact conversation AND heartbeat is fresh.
      and not (
        d.is_foreground = true
        and d.active_conversation_id = p_conversation_id
        and d.last_seen_at >= (now() - make_interval(secs => greatest(p_stale_after_seconds, 15)))
      );
  else
    -- Backward-compatible fallback if only profiles.expo_push_token is set
    return query
    select
      'legacy-profile-token'::text as device_id,
      'android'::text as platform,
      p.expo_push_token,
      coalesce(v_show_preview, false)
    from public.profiles p
    where p.id = p_recipient_id
      and p.expo_push_token is not null
      and char_length(trim(p.expo_push_token)) > 0;
  end if;
end;
$$;

revoke all on function public.get_eligible_message_push_targets(uuid, uuid, int) from public, anon, authenticated;
grant execute on function public.get_eligible_message_push_targets(uuid, uuid, int) to service_role;

notify pgrst, 'reload schema';
