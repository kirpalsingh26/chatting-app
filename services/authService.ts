import * as Linking from 'expo-linking';

import { assertSupabaseConfigured, supabase } from '@/lib/supabase';
import { PickedImageAsset, uploadAvatar } from '@/services/storageService';
import { normalizeUsername } from '@/utils/validation';

export interface RegisterPayload {
  fullName: string;
  username: string;
  email: string;
  password: string;
  avatarAsset?: PickedImageAsset | null;
}

function throwAuthRpcError(error: { message: string }): never {
  if (
    error.message.includes('schema cache') ||
    error.message.includes('is_username_available') ||
    error.message.includes('resolve_login_email')
  ) {
    throw new Error(
      'Database setup is incomplete: run supabase/setup_all.sql in your Supabase SQL Editor to create the tables and RPC functions.'
    );
  }
  throw new Error(error.message);
}

export async function checkUsernameAvailable(username: string): Promise<boolean> {
  assertSupabaseConfigured();
  const clean = normalizeUsername(username);
  if (!clean || clean.length < 3) return false;

  const { data, error } = await supabase.rpc('is_username_available', {
    p_username: clean,
  });

  if (error) throwAuthRpcError(error);
  return Boolean(data);
}

export async function registerUser(payload: RegisterPayload) {
  assertSupabaseConfigured();
  const cleanUsername = normalizeUsername(payload.username);
  const cleanEmail = payload.email.trim().toLowerCase();
  const cleanName = payload.fullName.trim();

  const available = await checkUsernameAvailable(cleanUsername);
  if (!available) {
    throw new Error('That username is already taken. Please choose another.');
  }

  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail,
    password: payload.password,
    options: {
      data: {
        username: cleanUsername,
        full_name: cleanName,
      },
    },
  });

  if (error) {
    throw new Error(error.message);
  }

  if (data.user && data.session && payload.avatarAsset) {
    try {
      const avatarUrl = await uploadAvatar(data.user.id, payload.avatarAsset);
      await supabase
        .from('profiles')
        .update({ avatar_url: avatarUrl })
        .eq('id', data.user.id);
    } catch {
      // Account was created cleanly; profile photo can be retried from Edit Profile.
    }
  }

  return data;
}

export async function loginWithEmailOrUsername(identifier: string, password: string) {
  assertSupabaseConfigured();
  const trimmed = identifier.trim();
  if (!trimmed) {
    throw new Error('Please enter your email address or username.');
  }

  let resolvedEmail = trimmed.toLowerCase();

  if (!trimmed.includes('@') || trimmed.startsWith('@')) {
    const { data, error } = await supabase.rpc('resolve_login_email', {
      p_identifier: trimmed,
    });
    if (error) throwAuthRpcError(error);
    if (!data) {
      throw new Error('No account found with that username.');
    }
    resolvedEmail = String(data).toLowerCase();
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: resolvedEmail,
    password,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data;
}

export async function sendPasswordResetEmail(email: string): Promise<void> {
  assertSupabaseConfigured();
  const redirectTo = Linking.createURL('/(auth)/login', { scheme: 'connect' });
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo,
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function signOutUser(): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw new Error(error.message);
  }
}
