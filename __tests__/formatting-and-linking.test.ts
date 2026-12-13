/// <reference types="jest" />
jest.mock('expo-linking', () => ({
  createURL: (path: string, opts?: { scheme?: string }) =>
    `${opts?.scheme ?? 'connect'}://${path.replace(/^\//, '')}`,
  parse: (url: string) => {
    const [, rest = ''] = url.split('://');
    const [hostname, ...segments] = rest.split('/').filter(Boolean);
    return {
      hostname,
      path: segments.length > 0 ? `${hostname}/${segments.join('/')}` : hostname,
    };
  },
}));

import { buildProfileLink, extractUsernameFromProfileLink } from '@/lib/linking';
import {
  formatDateSeparator,
  getInitials,
  isSameDay,
  normalizeError,
} from '@/utils/formatting';

describe('Profile linking and formatting', () => {
  test('builds and parses Connect profile deep links', () => {
    const url = buildProfileLink('@Kirpal123');
    expect(url).toBe('connect://profile/kirpal123');
    expect(extractUsernameFromProfileLink(url)).toBe('kirpal123');
    expect(extractUsernameFromProfileLink('@alex_99')).toBe('alex_99');
    expect(extractUsernameFromProfileLink('   ')).toBeNull();
  });

  test('generates initials and date comparisons accurately', () => {
    expect(getInitials('Kirpal Singh')).toBe('KS');
    expect(getInitials('Alex')).toBe('AL');
    expect(getInitials('')).toBe('?');

    const todayIso = new Date().toISOString();
    expect(formatDateSeparator(todayIso)).toBe('Today');
    expect(isSameDay(todayIso, new Date().toISOString())).toBe(true);
    expect(isSameDay('2025-01-01T10:00:00Z', '2025-01-02T10:00:00Z')).toBe(false);
  });

  test('normalizes network and auth errors cleanly', () => {
    expect(normalizeError(new Error('Network request failed'))).toMatch(/internet connection/);
    expect(normalizeError(new Error('Invalid login credentials'))).toMatch(/Incorrect email\/username/);
    expect(normalizeError(null, 'Fallback')).toBe('Fallback');
  });
});
