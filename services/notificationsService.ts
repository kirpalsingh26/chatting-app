import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { assertSupabaseConfigured, supabase } from '@/lib/supabase';
import {
  isActivelyViewingConversation,
  setDevicePushToken,
} from '@/services/activeChatService';
import { saveExpoPushToken } from '@/services/profileService';
import { AppNotification } from '@/types/domain';
import {
  extractConversationIdFromNotificationData,
  NotificationDeduplicator,
} from '@/utils/notificationEligibility';

const messageNotifDeduplicator = new NotificationDeduplicator(15_000);

export function recordRemoteMessageNotificationSeen(
  data: Record<string, unknown> | undefined | null
): void {
  const messageId = typeof data?.messageId === 'string' ? data.messageId : null;
  if (messageId) {
    messageNotifDeduplicator.shouldProcess(`msg:${messageId}`);
  }
}

export function shouldShowLocalMessageNotification(
  notificationId: string,
  conversationId: string | null | undefined
): boolean {
  if (isActivelyViewingConversation(conversationId)) {
    return false;
  }
  return messageNotifDeduplicator.shouldProcess(`notif:${notificationId}`);
}

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const data = notification.request.content.data as
      | Record<string, unknown>
      | undefined;
    const convId = extractConversationIdFromNotificationData(data);
    const isMessageNotif =
      data?.type === 'new_message' || Boolean(convId);

    // Suppress both remote and local foreground notifications when the user is
    // actively viewing this exact conversation.
    if (isMessageNotif && isActivelyViewingConversation(convId)) {
      return {
        shouldShowAlert: false,
        shouldPlaySound: false,
        shouldSetBadge: false,
        shouldShowBanner: false,
        shouldShowList: false,
      };
    }

    if (isMessageNotif) {
      recordRemoteMessageNotificationSeen(data);
    }

    return {
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    };
  },
});

export async function getNotifications(userId: string): Promise<AppNotification[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('notifications')
    .select('*, actor:profiles!notifications_actor_id_fkey(*)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(60);

  if (error) throw new Error(error.message);
  return (data ?? []) as AppNotification[];
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('id', notificationId);

  if (error) throw new Error(error.message);
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', userId)
    .eq('is_read', false);

  if (error) throw new Error(error.message);
}

export async function registerForPushNotificationsAsync(
  userId: string
): Promise<string | null> {
  if (
    Platform.OS === 'web' ||
    !Device.isDevice ||
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient
  ) {
    return null;
  }

  try {
    if (Platform.OS === 'android') {
      await Promise.all([
        Notifications.setNotificationChannelAsync('default', {
          name: 'Connect Notifications',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: '#FF6B2C',
        }),
        Notifications.setNotificationChannelAsync('messages', {
          name: 'Messages',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 200, 120, 200],
          lightColor: '#FF6B2C',
        }),
      ]);
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      return null;
    }

    const projectId =
      process.env.EXPO_PUBLIC_EAS_PROJECT_ID ??
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId;

    if (!projectId) {
      return null;
    }

    const tokenRes = await Notifications.getExpoPushTokenAsync({ projectId });
    const token = tokenRes.data;
    if (token) {
      await Promise.all([
        saveExpoPushToken(userId, token),
        setDevicePushToken(token),
      ]);
    }
    return token;
  } catch {
    return null;
  }
}

export async function presentPrivacySafeLocalNotification(params: {
  title: string;
  body: string;
  data?: Record<string, string>;
  channelId?: string;
}): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const convId = extractConversationIdFromNotificationData(params.data);
    if (convId && isActivelyViewingConversation(convId)) {
      return;
    }

    await Notifications.scheduleNotificationAsync({
      content: {
        title: params.title,
        body: params.body,
        data: params.data ?? {},
        ...(Platform.OS === 'android' && params.channelId
          ? { channelId: params.channelId }
          : {}),
      },
      trigger: null,
    });
  } catch {
    // Ignore local notification failures in simulators without permissions
  }
}
