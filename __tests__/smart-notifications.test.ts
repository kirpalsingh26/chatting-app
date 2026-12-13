/// <reference types="jest" />

import {
  DEFAULT_STALE_PRESENCE_MS,
  extractConversationIdFromNotificationData,
  NotificationDeduplicator,
  selectEligiblePushDevices,
  shouldSuppressMessageNotification,
} from '@/utils/notificationEligibility';

// In-memory mock setup for testing activeChatService + notificationsService lifecycle
const mockStorage = new Map<string, string>();
const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
let mockDeviceSessions: Array<{
  user_id: string;
  device_id: string;
  platform: string;
  expo_push_token: string | null;
  active_conversation_id: string | null;
  is_foreground: boolean;
  last_seen_at: string;
}> = [];
let currentAuthUserId: string | null = null;

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (k: string) => mockStorage.get(k) ?? null,
  setItem: async (k: string, v: string) => {
    mockStorage.set(k, v);
  },
  removeItem: async (k: string) => {
    mockStorage.delete(k);
  },
}));

const scheduledLocalNotifications: Array<Record<string, unknown>> = [];

jest.mock('expo-notifications', () => ({
  AndroidImportance: { MAX: 5 },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => {}),
  getPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  requestPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  getExpoPushTokenAsync: jest.fn(async () => ({ data: 'ExponentPushToken[test-android]' })),
  scheduleNotificationAsync: jest.fn(async (payload: Record<string, unknown>) => {
    scheduledLocalNotifications.push(payload);
    return 'local-notif-1';
  }),
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { executionEnvironment: 'bare', expoConfig: { extra: { eas: { projectId: 'test-eas' } } } },
  ExecutionEnvironment: { StoreClient: 'storeClient' },
}));

jest.mock('expo-device', () => ({ isDevice: true }));

jest.mock('expo-file-system', () => ({
  File: jest.fn(),
}));

jest.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  assertSupabaseConfigured: () => {},
  supabase: {
    rpc: async (fn: string, args: Record<string, unknown> = {}) => {
      rpcCalls.push({ fn, args });
      if (!currentAuthUserId) {
        return { data: null, error: { message: 'Authentication required' } };
      }

      if (fn === 'upsert_device_presence') {
        const deviceId = String(args.p_device_id);
        const existingIdx = mockDeviceSessions.findIndex(
          (d) => d.user_id === currentAuthUserId && d.device_id === deviceId
        );
        const nextRow = {
          user_id: currentAuthUserId,
          device_id: deviceId,
          platform: String(args.p_platform ?? 'android'),
          expo_push_token:
            (args.p_expo_push_token as string | null) ??
            (existingIdx >= 0 ? mockDeviceSessions[existingIdx].expo_push_token : null),
          active_conversation_id: args.p_is_foreground
            ? ((args.p_active_conversation_id as string | null) ?? null)
            : null,
          is_foreground: Boolean(args.p_is_foreground),
          last_seen_at: new Date().toISOString(),
        };
        if (existingIdx >= 0) {
          mockDeviceSessions[existingIdx] = nextRow;
        } else {
          mockDeviceSessions.push(nextRow);
        }
        return { data: nextRow, error: null };
      }

      if (fn === 'clear_device_active_conversation') {
        const deviceId = String(args.p_device_id);
        mockDeviceSessions.forEach((d) => {
          if (d.user_id === currentAuthUserId && d.device_id === deviceId) {
            d.active_conversation_id = null;
            d.is_foreground = Boolean(args.p_is_foreground);
            d.last_seen_at = new Date().toISOString();
          }
        });
        return { data: null, error: null };
      }

      if (fn === 'deactivate_device_session') {
        const deviceId = String(args.p_device_id);
        mockDeviceSessions.forEach((d) => {
          if (d.user_id === currentAuthUserId && d.device_id === deviceId) {
            d.active_conversation_id = null;
            d.is_foreground = false;
            d.expo_push_token = null;
          }
        });
        return { data: null, error: null };
      }

      return { data: null, error: null };
    },
    from: () => ({
      update: () => ({
        eq: async () => ({ error: null }),
      }),
    }),
  },
}));

import * as Notifications from 'expo-notifications';

