import { useFocusEffect, useRouter } from 'expo-router';
import {
  Bell,
  CheckCheck,
  MessageCircle,
  ShieldAlert,
  UserCheck,
  UserPlus,
} from 'lucide-react-native';
import React, { useCallback, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { ListSkeleton } from '@/components/animations/SkeletonLoader';
import { Avatar } from '@/components/ui/Avatar';
import { EmptyState } from '@/components/ui/EmptyState';
import { ListRow } from '@/components/ui/ListRow';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/constants/theme';
import { useAppData } from '@/features/app/AppDataContext';
import { useAuth } from '@/features/auth/AuthContext';
import { isSupabaseConfigured } from '@/lib/supabase';
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/services/notificationsService';
import { AppNotification } from '@/types/domain';
import { formatChatTimestamp, normalizeError } from '@/utils/formatting';
import { triggerHaptic } from '@/utils/haptics';

function describeNotification(item: AppNotification): {
  title: string;
  body: string;
  icon: React.ReactNode;
} {
  const actorName = item.actor?.full_name ?? 'Someone';
  switch (item.type) {
    case 'friend_request':
      return {
        title: 'Friend Request',
        body: `${actorName} sent you a friend request.`,
        icon: <UserPlus size={14} color={Colors.primary} />,
      };
    case 'friend_accepted':
      return {
        title: 'Request Accepted',
        body: `${actorName} accepted your friend request.`,
        icon: <UserCheck size={14} color={Colors.success} />,
      };
    case 'new_message':
      return {
        title: 'New Message',
        body: `${actorName} sent you a message.`,
        icon: <MessageCircle size={14} color={Colors.primary} />,
      };
    case 'security_alert':
      return {
        title: 'Account Notice',
        body: 'Security activity on your Connect account.',
        icon: <ShieldAlert size={14} color={Colors.warning} />,
      };
  }
}

export default function NotificationsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { refreshBadges } = useAppData();

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);

  const load = useCallback(
    async (silent = false) => {
      if (!user || !isSupabaseConfigured) {
        setLoading(false);
        setRefreshing(false);
        return;
      }
      if (!silent) setLoading(true);
      setError(null);
      try {
        const list = await getNotifications(user.id);
        hasLoadedRef.current = true;
        setNotifications(list);
      } catch (err) {
        setError(normalizeError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user]
  );

  useFocusEffect(
    useCallback(() => {
      load(hasLoadedRef.current);
    }, [load])
  );

  const handleMarkAllRead = async () => {
    if (!user) return;
    try {
      await markAllNotificationsRead(user.id);
      await triggerHaptic('light');
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      refreshBadges();
    } catch (err) {
      setError(normalizeError(err));
    }
  };

  const handlePressItem = async (item: AppNotification) => {
    if (!item.is_read) {
      markNotificationRead(item.id).catch(() => {});
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
      refreshBadges();
    }

    if (item.type === 'friend_request') {
      router.push('/(tabs)/requests');
    } else if (item.type === 'friend_accepted' || item.type === 'new_message') {
      if (item.reference_id) {
        router.push(`/chat/${item.reference_id}`);
      } else {
        router.push('/(tabs)/chats');
      }
    } else if (item.actor?.username) {
      router.push(`/profile/${item.actor.username}`);
    }
  };

  const hasUnread = notifications.some((n) => !n.is_read);

  return (
    <View style={styles.root}>
      <ScreenHeader
        title="Notifications"
        showBack
        borderBottom
        rightSlot={
          hasUnread ? (
            <Pressable onPress={handleMarkAllRead} style={styles.markAllBtn}>
              <CheckCheck size={15} color={Colors.primary} />
              <Text style={styles.markAllText}>Read all</Text>
            </Pressable>
          ) : null
        }
      />

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {loading ? (
        <ListSkeleton count={6} />
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => item.id}
          contentContainerStyle={
            notifications.length === 0 ? styles.emptyContainer : styles.listContent
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                load(true);
              }}
              tintColor={Colors.primary}
            />
          }
          renderItem={({ item, index }) => {
            const copy = describeNotification(item);
            return (
              <ListRow
                onPress={() => handlePressItem(item)}
                highlighted={!item.is_read}
                showDivider={index < notifications.length - 1}
                dividerInset={76}
                left={
                  <View style={styles.avatarWrap}>
                    <Avatar
                      uri={item.actor?.avatar_url}
                      name={item.actor?.full_name ?? 'Connect'}
                      size={46}
                    />
                    <View style={styles.typeBadge}>{copy.icon}</View>
                  </View>
                }
                right={
                  <View style={styles.rightCol}>
                    <Text style={styles.time}>
                      {formatChatTimestamp(item.created_at)}
                    </Text>
                    {!item.is_read ? <View style={styles.unreadDot} /> : null}
                  </View>
                }
              >
                <Text style={styles.title}>{copy.title}</Text>
                <Text style={styles.body}>{copy.body}</Text>
              </ListRow>
            );
          }}
          ListEmptyComponent={
            <EmptyState
              icon={<Bell size={28} color={Colors.primary} />}
              title="No notifications yet"
              description="Friend requests, acceptances, and new messages show up here."
            />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.white,
  },
  markAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.primaryLight,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radius.full,
  },
  markAllText: {
    fontFamily: Fonts.semiBold,
    fontSize: 12.5,
    color: Colors.primary,
  },
  listContent: {
    paddingBottom: Spacing.xxl,
  },
  emptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  avatarWrap: {
    position: 'relative',
  },
  typeBadge: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: Fonts.semiBold,
    fontSize: 15,
    color: Colors.primaryText,
    marginBottom: 1,
  },
  body: {
    ...Typography.caption,
  },
  rightCol: {
    alignItems: 'flex-end',
    gap: 6,
  },
  time: {
    ...Typography.small,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.primary,
  },
  errorBox: {
    margin: Spacing.md,
    backgroundColor: Colors.errorLight,
    padding: Spacing.sm,
    borderRadius: Radius.md,
  },
  errorText: {
    ...Typography.captionMedium,
    color: Colors.error,
  },
});
