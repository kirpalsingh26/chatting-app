-- ============================================================================
-- Connect: Core PostgreSQL Schema (001_schema.sql)
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  full_name text not null,
  email text not null,
  avatar_url text,
  bio text default '',
  expo_push_token text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint username_format check (username ~ '^[a-z0-9_]{3,20}$'),
  constraint full_name_length check (char_length(trim(full_name)) between 2 and 60),
  constraint bio_length check (bio is null or char_length(bio) <= 240)
);

create unique index if not exists idx_profiles_username_lower on public.profiles (lower(username));
create index if not exists idx_profiles_full_name_lower on public.profiles (lower(full_name));

-- 2. User Settings (notifications & privacy preferences)
create table if not exists public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  push_enabled boolean not null default true,
  friend_requests boolean not null default true,
  friend_accepted boolean not null default true,
  messages boolean not null default true,
  show_message_preview boolean not null default false,
  searchable_by_username boolean not null default true,
  searchable_by_name boolean not null default true,
  show_online_status boolean not null default true,
  send_read_receipts boolean not null default true,
  updated_at timestamptz not null default now()
);

-- 3. Blocked Users
create table if not exists public.blocked_users (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint no_self_block check (blocker_id <> blocked_id),
  constraint unique_block_pair unique (blocker_id, blocked_id)
);

create index if not exists idx_blocked_users_blocker on public.blocked_users (blocker_id);
create index if not exists idx_blocked_users_blocked on public.blocked_users (blocked_id);

-- 4. Friend Requests
create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint no_self_request check (sender_id <> receiver_id),
  constraint valid_request_status check (status in ('pending', 'accepted', 'rejected', 'cancelled'))
);

-- Prevent duplicate pending requests in either direction
create unique index if not exists idx_unique_pending_friend_request
  on public.friend_requests (least(sender_id, receiver_id), greatest(sender_id, receiver_id))
  where (status = 'pending');

create index if not exists idx_friend_requests_receiver_status on public.friend_requests (receiver_id, status);
create index if not exists idx_friend_requests_sender_status on public.friend_requests (sender_id, status);

-- 5. Friendships (symmetric pair rows for clean querying & RLS)
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  friend_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint no_self_friendship check (user_id <> friend_id),
  constraint unique_friendship_pair unique (user_id, friend_id)
);

create index if not exists idx_friendships_user_id on public.friendships (user_id);
create index if not exists idx_friendships_friend_id on public.friendships (friend_id);

-- 6. Conversations
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_conversations_updated_at on public.conversations (updated_at desc);

-- 7. Conversation Members
create table if not exists public.conversation_members (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  constraint unique_conversation_member unique (conversation_id, user_id)
);

create index if not exists idx_conversation_members_user on public.conversation_members (user_id);
create index if not exists idx_conversation_members_conv on public.conversation_members (conversation_id);

-- 8. Messages
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  content text,
  message_type text not null default 'text',
  media_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  delivered_at timestamptz,
  read_at timestamptz,
  deleted_at timestamptz,
  constraint valid_message_type check (message_type in ('text', 'image')),
  constraint message_payload_present check (
    deleted_at is not null
    or (message_type = 'text' and content is not null and char_length(trim(content)) > 0)
    or (message_type = 'image' and media_url is not null and char_length(trim(media_url)) > 0)
  ),
  constraint message_content_max_len check (content is null or char_length(content) <= 4000)
);

create index if not exists idx_messages_conversation_created
  on public.messages (conversation_id, created_at desc);
create index if not exists idx_messages_unread
  on public.messages (conversation_id, sender_id, read_at)
  where (read_at is null and deleted_at is null);

-- 9. Notifications
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  type text not null,
  reference_id uuid,
  is_read boolean not null default false,
  created_at timestamptz not null default now(),
  constraint valid_notification_type check (
    type in ('friend_request', 'friend_accepted', 'new_message', 'security_alert')
  )
);

create index if not exists idx_notifications_user_created
  on public.notifications (user_id, created_at desc);
create index if not exists idx_notifications_user_unread
  on public.notifications (user_id, is_read)
  where (is_read = false);

-- Updated_at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_user_settings_updated_at on public.user_settings;
create trigger trg_user_settings_updated_at
  before update on public.user_settings
  for each row execute function public.set_updated_at();

