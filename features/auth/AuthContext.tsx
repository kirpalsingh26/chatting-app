import AsyncStorage from '@react-native-async-storage/async-storage';
import { Session, User } from '@supabase/supabase-js';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Platform } from 'react-native';

import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { clearDeviceSessionOnSignOut } from '@/services/activeChatService';
import { signOutUser } from '@/services/authService';
import { registerForPushNotificationsAsync } from '@/services/notificationsService';
import {
  getProfileById,
  getUserSettings,
  UserSettingsRow,
} from '@/services/profileService';
import { Profile } from '@/types/domain';

const ONBOARDING_KEY = '@connect_has_seen_onboarding_v1';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  settings: UserSettingsRow | null;
  loading: boolean;
  hasSeenOnboarding: boolean;
  completeOnboarding: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  setProfileLocal: (profile: Profile) => void;
  setSettingsLocal: (settings: UserSettingsRow) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function readOnboardingFlag(): Promise<boolean> {
  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(ONBOARDING_KEY) === 'true';
    }
    const val = await AsyncStorage.getItem(ONBOARDING_KEY);
    return val === 'true';
  } catch {
    return false;
  }
}

async function writeOnboardingFlag(): Promise<void> {
  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(ONBOARDING_KEY, 'true');
      return;
    }
    await AsyncStorage.setItem(ONBOARDING_KEY, 'true');
  } catch {
    // Ignore storage write error
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [settings, setSettings] = useState<UserSettingsRow | null>(null);
  const [hasSeenOnboarding, setHasSeenOnboarding] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadUserDetails = useCallback(async (userId: string) => {
    try {
      const [prof, userSettings] = await Promise.all([
        getProfileById(userId),
        getUserSettings(userId),
      ]);
      setProfile(prof);
      setSettings(userSettings);
      if (userSettings?.push_enabled !== false) {
        registerForPushNotificationsAsync(userId).catch(() => {});
      }
    } catch {
      // Keep session; profile may still be provisioning right after signup
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    async function init() {
      const seen = await readOnboardingFlag();
      if (mounted) setHasSeenOnboarding(seen);

      if (!isSupabaseConfigured) {
        if (mounted) setLoading(false);
        return;
      }

      const { data } = await supabase.auth.getSession();
      if (!mounted) return;

      setSession(data.session ?? null);
      if (data.session?.user) {
        await loadUserDetails(data.session.user.id);
      }
      if (mounted) setLoading(false);
    }

    init();

    if (!isSupabaseConfigured) {
      return () => {
        mounted = false;
      };
    }

    const { data: sub } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (nextSession?.user) {
        await loadUserDetails(nextSession.user.id);
      } else {
        setProfile(null);
        setSettings(null);
      }
      setLoading(false);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadUserDetails]);

  const completeOnboarding = useCallback(async () => {
    await writeOnboardingFlag();
    setHasSeenOnboarding(true);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!session?.user) return;
    const prof = await getProfileById(session.user.id);
    setProfile(prof);
  }, [session?.user]);

  const refreshSettings = useCallback(async () => {
    if (!session?.user) return;
    const s = await getUserSettings(session.user.id);
    setSettings(s);
  }, [session?.user]);

  const signOut = useCallback(async () => {
    await clearDeviceSessionOnSignOut().catch(() => {});
    await signOutUser();
    setSession(null);
    setProfile(null);
    setSettings(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      settings,
      loading,
      hasSeenOnboarding,
      completeOnboarding,
      refreshProfile,
      refreshSettings,
      setProfileLocal: setProfile,
      setSettingsLocal: setSettings,
      signOut,
    }),
    [
      session,
      profile,
      settings,
      loading,
      hasSeenOnboarding,
      completeOnboarding,
      refreshProfile,
      refreshSettings,
      signOut,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
