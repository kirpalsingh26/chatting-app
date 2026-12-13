import { useFocusEffect, useRouter } from 'expo-router';
import { Compass, QrCode, Search, Share2, X } from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ListSkeleton } from '@/components/animations/SkeletonLoader';
import { RelationshipButton } from '@/components/friends/RelationshipButton';
import { Avatar } from '@/components/ui/Avatar';
import { EmptyState } from '@/components/ui/EmptyState';
import { ListRow } from '@/components/ui/ListRow';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { ToastPill } from '@/components/ui/ToastPill';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/constants/theme';
import { useAppData } from '@/features/app/AppDataContext';
import { useAuth } from '@/features/auth/AuthContext';
import { buildProfileLink } from '@/lib/linking';
import { isSupabaseConfigured } from '@/lib/supabase';
import { getOrCreateConversation } from '@/services/chatService';
import {
  cancelFriendRequest,
  getRelationshipInfo,
  respondFriendRequest,
  searchDiscoverUsers,
  sendFriendRequest,
} from '@/services/friendsService';
import { Profile, UserRelationshipInfo } from '@/types/domain';
import { normalizeError } from '@/utils/formatting';
import { triggerHaptic } from '@/utils/haptics';

interface DiscoverRow {
  profile: Profile;
  relationship: UserRelationshipInfo;
}

