# Connect — Supabase Backend Setup

## 1. Create a Supabase Project
1. Create a project at https://supabase.com.
2. Copy `.env.example` to `.env` in the project root and set:
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY`
   - Never put `service_role` keys in `.env` or any mobile client code.

## 2. Apply SQL Migrations
Option A (Fastest): Open the **SQL Editor** in your Supabase Dashboard, paste the entire contents of `supabase/setup_all.sql`, and click **Run**.

Option B: Run the migration files in order (or via `supabase db push`):
1. `supabase/migrations/001_schema.sql` — Tables, constraints, indexes, and `updated_at` triggers.
2. `supabase/migrations/002_rls_and_functions.sql` — Row Level Security policies, auth user provisioning trigger, friend request & friendship RPCs, blocking RPCs, and friend-only messaging guards.
3. `supabase/migrations/003_storage_and_realtime.sql` — `avatars` and `chat-media` storage buckets with 5 MB image-only policies and `supabase_realtime` publication setup.
4. `supabase/migrations/004_smart_message_notifications.sql` — Per-device active conversation tracking (`user_device_sessions`), push delivery deduplication logs, and server-side eligibility RPCs.

## 3. Auth Configuration
In **Authentication -> Providers -> Email**:
- Enable Email/Password authentication.
- Set `connect://` as an allowed Redirect URL for password reset links.

## 4. Smart Push Notifications Edge Function (Optional Remote Push)
Deploy the Edge Function for background/terminated Android & iOS push notifications:
```bash
supabase functions deploy send-message-push
```
Optionally add a Supabase Database Webhook on `public.messages` (`INSERT`) pointing to `send-message-push` (or let the mobile client invoke it non-blockingly after saving each message).