drop trigger if exists trg_friend_requests_updated_at on public.friend_requests;
create trigger trg_friend_requests_updated_at
  before update on public.friend_requests
  for each row execute function public.set_updated_at();

drop trigger if exists trg_messages_updated_at on public.messages;
create trigger trg_messages_updated_at
  before update on public.messages
  for each row execute function public.set_updated_at();
-- ============================================================================
-- Connect: Security, RLS Policies, Triggers & Atomic RPCs (002_rls_and_functions.sql)
-- ============================================================================

-- Helper: check conversation membership without RLS recursion
create or replace function public.is_conversation_member(p_conversation_id uuid, p_user_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.conversation_members cm
    where cm.conversation_id = p_conversation_id
      and cm.user_id = p_user_id
  );
$$;

-- Helper: check if two users have blocked each other
create or replace function public.is_blocked_between(p_user_a uuid, p_user_b uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.blocked_users b
    where (b.blocker_id = p_user_a and b.blocked_id = p_user_b)
       or (b.blocker_id = p_user_b and b.blocked_id = p_user_a)
  );
$$;

-- Helper: verify sender is in the conversation AND is currently accepted friends with the peer
create or replace function public.can_send_message(p_conversation_id uuid, p_sender_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.conversation_members cm_self
    join public.conversation_members cm_peer
      on cm_peer.conversation_id = cm_self.conversation_id
     and cm_peer.user_id <> cm_self.user_id
    join public.friendships f
      on f.user_id = cm_self.user_id
     and f.friend_id = cm_peer.user_id
    where cm_self.conversation_id = p_conversation_id
      and cm_self.user_id = p_sender_id
      and not public.is_blocked_between(cm_self.user_id, cm_peer.user_id)
  );
$$;