import {
  clearDeviceSessionOnSignOut,
  enterActiveConversation,
  getOrCreateDeviceId,
  handleAppStateChange,
  initializeDevicePresence,
  isActivelyViewingConversation,
  leaveActiveConversation,
  setDevicePushToken,
} from '@/services/activeChatService';
import {
  presentPrivacySafeLocalNotification,
  shouldShowLocalMessageNotification,
} from '@/services/notificationsService';

describe('Smart message notification eligibility & multi-device logic', () => {
  const CONV_AB = 'conv-a-b';
  const CONV_BC = 'conv-b-c';

  beforeEach(() => {
    mockStorage.clear();
    rpcCalls.length = 0;
    mockDeviceSessions = [];
    scheduledLocalNotifications.length = 0;
    currentAuthUserId = 'user-b';
  });

  const getNotificationHandler = () => {
    const mockFn = Notifications.setNotificationHandler as jest.Mock;
    const arg = mockFn.mock.calls[0][0] as {
      handleNotification: (n: {
        request: { content: { data?: Record<string, unknown> } };
      }) => Promise<{
        shouldShowAlert: boolean;
        shouldPlaySound: boolean;
        shouldSetBadge: boolean;
        shouldShowBanner: boolean;
        shouldShowList: boolean;
      }>;
    };
    return arg.handleNotification;
  };

  test('Scenario 1: User A sends message while User B is actively chatting with User A -> NO push', async () => {
    await initializeDevicePresence('user-b', 'active');
    await setDevicePushToken('ExponentPushToken[phone-b]');
    await enterActiveConversation(CONV_AB);

    expect(isActivelyViewingConversation(CONV_AB)).toBe(true);

    // Server-side per-device eligibility
    const eligible = selectEligiblePushDevices(mockDeviceSessions, CONV_AB);
    expect(eligible).toHaveLength(0);

    // Foreground Android/Expo notification handler suppression
    const behavior = await getNotificationHandler()({
      request: { content: { data: { type: 'new_message', conversationId: CONV_AB } } },
    });
    expect(behavior.shouldShowAlert).toBe(false);
    expect(behavior.shouldPlaySound).toBe(false);
    expect(behavior.shouldShowBanner).toBe(false);

    // Local notification suppression
    await presentPrivacySafeLocalNotification({
      title: 'New Message',
      body: 'Sent you a message',
      data: { type: 'new_message', conversationId: CONV_AB, route: `/chat/${CONV_AB}` },
    });
    expect(scheduledLocalNotifications).toHaveLength(0);
  });

  test('Scenario 2: User A sends message while User B is on the Chats screen -> SEND push', async () => {
    await initializeDevicePresence('user-b', 'active');
    await setDevicePushToken('ExponentPushToken[phone-b]');
    // User B is on Chats screen (no active conversation)
    await leaveActiveConversation();

    expect(isActivelyViewingConversation(CONV_AB)).toBe(false);
    const eligible = selectEligiblePushDevices(mockDeviceSessions, CONV_AB);
    expect(eligible).toHaveLength(1);
    expect(eligible[0].expo_push_token).toBe('ExponentPushToken[phone-b]');

    const behavior = await getNotificationHandler()({
      request: { content: { data: { type: 'new_message', conversationId: CONV_AB } } },
    });
    expect(behavior.shouldShowAlert).toBe(true);
    expect(behavior.shouldPlaySound).toBe(true);
  });

  test('Scenario 3: User A sends message while User B is chatting with User C -> SEND push', async () => {
    await initializeDevicePresence('user-b', 'active');
    await setDevicePushToken('ExponentPushToken[phone-b]');
    await enterActiveConversation(CONV_BC);

    expect(isActivelyViewingConversation(CONV_AB)).toBe(false);
    expect(isActivelyViewingConversation(CONV_BC)).toBe(true);

    const eligible = selectEligiblePushDevices(mockDeviceSessions, CONV_AB);
    expect(eligible).toHaveLength(1);

    const behavior = await getNotificationHandler()({
      request: { content: { data: { type: 'new_message', conversationId: CONV_AB } } },
    });
    expect(behavior.shouldShowAlert).toBe(true);
  });

  test('Scenario 4: User A sends message while User B app is in background -> SEND push', async () => {
    await initializeDevicePresence('user-b', 'active');
    await setDevicePushToken('ExponentPushToken[phone-b]');
    await enterActiveConversation(CONV_AB);

    // App goes to Android background
    await handleAppStateChange('background');
    expect(isActivelyViewingConversation(CONV_AB)).toBe(false);

    // Server record cleared active_conversation_id & set is_foreground=false
    const eligible = selectEligiblePushDevices(mockDeviceSessions, CONV_AB);
    expect(eligible).toHaveLength(1);

    // App returns to foreground while still on chat screen -> active conversation restored
    await handleAppStateChange('active');
    expect(isActivelyViewingConversation(CONV_AB)).toBe(true);
    expect(selectEligiblePushDevices(mockDeviceSessions, CONV_AB)).toHaveLength(0);
  });

  test('Scenario 5: User B app is terminated (stale presence record) -> SEND push', () => {
    const staleIso = new Date(Date.now() - (DEFAULT_STALE_PRESENCE_MS + 10_000)).toISOString();
    const devices = [
      {
        device_id: 'terminated-phone',
        expo_push_token: 'ExponentPushToken[terminated]',
        active_conversation_id: CONV_AB,
        is_foreground: true,
        last_seen_at: staleIso,
      },
    ];

    expect(shouldSuppressMessageNotification(devices[0], CONV_AB)).toBe(false);
    const eligible = selectEligiblePushDevices(devices, CONV_AB);
    expect(eligible).toHaveLength(1);
    expect(eligible[0].device_id).toBe('terminated-phone');
  });

  test('Scenario 6 & 7: User B leaves conversation -> SEND push; re-opens conversation -> NO push', async () => {
    await initializeDevicePresence('user-b', 'active');
    await setDevicePushToken('ExponentPushToken[phone-b]');
    await enterActiveConversation(CONV_AB);
    expect(selectEligiblePushDevices(mockDeviceSessions, CONV_AB)).toHaveLength(0);

    // Scenario 6: User B leaves conversation
    await leaveActiveConversation(CONV_AB);
    expect(isActivelyViewingConversation(CONV_AB)).toBe(false);
    expect(selectEligiblePushDevices(mockDeviceSessions, CONV_AB)).toHaveLength(1);

    // Scenario 7: User B opens the conversation again
    await enterActiveConversation(CONV_AB);
    expect(isActivelyViewingConversation(CONV_AB)).toBe(true);
    expect(selectEligiblePushDevices(mockDeviceSessions, CONV_AB)).toHaveLength(0);
  });

  test('Multi-device: Device 1 viewing CONV_AB does not suppress Device 2 on Chats/background', () => {
    const freshIso = new Date().toISOString();
    const devices = [
      {
        device_id: 'tablet-active',
        expo_push_token: 'ExponentPushToken[tablet]',
        active_conversation_id: CONV_AB,
        is_foreground: true,
        last_seen_at: freshIso,
      },
      {
        device_id: 'phone-background',
        expo_push_token: 'ExponentPushToken[phone]',
        active_conversation_id: null,
        is_foreground: false,
        last_seen_at: freshIso,
      },
    ];

    const eligible = selectEligiblePushDevices(devices, CONV_AB);
    expect(eligible.map((d) => d.device_id)).toEqual(['phone-background']);
  });

  test('Deduplication, route extraction, and sign-out session deactivation', async () => {
    expect(
      extractConversationIdFromNotificationData({ route: '/chat/conv-123' })
    ).toBe('conv-123');

    const dedup = new NotificationDeduplicator(15_000);
    expect(dedup.shouldProcess('msg:m1', 1000)).toBe(true);
    expect(dedup.shouldProcess('msg:m1', 2000)).toBe(false);
    expect(dedup.shouldProcess('msg:m1', 20_000)).toBe(true);

    // Local notification deduplication
    await initializeDevicePresence('user-b', 'active');
    await leaveActiveConversation();
    expect(shouldShowLocalMessageNotification('notif-1', CONV_AB)).toBe(true);
    expect(shouldShowLocalMessageNotification('notif-1', CONV_AB)).toBe(false);

    // Sign out clears device token and active state
    const devId = await getOrCreateDeviceId();
    expect(devId).toBeTruthy();
    await clearDeviceSessionOnSignOut();
    expect(mockDeviceSessions[0].expo_push_token).toBeNull();
    expect(mockDeviceSessions[0].is_foreground).toBe(false);
    expect(mockDeviceSessions[0].active_conversation_id).toBeNull();
  });
});
