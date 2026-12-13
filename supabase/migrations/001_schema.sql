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
