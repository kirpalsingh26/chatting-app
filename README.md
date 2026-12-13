# Connect

**Connect** is a real-time social messaging mobile application built with React Native, Expo (SDK 58), TypeScript, Expo Router, and Supabase. It combines clean, light-theme messaging with a friend-request-only social connection model.

## Key Features
- **Light-Theme Design System**: Clean `#FFFFFF` / `#F7F8FC` / `#6C63FF` palette with Inter typography (`@expo-google-fonts/inter`), Reanimated springs, pulsing online indicators, three-dot typing indicators, skeletons, and haptic feedback.
- **Authentication & Onboarding**: Animated splash, onboarding slides, registration with live `@username` availability checking and optional avatar upload, email-or-username login, password reset, and persistent sessions.
- **Profiles & Sharing**: Unique `@username` profiles, profile editing, public profile view, deep-link sharing (`connect://profile/<username>`), and scannable QR codes.
- **Friend-Request Security**: Users can search by name or username and send/accept/reject/cancel friend requests, remove friends, or block users. Messaging is strictly enforced server-side via PostgreSQL RLS and RPCs so only accepted friends can chat.
- **Real-Time Messaging**: Instant text and private image messaging, optimistic sending with retry, sent/delivered/read receipts, typing indicators (Supabase Realtime Broadcast), online presence (Supabase Realtime Presence), emoji bar, message deletion, and cursor pagination.
- **Notifications & Privacy**: In-app notifications screen, Expo push notifications support, granular notification preferences, and privacy controls (searchability, online status, read receipts, and blocked users management).

## Project Structure
- `app/` — Expo Router screens (auth, 5-tab navigation, chat, profiles, QR share, notifications, settings)
- `components/` — Light-theme UI primitives, Reanimated animations, chat bubbles, emoji bar, relationship buttons
- `features/` — `AuthContext` and global `AppDataContext` (Realtime presence & live badges)
- `services/` — Supabase API modules (`authService`, `profileService`, `friendsService`, `chatService`, `notificationsService`, `storageService`)
- `supabase/migrations/` — PostgreSQL schema, RLS policies, atomic RPCs, triggers, storage buckets, and Realtime setup
- `constants/`, `hooks/`, `lib/`, `types/`, `utils/`, `__tests__/`

## Setup

### 1. Environment Variables
Copy `.env.example` to `.env` and fill in your Supabase project credentials:
```bash
cp .env.example .env
```
Required variables:
- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`
- `EXPO_PUBLIC_EAS_PROJECT_ID` (optional, for remote Expo Push Notifications)

> Never place your Supabase `service_role` key in `.env` or any mobile client code.

### 2. Supabase Database & Storage Setup
Run the SQL migrations in your Supabase SQL Editor in order:
1. `supabase/migrations/001_schema.sql`
2. `supabase/migrations/002_rls_and_functions.sql`
3. `supabase/migrations/003_storage_and_realtime.sql`

### 3. Run & Verify
```bash
npm start
npm run ios
npm run android
npm run typecheck
npm test
```
