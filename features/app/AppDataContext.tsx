import * as Notifications from 'expo-notifications';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, AppStateStatus } from 'react-native';

import { useAuth } from '@/features/auth/AuthContext';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import {
  handleAppStateChange,
  hasRegisteredPushToken,
  initializeDevicePresence,
  isActivelyViewingConversation,
  syncPresenceToBackend,
} from '@/services/activeChatService';
import { getConversations } from '@/services/chatService';
import { getFriendRequests } from '@/services/friendsService';
import {
  getNotifications,
  presentPrivacySafeLocalNotification,
  recordRemoteMessageNotificationSeen,
  shouldShowLocalMessageNotification,
} from '@/services/notificationsService';
import { AppNotification } from '@/types/domain';

interface AppDataContextValue {
  onlineUserIds: Set<string>;
  unreadChatsCount: number;
  incomingRequestsCount: number;
  unreadNotificationsCount: number;
  refreshBadges: () => Promise<void>;
  isUserOnline: (userId: string) => boolean;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

export function AppDataProvider({ children }: { children: React.ReactNode }) {
  const { user, settings } = useAuth();
  const { isConnected } = useNetworkStatus();
  const prevConnectedRef = useRef(isConnected);

  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [unreadChatsCount, setUnreadChatsCount] = useState(0);
  const [incomingRequestsCount, setIncomingRequestsCount] = useState(0);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);

  const refreshBadges = useCallback(async () => {
    if (!user || !isSupabaseConfigured) {
      setUnreadChatsCount(0);
      setIncomingRequestsCount(0);
      setUnreadNotificationsCount(0);
      return;
    }

    try {
      const [conversations, requests, notifications] = await Promise.all([
        getConversations(user.id),
        getFriendRequests(user.id),
        getNotifications(user.id),
      ]);

      const totalUnreadMessages = conversations.reduce(
        (sum, conv) => sum + conv.unread_count,
        0
      );
      setUnreadChatsCount(totalUnreadMessages);
      setIncomingRequestsCount(requests.incoming.length);
      setUnreadNotificationsCount(notifications.filter((n) => !n.is_read).length);
    } catch {
      // Fail gracefully when offline
    }
  }, [user]);

  useEffect(() => {
    refreshBadges();
  }, [refreshBadges]);

  // Track device foreground/background lifecycle for smart push eligibility
  useEffect(() => {
    if (!user || !isSupabaseConfigured) return;

    const initialAppState: AppStateStatus =
      AppState.currentState === 'background' || AppState.currentState === 'inactive'
        ? AppState.currentState
        : 'active';
    initializeDevicePresence(user.id, initialAppState).catch(() => {});

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      handleAppStateChange(nextState).catch(() => {});
    });

    const receivedSub = Notifications.addNotificationReceivedListener((notification) => {
      const data = notification.request.content.data as
        | Record<string, unknown>
        | undefined;
      recordRemoteMessageNotificationSeen(data);
    });

    return () => {
      appStateSub.remove();
      receivedSub.remove();
    };
  }, [user]);

  // Re-sync active conversation & presence after network drops
  useEffect(() => {
    const wasConnected = prevConnectedRef.current;
    prevConnectedRef.current = isConnected;
    if (!wasConnected && isConnected && user && isSupabaseConfigured) {
      syncPresenceToBackend().catch(() => {});
      refreshBadges();
    }
  }, [isConnected, user, refreshBadges]);

  // Global Presence & Realtime badge sync
  useEffect(() => {
    if (!user || !isSupabaseConfigured) {
      setOnlineUserIds(new Set());
      return;
    }

    const presenceChannel = supabase.channel('presence:connect', {
      config: { presence: { key: user.id } },
    });

    presenceChannel
      .on('presence', { event: 'sync' }, () => {
        const state = presenceChannel.presenceState();
        const nextSet = new Set<string>(Object.keys(state));
        setOnlineUserIds(nextSet);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED' && settings?.show_online_status !== false) {
          await presenceChannel.track({
            user_id: user.id,
            online_at: new Date().toISOString(),
          });
        }
      });

    const dbChannel = supabase
      .channel(`user-sync:${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'friend_requests' },
        () => {
          refreshBadges();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'friendships' },
        () => {
          refreshBadges();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        () => {
          refreshBadges();
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          refreshBadges();
          const notif = payload.new as AppNotification;
          if (!settings || settings.push_enabled) {
            if (notif.type === 'friend_request' && settings?.friend_requests !== false) {
              presentPrivacySafeLocalNotification({
                title: 'New Friend Request',
                body: 'Someone wants to connect with you on Connect.',
                data: { route: '/(tabs)/requests' },
              });
            } else if (
              notif.type === 'friend_accepted' &&
              settings?.friend_accepted !== false
            ) {
              presentPrivacySafeLocalNotification({
                title: 'Friend Request Accepted',
                body: 'You are now friends! Say hello in Chats.',
                data: { route: '/(tabs)/chats' },
              });
            } else if (notif.type === 'new_message' && settings?.messages !== false) {
              const targetConvId = notif.reference_id;
              // Never notify when actively viewing this exact conversation;
              // also skip local fallback if this device has remote push registered
              // (Edge Function handles remote push without duplication).
              if (
                isActivelyViewingConversation(targetConvId) ||
                hasRegisteredPushToken() ||
                !shouldShowLocalMessageNotification(notif.id, targetConvId)
              ) {
                return;
              }

              presentPrivacySafeLocalNotification({
                title: 'New Message',
                body: 'You received a new message on Connect.',
                channelId: 'messages',
                data: {
                  type: 'new_message',
                  ...(targetConvId ? { conversationId: targetConvId } : {}),
                  route: targetConvId ? `/chat/${targetConvId}` : '/(tabs)/chats',
                },
              });
            }
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(presenceChannel);
      supabase.removeChannel(dbChannel);
    };
  }, [user, settings, refreshBadges]);

  const isUserOnline = useCallback(
    (userId: string) => onlineUserIds.has(userId),
    [onlineUserIds]
  );

  const value = useMemo<AppDataContextValue>(
    () => ({
      onlineUserIds,
      unreadChatsCount,
      incomingRequestsCount,
      unreadNotificationsCount,
      refreshBadges,
      isUserOnline,
    }),
    [
      onlineUserIds,
      unreadChatsCount,
      incomingRequestsCount,
      unreadNotificationsCount,
      refreshBadges,
      isUserOnline,
    ]
  );

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData(): AppDataContextValue {
  const ctx = useContext(AppDataContext);
  if (!ctx) {
    throw new Error('useAppData must be used inside AppDataProvider');
  }
  return ctx;
}
