import { assertSupabaseConfigured, supabase } from '@/lib/supabase';
import { PickedImageAsset, uploadAvatar } from '@/services/storageService';
import {
  NotificationPreferences,
  PrivacyPreferences,
  Profile,
} from '@/types/domain';
import { normalizeUsername } from '@/utils/validation';

export type UserSettingsRow = NotificationPreferences &
  PrivacyPreferences & {
    user_id: string;
    updated_at: string;
  };

export async function getProfileById(userId: string): Promise<Profile | null> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return (data as Profile | null) ?? null;
}

export async function getProfileByUsername(username: string): Promise<Profile | null> {
  assertSupabaseConfigured();
  const clean = normalizeUsername(username);
  if (!clean) return null;

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('username', clean)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return (data as Profile | null) ?? null;
}

export async function updateMyProfile(
  userId: string,
  updates: {
    fullName: string;
    username: string;
    bio: string;
    avatarAsset?: PickedImageAsset | null;
    removeAvatar?: boolean;
  }
): Promise<Profile> {
  assertSupabaseConfigured();
  const cleanUsername = normalizeUsername(updates.username);

  let avatarPatch: { avatar_url?: string | null } = {};
  if (updates.removeAvatar) {
    avatarPatch = { avatar_url: null };
  } else if (updates.avatarAsset) {
    const avatarUrl = await uploadAvatar(userId, updates.avatarAsset);
    avatarPatch = { avatar_url: avatarUrl };
  }

  const { data, error } = await supabase
    .from('profiles')
    .update({
      full_name: updates.fullName.trim(),
      username: cleanUsername,
      bio: updates.bio.trim(),
      ...avatarPatch,
    })
    .eq('id', userId)
    .select('*')
    .single();

  if (error) {
    if (error.message.toLowerCase().includes('unique') || error.code === '23505') {
      throw new Error('That username is already taken.');
    }
    throw new Error(error.message);
  }

  return data as Profile;
}

export async function getFriendCount(userId: string): Promise<number> {
  assertSupabaseConfigured();
  const { count, error } = await supabase
    .from('friendships')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId);

  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function getUserSettings(userId: string): Promise<UserSettingsRow | null> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('user_settings')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return (data as UserSettingsRow | null) ?? null;
}

export async function updateUserSettings(
  userId: string,
  patch: Partial<NotificationPreferences & PrivacyPreferences>
): Promise<UserSettingsRow> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('user_settings')
    .upsert({ user_id: userId, ...patch }, { onConflict: 'user_id' })
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as UserSettingsRow;
}

export async function saveExpoPushToken(userId: string, token: string | null): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase
    .from('profiles')
    .update({ expo_push_token: token })
    .eq('id', userId);

  if (error) throw new Error(error.message);
}
