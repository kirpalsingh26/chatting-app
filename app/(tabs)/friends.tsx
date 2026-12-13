import { useFocusEffect, useRouter } from 'expo-router';
import {
  Ban,
  MessageCircle,
  MoreHorizontal,
  Search,
  User,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react-native';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Alert,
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
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ListRow } from '@/components/ui/ListRow';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/constants/theme';
import { useAppData } from '@/features/app/AppDataContext';
import { useAuth } from '@/features/auth/AuthContext';
import { isSupabaseConfigured } from '@/lib/supabase';
import { getOrCreateConversation } from '@/services/chatService';
import { blockUser, getFriends, removeFriend } from '@/services/friendsService';
import { Profile } from '@/types/domain';
import { normalizeError } from '@/utils/formatting';
import { triggerHaptic } from '@/utils/haptics';

export default function FriendsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { isUserOnline, refreshBadges } = useAppData();

  const [friends, setFriends] = useState<Profile[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedFriend, setSelectedFriend] = useState<Profile | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);

  const loadFriends = useCallback(
    async (silent = false) => {
      if (!user || !isSupabaseConfigured) {
        setLoading(false);
        setRefreshing(false);
        return;
      }
      if (!silent) setLoading(true);
      setError(null);
      try {
        const list = await getFriends(user.id);
        hasLoadedRef.current = true;
        setFriends(list);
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
      loadFriends(hasLoadedRef.current);
    }, [loadFriends])
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/^@/, '');
    if (!q) return friends;
    return friends.filter(
      (f) =>
        f.full_name.toLowerCase().includes(q) ||
        f.username.toLowerCase().includes(q)
    );
  }, [friends, search]);

  const handleStartChat = async (friend: Profile) => {
    setBusyId(friend.id);
    setError(null);
    try {
      const convId = await getOrCreateConversation(friend.id);
      await triggerHaptic('light');
      setSelectedFriend(null);
      router.push(`/chat/${convId}`);
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setBusyId(null);
    }
  };

  const confirmRemoveFriend = (friend: Profile) => {
    setSelectedFriend(null);
    Alert.alert(
      'Remove Friend',
      `Remove ${friend.full_name} (@${friend.username}) from your friends?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await removeFriend(friend.id);
              await triggerHaptic('success');
              setFriends((prev) => prev.filter((f) => f.id !== friend.id));
              refreshBadges();
            } catch (err) {
              setError(normalizeError(err));
            }
          },
        },
      ]
    );
  };

  const confirmBlockUser = (friend: Profile) => {
    setSelectedFriend(null);
    Alert.alert(
      'Block User',
      `Blocking @${friend.username} removes them from your friends and blocks messages and requests.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block',
          style: 'destructive',
          onPress: async () => {
            try {
              await blockUser(friend.id);
              await triggerHaptic('warning');
              setFriends((prev) => prev.filter((f) => f.id !== friend.id));
              refreshBadges();
            } catch (err) {
              setError(normalizeError(err));
            }
          },
        },
      ]
    );
  };

  return (
    <View style={styles.root}>
      <ScreenHeader
        title="Friends"
        largeTitle
        rightSlot={
          <Pressable
            onPress={() => router.push('/(tabs)/discover')}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.iconPressed]}
            accessibilityLabel="Add friend"
          >
            <UserPlus size={20} color={Colors.primary} />
          </Pressable>
        }
      />

      <View style={styles.searchWrap}>
        <View style={styles.searchBar}>
          <Search size={17} color={Colors.secondaryText} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search friends"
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
          keyExtractor={(item) => item.id}
          contentContainerStyle={filtered.length === 0 ? styles.emptyContainer : styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadFriends(true);
              }}
              tintColor={Colors.primary}
            />
          }
          renderItem={({ item, index }) => {
            const online = isUserOnline(item.id);
            return (
              <ListRow
                onPress={() => router.push(`/profile/${item.username}`)}
                showDivider={index < filtered.length - 1}
                dividerInset={78}
                left={
                  <Avatar
                    uri={item.avatar_url}
                    name={item.full_name}
                    size={48}
                    showPresence
                    online={online}
                  />
                }
                right={
                  <View style={styles.actions}>
                    <Pressable
                      onPress={() => handleStartChat(item)}
                      disabled={busyId === item.id}
                      style={({ pressed }) => [
                        styles.chatBtn,
                        pressed && { opacity: 0.75 },
                      ]}
                      accessibilityLabel={`Message ${item.full_name}`}
                    >
                      <MessageCircle size={18} color={Colors.primary} />
                    </Pressable>
                    <Pressable
                      onPress={() => setSelectedFriend(item)}
                      style={({ pressed }) => [
                        styles.moreBtn,
                        pressed && styles.iconPressed,
                      ]}
                      accessibilityLabel={`More options for ${item.full_name}`}
                    >
                      <MoreHorizontal size={19} color={Colors.secondaryText} />
                    </Pressable>
                  </View>
                }
              >
                <Text style={styles.name} numberOfLines={1}>
                  {item.full_name}
                </Text>
                <Text style={styles.username} numberOfLines={1}>
                  @{item.username} · {online ? 'Active now' : 'Offline'}
                </Text>
              </ListRow>
            );
          }}
          ListEmptyComponent={
            <EmptyState
              icon={<Users size={28} color={Colors.primary} />}
              title={search ? 'No friends found' : 'No friends yet'}
              description={
                search
                  ? 'Check the spelling or try a username.'
                  : 'Send a friend request in Discover to start adding people.'
              }
              actionLabel={search ? 'Clear Search' : 'Find Friends'}
              onAction={() =>
                search ? setSearch('') : router.push('/(tabs)/discover')
              }
            />
          }
        />
      )}

      <BottomSheetModal
        visible={Boolean(selectedFriend)}
        onClose={() => setSelectedFriend(null)}
        title={selectedFriend ? selectedFriend.full_name : ''}
      >
        {selectedFriend ? (
          <View style={styles.sheetActions}>
            <Button
              title="Message"
              onPress={() => handleStartChat(selectedFriend)}
              leftIcon={<MessageCircle size={18} color={Colors.white} />}
            />
            <Button
              title="View Profile"
              variant="secondary"
              onPress={() => {
                const uname = selectedFriend.username;
                setSelectedFriend(null);
                router.push(`/profile/${uname}`);
              }}
              leftIcon={<User size={18} color={Colors.primary} />}
            />
            <Button
              title="Remove Friend"
              variant="outline"
              onPress={() => confirmRemoveFriend(selectedFriend)}
              leftIcon={<UserMinus size={18} color={Colors.primaryText} />}
            />
            <Button
              title="Block User"
              variant="danger"
              onPress={() => confirmBlockUser(selectedFriend)}
              leftIcon={<Ban size={18} color={Colors.error} />}
            />
          </View>
        ) : null}
      </BottomSheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.white,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPressed: {
    backgroundColor: Colors.secondaryBackground,
  },
  searchWrap: {
    backgroundColor: Colors.white,
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.sm,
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
  listContent: {
    paddingBottom: Spacing.xxl,
  },
  emptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  name: {
    fontFamily: Fonts.semiBold,
    fontSize: 16,
    color: Colors.primaryText,
    marginBottom: 2,
  },
  username: {
    ...Typography.caption,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  chatBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreBtn: {
    width: 34,
    height: 38,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetActions: {
    gap: Spacing.sm,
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
