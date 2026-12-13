import { useFocusEffect, useRouter } from 'expo-router';
import {
  Bell,
  Check,
  CheckCheck,
  Image as ImageIcon,
  MessageCircle,
  Search,
  SquarePen,
  X,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ListSkeleton } from '@/components/animations/SkeletonLoader';
import { Avatar } from '@/components/ui/Avatar';
import { CountBadge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { ListRow } from '@/components/ui/ListRow';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/constants/theme';
import { useAppData } from '@/features/app/AppDataContext';
import { useAuth } from '@/features/auth/AuthContext';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getConversations, markMessagesDelivered } from '@/services/chatService';
import { ConversationPreview } from '@/types/domain';
import { formatChatTimestamp, normalizeError } from '@/utils/formatting';
import { triggerHaptic } from '@/utils/haptics';

type ChatFilter = 'all' | 'unread' | 'online';

export default function ChatsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { isUserOnline, unreadNotificationsCount, refreshBadges } = useAppData();

  const [conversations, setConversations] = useState<ConversationPreview[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ChatFilter>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);

  const loadChats = useCallback(
    async (silent = false) => {
      if (!user || !isSupabaseConfigured) {
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!silent) setLoading(true);
      setError(null);
      try {
        const list = await getConversations(user.id);
        hasLoadedRef.current = true;
        setConversations(list);

        for (const conv of list) {
          if (
            conv.last_message &&
            conv.last_message.sender_id !== user.id &&
            !conv.last_message.delivered_at
          ) {
            markMessagesDelivered(conv.conversation_id).catch(() => {});
          }
        }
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
      loadChats(hasLoadedRef.current);
      refreshBadges();
    }, [loadChats, refreshBadges])
  );

  useEffect(() => {
    if (!user || !isSupabaseConfigured) return;

    const channel = supabase
      .channel(`chats-list:${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        () => {
          loadChats(true);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'friendships' },
        () => {
          loadChats(true);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, loadChats]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/^@/, '');
    return conversations.filter((c) => {
      if (filter === 'unread' && c.unread_count === 0) return false;
      if (filter === 'online' && !isUserOnline(c.friend.id)) return false;
      if (!q) return true;
      return (
        c.friend.full_name.toLowerCase().includes(q) ||
        c.friend.username.toLowerCase().includes(q) ||
        (c.last_message?.content ?? '').toLowerCase().includes(q)
      );
    });
  }, [conversations, search, filter, isUserOnline]);

  const unreadChatsTotal = useMemo(
    () => conversations.filter((c) => c.unread_count > 0).length,
    [conversations]
  );

  const renderPreview = (item: ConversationPreview) => {
    const msg = item.last_message;
    if (!msg) return 'Tap to start chatting';
    if (msg.deleted_at) return 'This message was deleted';
    if (msg.message_type === 'image') {
      return msg.content ? `Photo: ${msg.content}` : 'Photo';
    }
    return msg.content ?? '';
  };

  return (
    <View style={styles.root}>
      <ScreenHeader
        title="Chats"
        largeTitle
        rightSlot={
          <View style={styles.headerIcons}>
            <Pressable
              onPress={() => router.push('/notifications')}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.iconPressed]}
              accessibilityLabel="Notifications"
            >
              <Bell size={21} color={Colors.primaryText} />
              {unreadNotificationsCount > 0 ? <View style={styles.notifDot} /> : null}
            </Pressable>
            <Pressable
              onPress={() => router.push('/(tabs)/friends')}
              style={({ pressed }) => [styles.newChatBtn, pressed && { opacity: 0.85 }]}
              accessibilityLabel="New chat with a friend"
            >
              <SquarePen size={18} color={Colors.white} />
            </Pressable>
          </View>
        }
      />

      <View style={styles.controlsWrap}>
        <View style={styles.searchBar}>
          <Search size={17} color={Colors.secondaryText} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search"
            placeholderTextColor={Colors.secondaryText}
            autoCapitalize="none"
            style={styles.searchInput}
          />
          {search.length > 0 ? (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <X size={17} color={Colors.secondaryText} />
            </Pressable>
          ) : null}
        </View>

        <View style={styles.filterRow}>
          {(
            [
              { key: 'all', label: 'All' },
              {
                key: 'unread',
                label: unreadChatsTotal > 0 ? `Unread (${unreadChatsTotal})` : 'Unread',
              },
              { key: 'online', label: 'Online' },
            ] as const
          ).map((chip) => {
            const active = filter === chip.key;
            return (
              <Pressable
                key={chip.key}
                onPress={() => {
                  triggerHaptic('light');
                  setFilter(chip.key);
                }}
                style={[styles.filterChip, active && styles.filterChipActive]}
              >
                <Text
                  style={[styles.filterText, active && styles.filterTextActive]}
                >
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {loading ? (
        <ListSkeleton count={6} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.conversation_id}
          contentContainerStyle={
            filtered.length === 0 ? styles.emptyContainer : styles.listContent
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadChats(true);
              }}
              tintColor={Colors.primary}
            />
          }
          renderItem={({ item, index }) => {
            const online = isUserOnline(item.friend.id);
            const msg = item.last_message;
            const isMine = Boolean(msg && msg.sender_id === user?.id);
            const isPhoto = Boolean(msg?.message_type === 'image' && !msg.deleted_at);

            return (
              <ListRow
                onPress={() => router.push(`/chat/${item.conversation_id}`)}
                showDivider={index < filtered.length - 1}
                dividerInset={84}
                left={
                  <Avatar
                    uri={item.friend.avatar_url}
                    name={item.friend.full_name}
                    size={56}
                    showPresence
                    online={online}
                  />
                }
                right={
                  <View style={styles.rightCol}>
                    <Text
                      style={[
                        styles.time,
                        item.unread_count > 0 && styles.timeUnread,
                      ]}
                    >
                      {formatChatTimestamp(item.updated_at)}
                    </Text>
                    <CountBadge count={item.unread_count} />
                  </View>
                }
              >
                <Text
                  style={[styles.name, item.unread_count > 0 && styles.nameUnread]}
                  numberOfLines={1}
                >
                  {item.friend.full_name}
                </Text>
                <View style={styles.previewWrap}>
                  {isMine && msg && !msg.deleted_at ? (
                    msg.read_at ? (
                      <CheckCheck size={14} color={Colors.primary} strokeWidth={2.2} />
                    ) : msg.delivered_at ? (
                      <CheckCheck size={14} color={Colors.secondaryText} />
                    ) : (
                      <Check size={13.5} color={Colors.secondaryText} />
                    )
                  ) : null}
                  {isPhoto ? (
                    <ImageIcon size={13} color={Colors.secondaryText} />
                  ) : null}
                  <Text
                    style={[
                      styles.preview,
                      item.unread_count > 0 && styles.previewUnread,
                    ]}
                    numberOfLines={1}
                  >
                    {renderPreview(item)}
                  </Text>
                </View>
              </ListRow>
            );
          }}
          ListEmptyComponent={
            <EmptyState
              icon={<MessageCircle size={28} color={Colors.primary} />}
              title={
                search || filter !== 'all' ? 'No matching chats' : 'No chats yet'
              }
              description={
                search || filter !== 'all'
                  ? 'Try clearing your filter or searching another friend.'
                  : 'Add friends in Discover or tap the compose button to start chatting.'
              }
              actionLabel={
                search || filter !== 'all' ? 'Show All Chats' : 'Find Friends'
              }
              onAction={() => {
                if (search || filter !== 'all') {
                  setSearch('');
                  setFilter('all');
                } else {
                  router.push('/(tabs)/discover');
                }
              }}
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
  headerIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newChatBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPressed: {
    backgroundColor: Colors.secondaryBackground,
  },
  notifDot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.primary,
  },
  controlsWrap: {
    backgroundColor: Colors.white,
    paddingHorizontal: Spacing.md,
    paddingBottom: 10,
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.secondaryBackground,
    borderRadius: Radius.full,
    paddingHorizontal: 14,
    height: 40,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontFamily: Fonts.regular,
    fontSize: 15,
    color: Colors.primaryText,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Colors.secondaryBackground,
  },
  filterChipActive: {
    backgroundColor: Colors.primaryLight,
  },
  filterText: {
    fontFamily: Fonts.medium,
    fontSize: 13,
    color: Colors.secondaryText,
  },
  filterTextActive: {
    fontFamily: Fonts.semiBold,
    color: Colors.primary,
  },
  listContent: {
    paddingBottom: Spacing.xxl,
  },
  emptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  name: {
    fontFamily: Fonts.semiBold,
    fontSize: 16.5,
    color: Colors.primaryText,
    marginBottom: 2,
  },
  nameUnread: {
    fontFamily: Fonts.bold,
  },
  previewWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  preview: {
    ...Typography.caption,
    fontSize: 14,
    flex: 1,
  },
  previewUnread: {
    color: Colors.primaryText,
    fontFamily: Fonts.medium,
  },
  rightCol: {
    alignItems: 'flex-end',
    gap: 6,
  },
  time: {
    ...Typography.small,
  },
  timeUnread: {
    color: Colors.primary,
    fontFamily: Fonts.semiBold,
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