export default function DiscoverScreen() {
  const router = useRouter();
  const { user, profile: myProfile } = useAuth();
  const { refreshBadges } = useAppData();

  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<DiscoverRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const hasLoadedRef = useRef(false);

  const loadUsers = useCallback(
    async (searchText: string, isRefresh = false) => {
      if (!user || !isSupabaseConfigured) {
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!isRefresh && !hasLoadedRef.current) setLoading(true);
      setError(null);

      try {
        const users = await searchDiscoverUsers(searchText, 25);
        const rels = await Promise.all(
          users.map(async (u) => ({
            profile: u,
            relationship: await getRelationshipInfo(user.id, u.id),
          }))
        );
        hasLoadedRef.current = true;
        setRows(rels);
      } catch (err) {
        setError(normalizeError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      loadUsers(query, hasLoadedRef.current);
    }, 280);
    return () => clearTimeout(timer);
  }, [query, loadUsers]);

  useFocusEffect(
    useCallback(() => {
      if (hasLoadedRef.current) {
        loadUsers(query, true);
      }
    }, [query, loadUsers])
  );

  const handleShareMyProfile = async () => {
    if (!myProfile) return;
    await triggerHaptic('light');
    const link = buildProfileLink(myProfile.username);
    await Share.share({
      message: `Add me on Connect! @${myProfile.username}\n${link}`,
    });
  };

  const updateRowRelationship = (userId: string, next: UserRelationshipInfo) => {
    setRows((prev) =>
      prev.map((item) =>
        item.profile.id === userId ? { ...item, relationship: next } : item
      )
    );
  };

  const handleAddFriend = async (target: Profile) => {
    setBusyId(target.id);
    setError(null);
    try {
      const req = await sendFriendRequest(target.id);
      await triggerHaptic('success');
      updateRowRelationship(target.id, { state: 'request_sent', request_id: req.id });
      setBanner(`Request sent to @${target.username}`);
      refreshBadges();
    } catch (err) {
      await triggerHaptic('error');
      setError(normalizeError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelRequest = async (row: DiscoverRow) => {
    if (!row.relationship.request_id) return;
    setBusyId(row.profile.id);
    setError(null);
    try {
      await cancelFriendRequest(row.relationship.request_id);
      await triggerHaptic('light');
      updateRowRelationship(row.profile.id, { state: 'add_friend', request_id: null });
      refreshBadges();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleAcceptRequest = async (row: DiscoverRow) => {
    if (!row.relationship.request_id) return;
    setBusyId(row.profile.id);
    setError(null);
    try {
      await respondFriendRequest(row.relationship.request_id, 'accept');
      await triggerHaptic('success');
      updateRowRelationship(row.profile.id, { state: 'friends', request_id: null });
      setBanner(`You and ${row.profile.full_name} are now friends`);
      refreshBadges();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectRequest = async (row: DiscoverRow) => {
    if (!row.relationship.request_id) return;
    setBusyId(row.profile.id);
    try {
      await respondFriendRequest(row.relationship.request_id, 'reject');
      await triggerHaptic('light');
      updateRowRelationship(row.profile.id, { state: 'add_friend', request_id: null });
      refreshBadges();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenChat = async (friend: Profile) => {
    setBusyId(friend.id);
    try {
      const convId = await getOrCreateConversation(friend.id);
      router.push(`/chat/${convId}`);
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View style={styles.root}>
      <ToastPill
        visible={Boolean(banner)}
        message={banner ?? ''}
        onHide={() => setBanner(null)}
      />
      <ScreenHeader
        title="Discover"
        largeTitle
        rightSlot={
          <Pressable
            onPress={() => router.push('/qr-share')}
            style={({ pressed }) => [styles.qrBtn, pressed && { opacity: 0.75 }]}
            accessibilityLabel="My QR code"
          >
            <QrCode size={19} color={Colors.primary} />
          </Pressable>
        }
      />

      <View style={styles.searchWrap}>
        <View style={styles.searchBar}>
          <Search size={17} color={Colors.secondaryText} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search by @username or name"
            placeholderTextColor={Colors.secondaryText}
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.searchInput}
          />
          {query.length > 0 ? (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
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
          data={rows}
          keyExtractor={(item) => item.profile.id}
          contentContainerStyle={
            rows.length === 0 ? styles.emptyContainer : styles.listContent
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadUsers(query, true);
              }}
              tintColor={Colors.primary}
            />
          }
          ListHeaderComponent={
            myProfile ? (
              <Pressable onPress={handleShareMyProfile} style={styles.inviteStrip}>
                <View style={styles.inviteLeft}>
                  <Text style={styles.inviteTitle}>
                    Invite friends as @{myProfile.username}
                  </Text>
                  <Text style={styles.inviteSub}>Tap to share your Connect link</Text>
                </View>
                <Share2 size={17} color={Colors.primary} />
              </Pressable>
            ) : undefined
          }
          renderItem={({ item, index }) => (
            <ListRow
              onPress={() => router.push(`/profile/${item.profile.username}`)}
              showDivider={index < rows.length - 1}
              dividerInset={78}
              left={
                <Avatar
                  uri={item.profile.avatar_url}
                  name={item.profile.full_name}
                  size={48}
                />
              }
              right={
                <RelationshipButton
                  relationship={item.relationship}
                  loading={busyId === item.profile.id}
                  compact
                  onAddFriend={() => handleAddFriend(item.profile)}
                  onCancelRequest={() => handleCancelRequest(item)}
                  onAcceptRequest={() => handleAcceptRequest(item)}
                  onRejectRequest={() => handleRejectRequest(item)}
                  onMessage={() => handleOpenChat(item.profile)}
                />
              }
            >
              <Text style={styles.userName} numberOfLines={1}>
                {item.profile.full_name}
              </Text>
              <Text style={styles.userHandle} numberOfLines={1}>
                @{item.profile.username}
              </Text>
            </ListRow>
          )}
          ListEmptyComponent={
            <EmptyState
              icon={<Compass size={28} color={Colors.primary} />}
              title={query ? 'No one found' : 'No people to show yet'}
              description={
                query
                  ? `No users matched "${query}". Check the @username and try again.`
                  : 'Share your Connect link so friends can add you.'
              }
              actionLabel={query ? 'Clear Search' : 'Share Link'}
              onAction={query ? () => setQuery('') : handleShareMyProfile}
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
  qrBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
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
  bannerWrap: {
    paddingTop: Spacing.xs,
  },
  listContent: {
    paddingBottom: Spacing.xxl,
  },
  emptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  inviteStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: Spacing.md,
    marginTop: Spacing.sm,
    marginBottom: Spacing.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    borderRadius: Radius.md,
    backgroundColor: Colors.primaryLight,
  },
  inviteLeft: {
    flex: 1,
  },
  inviteTitle: {
    fontFamily: Fonts.semiBold,
    fontSize: 14,
    color: Colors.primaryText,
  },
  inviteSub: {
    ...Typography.caption,
    color: Colors.primary,
  },
  userName: {
    fontFamily: Fonts.semiBold,
    fontSize: 16,
    color: Colors.primaryText,
    marginBottom: 2,
  },
  userHandle: {
    ...Typography.caption,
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
