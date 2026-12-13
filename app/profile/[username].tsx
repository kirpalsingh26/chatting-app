import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ban, Copy, Share2, UserMinus, UserX } from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { ListSkeleton } from '@/components/animations/SkeletonLoader';
import { RelationshipButton } from '@/components/friends/RelationshipButton';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { ToastPill } from '@/components/ui/ToastPill';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/constants/theme';
import { useAppData } from '@/features/app/AppDataContext';
import { useAuth } from '@/features/auth/AuthContext';
import { buildProfileLink } from '@/lib/linking';
import { getOrCreateConversation } from '@/services/chatService';
import {
  blockUser,
  cancelFriendRequest,
  getRelationshipInfo,
  removeFriend,
  respondFriendRequest,
  sendFriendRequest,
  unblockUser,
} from '@/services/friendsService';
import { getFriendCount, getProfileByUsername } from '@/services/profileService';
import { Profile, UserRelationshipInfo } from '@/types/domain';
import { formatMemberSince, normalizeError } from '@/utils/formatting';
import { triggerHaptic } from '@/utils/haptics';

export default function PublicUserProfileScreen() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { isUserOnline, refreshBadges } = useAppData();

  const [target, setTarget] = useState<Profile | null>(null);
  const [relationship, setRelationship] = useState<UserRelationshipInfo>({
    state: 'add_friend',
  });
  const [friendCount, setFriendCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!username || !user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const prof = await getProfileByUsername(String(username));
      setTarget(prof);
      if (prof) {
        const [rel, count] = await Promise.all([
          getRelationshipInfo(user.id, prof.id),
          getFriendCount(prof.id),
        ]);
        setRelationship(rel);
        setFriendCount(count);
      }
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setLoading(false);
    }
  }, [username, user]);

  useEffect(() => {
    load();
  }, [load]);

  const isMe = Boolean(user && target && user.id === target.id);
  const isFriend = relationship.state === 'friends';

  const handleCopyLink = async () => {
    if (!target) return;
    await Clipboard.setStringAsync(buildProfileLink(target.username));
    await triggerHaptic('light');
    setToast('Profile link copied');
  };

  const handleShare = async () => {
    if (!target) return;
    await triggerHaptic('light');
    await Share.share({
      message: `@${target.username} on Connect\n${buildProfileLink(target.username)}`,
    });
  };

  const handleAddFriend = async () => {
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      const req = await sendFriendRequest(target.id);
      await triggerHaptic('success');
      setRelationship({ state: 'request_sent', request_id: req.id });
      setToast('Friend request sent');
      refreshBadges();
    } catch (err) {
      await triggerHaptic('error');
      setError(normalizeError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCancelRequest = async () => {
    if (!relationship.request_id) return;
    setBusy(true);
    try {
      await cancelFriendRequest(relationship.request_id);
      await triggerHaptic('light');
      setRelationship({ state: 'add_friend', request_id: null });
      refreshBadges();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptRequest = async () => {
    if (!relationship.request_id) return;
    setBusy(true);
    try {
      await respondFriendRequest(relationship.request_id, 'accept');
      await triggerHaptic('success');
      setRelationship({ state: 'friends', request_id: null });
      setFriendCount((c) => c + 1);
      setToast(`You and ${target?.full_name} are now friends`);
      refreshBadges();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRejectRequest = async () => {
    if (!relationship.request_id) return;
    setBusy(true);
    try {
      await respondFriendRequest(relationship.request_id, 'reject');
      await triggerHaptic('light');
      setRelationship({ state: 'add_friend', request_id: null });
      refreshBadges();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleMessage = async () => {
    if (!target) return;
    setBusy(true);
    try {
      const convId = await getOrCreateConversation(target.id);
      router.push(`/chat/${convId}`);
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveFriend = () => {
    if (!target) return;
    Alert.alert('Remove Friend', `Remove ${target.full_name} from your friends?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await removeFriend(target.id);
            await triggerHaptic('success');
            setRelationship({ state: 'add_friend', request_id: null });
            setFriendCount((c) => Math.max(0, c - 1));
            refreshBadges();
          } catch (err) {
            setError(normalizeError(err));
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const handleBlock = () => {
    if (!target) return;
    Alert.alert(
      'Block User',
      `Block @${target.username}? They will not be able to message you or send friend requests.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              await blockUser(target.id);
              await triggerHaptic('warning');
              setRelationship({ state: 'blocked', blocked_by_me: true });
              refreshBadges();
            } catch (err) {
              setError(normalizeError(err));
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  const handleUnblock = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await unblockUser(target.id);
      await triggerHaptic('success');
      setRelationship({ state: 'add_friend', blocked_by_me: false });
      setToast(`Unblocked @${target.username}`);
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <ToastPill
        visible={Boolean(toast)}
        message={toast ?? ''}
        onHide={() => setToast(null)}
      />

      <ScreenHeader
        title={target ? `@${target.username}` : 'Profile'}
        showBack
        borderBottom
        rightSlot={
          target ? (
            <View style={styles.headerActions}>
              <Pressable
                onPress={handleCopyLink}
                style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
              >
                <Copy size={18} color={Colors.primaryText} />
              </Pressable>
              <Pressable
                onPress={handleShare}
                style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
              >
                <Share2 size={18} color={Colors.primaryText} />
              </Pressable>
            </View>
          ) : null
        }
      />

      {loading ? (
        <ListSkeleton count={3} />
      ) : !target ? (
        <EmptyState
          icon={<UserX size={28} color={Colors.primary} />}
          title="Profile unavailable"
          description="This user does not exist or their profile is currently unavailable."
          actionLabel="Go Back"
          onAction={() => router.back()}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <View style={styles.heroSection}>
            <Avatar
              uri={target.avatar_url}
              name={target.full_name}
              size={92}
              showPresence={isFriend}
              online={isFriend && isUserOnline(target.id)}
            />
            <Text style={styles.name}>{target.full_name}</Text>
            <Text style={styles.handle}>@{target.username}</Text>
            {target.bio ? <Text style={styles.bio}>{target.bio}</Text> : null}
            <Text style={styles.metaLine}>
              {friendCount} {friendCount === 1 ? 'Friend' : 'Friends'} · Joined{' '}
              {formatMemberSince(target.created_at)}
            </Text>

            <View style={styles.primaryAction}>
              {isMe ? (
                <Button
                  title="Edit My Profile"
                  onPress={() => router.push('/edit-profile')}
                />
              ) : (
                <RelationshipButton
                  relationship={relationship}
                  loading={busy}
                  onAddFriend={handleAddFriend}
                  onCancelRequest={handleCancelRequest}
                  onAcceptRequest={handleAcceptRequest}
                  onRejectRequest={handleRejectRequest}
                  onMessage={handleMessage}
                  onUnblock={handleUnblock}
                />
              )}
            </View>

            {!isFriend && !isMe && relationship.state !== 'blocked' ? (
              <Text style={styles.privacyNote}>
                Messaging unlocks once you are friends.
              </Text>
            ) : null}
          </View>

          {!isMe && (isFriend || relationship.state !== 'blocked') ? (
            <View style={styles.group}>
              {isFriend ? (
                <>
                  <Pressable
                    onPress={handleRemoveFriend}
                    style={({ pressed }) => [styles.actionRow, pressed && styles.pressed]}
                  >
                    <UserMinus size={18} color={Colors.primaryText} />
                    <Text style={styles.actionRowText}>Remove Friend</Text>
                  </Pressable>
                  <View style={styles.divider} />
                </>
              ) : null}
              {relationship.state !== 'blocked' ? (
                <Pressable
                  onPress={handleBlock}
                  style={({ pressed }) => [styles.actionRow, pressed && styles.pressed]}
                >
                  <Ban size={18} color={Colors.error} />
                  <Text style={[styles.actionRowText, { color: Colors.error }]}>
                    Block @{target.username}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.secondaryBackground,
  },
  headerActions: {
    flexDirection: 'row',
    gap: 4,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    backgroundColor: Colors.secondaryBackground,
  },
  scrollContent: {
    paddingBottom: Spacing.xxxl,
  },
  heroSection: {
    backgroundColor: Colors.white,
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.xl,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  name: {
    fontFamily: Fonts.bold,
    fontSize: 22,
    color: Colors.primaryText,
    marginTop: Spacing.sm,
  },
  handle: {
    fontFamily: Fonts.medium,
    fontSize: 15,
    color: Colors.primary,
    marginTop: 2,
  },
  bio: {
    ...Typography.body,
    color: Colors.primaryText,
    textAlign: 'center',
    marginTop: Spacing.sm,
    maxWidth: 300,
  },
  metaLine: {
    ...Typography.caption,
    marginTop: Spacing.xs,
  },
  primaryAction: {
    width: '100%',
    marginTop: Spacing.md,
  },
  privacyNote: {
    ...Typography.caption,
    marginTop: Spacing.sm,
    textAlign: 'center',
  },
  group: {
    backgroundColor: Colors.white,
    marginTop: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: Spacing.md,
    paddingVertical: 15,
  },
  actionRowText: {
    fontFamily: Fonts.medium,
    fontSize: 15.5,
    color: Colors.primaryText,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.border,
    marginLeft: Spacing.md,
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
