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
