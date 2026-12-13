import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppStateStatus, Platform } from 'react-native';

import { isSupabaseConfigured, supabase } from '@/lib/supabase';

const DEVICE_ID_STORAGE_KEY = '@connect_device_session_id_v1';
const HEARTBEAT_INTERVAL_MS = 30_000;

interface ActiveChatState {
  userId: string | null;
  deviceId: string | null;
  activeConversationId: string | null;
  isForeground: boolean;
  expoPushToken: string | null;
}

const state: ActiveChatState = {
  userId: null,
  deviceId: null,
  activeConversationId: null,
  isForeground: true,
  expoPushToken: null,
};

let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
let deviceIdPromise: Promise<string> | null = null;

function generateDeviceId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const rand2 = Math.random().toString(36).slice(2, 10);
  return `${Platform.OS}-${Date.now().toString(36)}-${rand}${rand2}`;
}

export async function getOrCreateDeviceId(): Promise<string> {
  if (state.deviceId) return state.deviceId;
  if (deviceIdPromise) return deviceIdPromise;

  deviceIdPromise = (async () => {
    try {
      let existing: string | null = null;
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
      } else {
        existing = await AsyncStorage.getItem(DEVICE_ID_STORAGE_KEY);
      }

      if (existing && existing.trim()) {
        state.deviceId = existing;
        return existing;
      }

      const created = generateDeviceId();
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
      } else {
        await AsyncStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
      }
      state.deviceId = created;
      return created;
    } catch {
      const fallback = generateDeviceId();
      state.deviceId = fallback;
      return fallback;
    } finally {
      deviceIdPromise = null;
    }
  })();

  return deviceIdPromise;
}

/**
 * Synchronous check used by Expo's foreground notification handler and Realtime listeners
 * to suppress notifications for the conversation the user is currently viewing.
 */
export function isActivelyViewingConversation(
  conversationId: string | null | undefined
): boolean {
  if (!conversationId) return false;
  return state.isForeground && state.activeConversationId === conversationId;
}

export function getLocalActiveConversationId(): string | null {
  return state.isForeground ? state.activeConversationId : null;
}

export function hasRegisteredPushToken(): boolean {
  return Boolean(state.expoPushToken);
}

function stopHeartbeat() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

function startHeartbeat() {
  stopHeartbeat();
  if (!state.userId || !state.isForeground || !state.activeConversationId) {
    return;
  }
  heartbeatTimer = setInterval(() => {
    syncPresenceToBackend().catch(() => {});
  }, HEARTBEAT_INTERVAL_MS);
}

export async function syncPresenceToBackend(): Promise<void> {
  if (!isSupabaseConfigured || !state.userId) return;

  const deviceId = await getOrCreateDeviceId();
  const effectiveConversationId = state.isForeground
    ? state.activeConversationId
    : null;

  const { error } = await supabase.rpc('upsert_device_presence', {
    p_device_id: deviceId,
    p_platform: Platform.OS === 'ios' || Platform.OS === 'web' ? Platform.OS : 'android',
    p_active_conversation_id: effectiveConversationId,
    p_is_foreground: state.isForeground,
    p_expo_push_token: state.expoPushToken,
  });

  if (error) {
    // Non-fatal: e.g., temporary offline state; next sync/reconnect will update.
  }
}

export async function initializeDevicePresence(
  userId: string,
  appStateStatus: AppStateStatus = 'active'
): Promise<void> {
  state.userId = userId;
  state.isForeground = appStateStatus === 'active';
  await getOrCreateDeviceId();
  await syncPresenceToBackend();
  if (state.isForeground && state.activeConversationId) {
    startHeartbeat();
  }
}

export async function setDevicePushToken(token: string | null): Promise<void> {
  state.expoPushToken = token;
  if (state.userId) {
    await syncPresenceToBackend();
  }
}

export async function enterActiveConversation(conversationId: string): Promise<void> {
  state.activeConversationId = conversationId;
  if (state.isForeground && state.userId) {
    startHeartbeat();
    await syncPresenceToBackend();
  }
}

export async function leaveActiveConversation(conversationId?: string): Promise<void> {
  if (conversationId && state.activeConversationId !== conversationId) {
    return;
  }
  state.activeConversationId = null;
  stopHeartbeat();

  if (!isSupabaseConfigured || !state.userId) return;
  const deviceId = await getOrCreateDeviceId();
  await supabase.rpc('clear_device_active_conversation', {
    p_device_id: deviceId,
    p_is_foreground: state.isForeground,
  });
}

export async function handleAppStateChange(nextStatus: AppStateStatus): Promise<void> {
  const nextForeground = nextStatus === 'active';
  if (state.isForeground === nextForeground) return;

  state.isForeground = nextForeground;

  if (!nextForeground) {
    stopHeartbeat();
  } else if (state.activeConversationId) {
    startHeartbeat();
  }

  await syncPresenceToBackend();
}

export async function clearDeviceSessionOnSignOut(): Promise<void> {
  const prevUserId = state.userId;
  state.userId = null;
  state.activeConversationId = null;
  state.expoPushToken = null;
  stopHeartbeat();

  if (!isSupabaseConfigured || !prevUserId) return;
  const deviceId = await getOrCreateDeviceId();
  await supabase.rpc('deactivate_device_session', {
    p_device_id: deviceId,
  });
}