-- Helper: find or create 1-to-1 conversation between two friends
create or replace function public.ensure_one_to_one_conversation(p_user_a uuid, p_user_b uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conv_id uuid;
begin
  select cm1.conversation_id into v_conv_id
  from public.conversation_members cm1
  join public.conversation_members cm2
    on cm1.conversation_id = cm2.conversation_id
  where cm1.user_id = p_user_a
    and cm2.user_id = p_user_b
  limit 1;

  if v_conv_id is null then
    insert into public.conversations default values
    returning id into v_conv_id;

    insert into public.conversation_members (conversation_id, user_id)
    values (v_conv_id, p_user_a), (v_conv_id, p_user_b)
    on conflict (conversation_id, user_id) do nothing;
  end if;

  return v_conv_id;
end;
$$;

-- ============================================================================
-- Auth & Profile Provisioning
-- ============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_username text;
  v_full_name text;
begin
  v_username := lower(coalesce(new.raw_user_meta_data ->> 'username', 'user_' || substr(new.id::text, 1, 8)));
  v_full_name := coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), 'Connect User');

  insert into public.profiles (id, username, full_name, email, avatar_url)
  values (
    new.id,
    v_username,
    v_full_name,
    coalesce(new.email, ''),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Check username availability safely without exposing user table rows
create or replace function public.is_username_available(p_username text)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select not exists (
    select 1 from public.profiles where lower(username) = lower(trim(replace(p_username, '@', '')))
  );
$$;

grant execute on function public.is_username_available(text) to anon, authenticated;

-- Resolve email from username for "Login with email or username"
create or replace function public.resolve_login_email(p_identifier text)
returns text
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_clean text := lower(trim(replace(p_identifier, '@', '')));
  v_email text;
begin
  if position('@' in trim(p_identifier)) > 1 then
    return lower(trim(p_identifier));
  end if;

  select email into v_email
  from public.profiles
  where lower(username) = v_clean
  limit 1;

  return v_email;
end;
$$;

grant execute on function public.resolve_login_email(text) to anon, authenticated;

-- ============================================================================
-- Friend Request & Relationship RPCs
-- ============================================================================

create or replace function public.send_friend_request(p_receiver_id uuid)
returns public.friend_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sender_id uuid := auth.uid();
  v_req public.friend_requests;
begin
  if v_sender_id is null then
    raise exception 'Authentication required';
  end if;

  if p_receiver_id = v_sender_id then
    raise exception 'You cannot send a friend request to yourself';
  end if;

  if not exists (select 1 from public.profiles where id = p_receiver_id) then
    raise exception 'User not found';
  end if;

  if public.is_blocked_between(v_sender_id, p_receiver_id) then
    raise exception 'Unable to send friend request to this user';
  end if;

  if exists (
    select 1 from public.friendships
    where user_id = v_sender_id and friend_id = p_receiver_id
  ) then
    raise exception 'You are already friends with this user';
  end if;

  if exists (
    select 1 from public.friend_requests
    where sender_id = v_sender_id and receiver_id = p_receiver_id and status = 'pending'
  ) then
    raise exception 'Friend request already sent';
  end if;

  if exists (
    select 1 from public.friend_requests
    where sender_id = p_receiver_id and receiver_id = v_sender_id and status = 'pending'
  ) then
    raise exception 'This user has already sent you a friend request';
  end if;

  insert into public.friend_requests (sender_id, receiver_id, status)
  values (v_sender_id, p_receiver_id, 'pending')
  returning * into v_req;

  insert into public.notifications (user_id, actor_id, type, reference_id)
  values (p_receiver_id, v_sender_id, 'friend_request', v_req.id);

  return v_req;
end;
$$;

grant execute on function public.send_friend_request(uuid) to authenticated;

create or replace function public.respond_friend_request(p_request_id uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_req public.friend_requests;
  v_conv_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_action not in ('accept', 'reject') then
    raise exception 'Invalid action';
  end if;

  select * into v_req
  from public.friend_requests
  where id = p_request_id
  for update;

  if v_req.id is null then
    raise exception 'Friend request not found';
  end if;

  if v_req.receiver_id <> v_uid then
    raise exception 'Only the recipient can respond to this request';
  end if;

  if v_req.status <> 'pending' then
    raise exception 'This friend request has already been processed';
  end if;

  if p_action = 'reject' then
    update public.friend_requests
    set status = 'rejected'
    where id = p_request_id;

    return jsonb_build_object('status', 'rejected', 'conversation_id', null);
  end if;

  if public.is_blocked_between(v_req.sender_id, v_req.receiver_id) then
    raise exception 'Cannot accept request because a block exists';
  end if;

  update public.friend_requests
  set status = 'accepted'
  where id = p_request_id;

  insert into public.friendships (user_id, friend_id)
  values (v_req.sender_id, v_req.receiver_id),
         (v_req.receiver_id, v_req.sender_id)
  on conflict (user_id, friend_id) do nothing;

  v_conv_id := public.ensure_one_to_one_conversation(v_req.sender_id, v_req.receiver_id);

  insert into public.notifications (user_id, actor_id, type, reference_id)
  values (v_req.sender_id, v_uid, 'friend_accepted', v_conv_id);

  return jsonb_build_object('status', 'accepted', 'conversation_id', v_conv_id);
end;
$$;

grant execute on function public.respond_friend_request(uuid, text) to authenticated;

create or replace function public.cancel_friend_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_req public.friend_requests;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_req
  from public.friend_requests
  where id = p_request_id
  for update;

  if v_req.id is null then
    raise exception 'Friend request not found';
  end if;

  if v_req.sender_id <> v_uid then
    raise exception 'Only the sender can cancel this request';
  end if;

  if v_req.status <> 'pending' then
    raise exception 'Only pending requests can be cancelled';
  end if;

  update public.friend_requests
  set status = 'cancelled'
  where id = p_request_id;
end;
$$;

grant execute on function public.cancel_friend_request(uuid) to authenticated;

create or replace function public.remove_friend(p_friend_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  delete from public.friendships
  where (user_id = v_uid and friend_id = p_friend_id)
     or (user_id = p_friend_id and friend_id = v_uid);
end;
$$;

grant execute on function public.remove_friend(uuid) to authenticated;

create or replace function public.block_user(p_target_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_target_id = v_uid then
    raise exception 'You cannot block yourself';
  end if;

  insert into public.blocked_users (blocker_id, blocked_id)
  values (v_uid, p_target_id)
  on conflict (blocker_id, blocked_id) do nothing;

  delete from public.friendships
  where (user_id = v_uid and friend_id = p_target_id)
     or (user_id = p_target_id and friend_id = v_uid);

  update public.friend_requests
  set status = 'cancelled'
  where status = 'pending'
    and ((sender_id = v_uid and receiver_id = p_target_id)
      or (sender_id = p_target_id and receiver_id = v_uid));
end;
$$;

grant execute on function public.block_user(uuid) to authenticated;

create or replace function public.unblock_user(p_target_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  delete from public.blocked_users
  where blocker_id = v_uid and blocked_id = p_target_id;
end;
$$;

grant execute on function public.unblock_user(uuid) to authenticated;

-- ============================================================================
-- Messaging RPCs & Triggers
-- ============================================================================

create or replace function public.get_or_create_conversation(p_friend_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1 from public.friendships
    where user_id = v_uid and friend_id = p_friend_id
  ) then
    raise exception 'You can only message accepted friends';
  end if;

  if public.is_blocked_between(v_uid, p_friend_id) then
    raise exception 'Messaging is unavailable for this user';
  end if;

  return public.ensure_one_to_one_conversation(v_uid, p_friend_id);
end;
$$;

grant execute on function public.get_or_create_conversation(uuid) to authenticated;

create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_send_receipts boolean := true;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_conversation_member(p_conversation_id, v_uid) then
    raise exception 'Access denied';
  end if;

  select coalesce(send_read_receipts, true) into v_send_receipts
  from public.user_settings
  where user_id = v_uid;

  update public.messages
  set delivered_at = coalesce(delivered_at, now()),
      read_at = case when v_send_receipts then coalesce(read_at, now()) else read_at end
  where conversation_id = p_conversation_id
    and sender_id <> v_uid
    and deleted_at is null
    and (delivered_at is null or (v_send_receipts and read_at is null));

  update public.notifications
  set is_read = true
  where user_id = v_uid
    and type = 'new_message'
    and reference_id = p_conversation_id
    and is_read = false;
end;
$$;

grant execute on function public.mark_conversation_read(uuid) to authenticated;

create or replace function public.mark_messages_delivered(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_conversation_member(p_conversation_id, v_uid) then
    raise exception 'Access denied';
  end if;

  update public.messages
  set delivered_at = now()
  where conversation_id = p_conversation_id
    and sender_id <> v_uid
    and delivered_at is null
    and deleted_at is null;
end;
$$;

grant execute on function public.mark_messages_delivered(uuid) to authenticated;

create or replace function public.search_discover_users(p_query text, p_limit int default 25)
returns setof public.profiles
language sql
security definer
stable
set search_path = public
as $$
  with clean as (
    select lower(trim(replace(coalesce(p_query, ''), '@', ''))) as q
  )
  select p.*
  from public.profiles p
  left join public.user_settings us on us.user_id = p.id
  cross join clean
  where p.id <> auth.uid()
    and not public.is_blocked_between(auth.uid(), p.id)
    and (
      clean.q = ''
      or (coalesce(us.searchable_by_username, true) and p.username ilike '%' || clean.q || '%')
      or (coalesce(us.searchable_by_name, true) and lower(p.full_name) like '%' || clean.q || '%')
    )
  order by
    case when clean.q <> '' and p.username = clean.q then 0 else 1 end,
    p.created_at desc
  limit least(greatest(p_limit, 1), 50);
$$;

grant execute on function public.search_discover_users(text, int) to authenticated;

create or replace function public.delete_message(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_updated int;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  update public.messages
  set deleted_at = now(),
      content = null,
      media_url = null
  where id = p_message_id
    and sender_id = v_uid
    and deleted_at is null;

  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    raise exception 'Message not found or unauthorized';
  end if;
end;
$$;

grant execute on function public.delete_message(uuid) to authenticated;

-- Trigger on message insert: bump conversation updated_at & notify peer
create or replace function public.handle_message_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_peer_id uuid;
begin
  update public.conversations
  set updated_at = new.created_at
  where id = new.conversation_id;

  select user_id into v_peer_id
  from public.conversation_members
  where conversation_id = new.conversation_id
    and user_id <> new.sender_id
  limit 1;

  if v_peer_id is not null then
    insert into public.notifications (user_id, actor_id, type, reference_id)
    values (v_peer_id, new.sender_id, 'new_message', new.conversation_id);
  end if;

  return new;
end;
$$;

drop trigger if exists trg_message_insert on public.messages;
create trigger trg_message_insert
  after insert on public.messages
  for each row execute function public.handle_message_insert();

-- ============================================================================
-- Enable Row Level Security & Policies
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.blocked_users enable row level security;
alter table public.friend_requests enable row level security;
alter table public.friendships enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;

-- Profiles
drop policy if exists "profiles_select_visible" on public.profiles;
create policy "profiles_select_visible"
  on public.profiles for select
  to authenticated
  using (
    auth.uid() = id
    or not exists (
      select 1 from public.blocked_users b
      where b.blocker_id = profiles.id and b.blocked_id = auth.uid()
    )
  );

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- User Settings
drop policy if exists "settings_select_own" on public.user_settings;
create policy "settings_select_own"
  on public.user_settings for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "settings_insert_own" on public.user_settings;
create policy "settings_insert_own"
  on public.user_settings for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "settings_update_own" on public.user_settings;
create policy "settings_update_own"
  on public.user_settings for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Blocked Users
drop policy if exists "blocked_select_own" on public.blocked_users;
create policy "blocked_select_own"
  on public.blocked_users for select
  to authenticated
  using (auth.uid() = blocker_id);

-- Friend Requests (reads only; mutations via validated RPCs)
drop policy if exists "friend_requests_select_participants" on public.friend_requests;
create policy "friend_requests_select_participants"
  on public.friend_requests for select
  to authenticated
  using (auth.uid() = sender_id or auth.uid() = receiver_id);

-- Friendships (reads only; mutations via validated RPCs)
drop policy if exists "friendships_select_participants" on public.friendships;
create policy "friendships_select_participants"
  on public.friendships for select
  to authenticated
  using (auth.uid() = user_id or auth.uid() = friend_id);

-- Conversations
drop policy if exists "conversations_select_members" on public.conversations;
create policy "conversations_select_members"
  on public.conversations for select
  to authenticated
  using (public.is_conversation_member(id, auth.uid()));

-- Conversation Members
drop policy if exists "conversation_members_select_members" on public.conversation_members;
create policy "conversation_members_select_members"
  on public.conversation_members for select
  to authenticated
  using (public.is_conversation_member(conversation_id, auth.uid()));

-- Messages
drop policy if exists "messages_select_members" on public.messages;
create policy "messages_select_members"
  on public.messages for select
  to authenticated
  using (public.is_conversation_member(conversation_id, auth.uid()));

drop policy if exists "messages_insert_friends_only" on public.messages;
create policy "messages_insert_friends_only"
  on public.messages for insert
  to authenticated
  with check (
    auth.uid() = sender_id
    and public.can_send_message(conversation_id, auth.uid())
  );

-- Notifications
drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own"
  on public.notifications for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "notifications_update_own" on public.notifications;
create policy "notifications_update_own"
  on public.notifications for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

notify pgrst, 'reload schema';
-- ============================================================================
-- Connect: Storage Buckets, Policies & Realtime Publication (003_storage_and_realtime.sql)
-- ============================================================================

-- 1. Storage Buckets (5 MB limit, image MIME types only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  5242880,
  array['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-media',
  'chat-media',
  false,
  5242880,
  array['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Avatar Policies (stored at <user_id>/<filename>)
drop policy if exists "avatars_public_read" on storage.objects;
create policy "avatars_public_read"
  on storage.objects for select
  to public
  using (bucket_id = 'avatars');

drop policy if exists "avatars_owner_insert" on storage.objects;
create policy "avatars_owner_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars_owner_update" on storage.objects;
create policy "avatars_owner_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars_owner_delete" on storage.objects;
create policy "avatars_owner_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Chat Media Policies (stored at <conversation_id>/<sender_id>/<filename>)
drop policy if exists "chat_media_member_read" on storage.objects;
create policy "chat_media_member_read"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'chat-media'
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then public.is_conversation_member(((storage.foldername(name))[1])::uuid, auth.uid())
      else false
    end
  );

drop policy if exists "chat_media_friend_insert" on storage.objects;
create policy "chat_media_friend_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'chat-media'
    and (storage.foldername(name))[2] = auth.uid()::text
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then public.can_send_message(((storage.foldername(name))[1])::uuid, auth.uid())
      else false
    end
  );

-- 2. Enable Realtime for core tables
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversations'
  ) then
    alter publication supabase_realtime add table public.conversations;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'friend_requests'
  ) then
    alter publication supabase_realtime add table public.friend_requests;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'friendships'
  ) then
    alter publication supabase_realtime add table public.friendships;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;

notify pgrst, 'reload schema';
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
