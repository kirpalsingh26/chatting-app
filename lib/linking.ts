import * as Linking from 'expo-linking';

import { normalizeUsername } from '@/utils/validation';

export function buildProfileLink(username: string): string {
  const clean = normalizeUsername(username);
  return Linking.createURL(`/profile/${clean}`, { scheme: 'connect' });
}

export function extractUsernameFromProfileLink(urlOrUsername: string): string | null {
  const trimmed = urlOrUsername.trim();
  if (!trimmed) return null;

  if (!trimmed.includes('://') && !trimmed.includes('/')) {
    return normalizeUsername(trimmed);
  }

  try {
    const parsed = Linking.parse(trimmed);
    const segments = (parsed.path ?? '').split('/').filter(Boolean);
    if (segments.length >= 2 && segments[0] === 'profile') {
      return normalizeUsername(segments[1]);
    }
    if (segments.length === 1 && parsed.hostname === 'profile') {
      return normalizeUsername(segments[0]);
    }
  } catch {
    return null;
  }
  return null;
}
