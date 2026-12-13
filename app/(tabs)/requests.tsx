import { useFocusEffect, useRouter } from 'expo-router';
import { Check, Clock, UserPlus, X } from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { ListSkeleton } from '@/components/animations/SkeletonLoader';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ListRow } from '@/components/ui/ListRow';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { ToastPill } from '@/components/ui/ToastPill';
import { Colors, Fonts, Radius, Shadows, Spacing, Typography } from '@/constants/theme';
import { useAppData } from '@/features/app/AppDataContext';
import { useAuth } from '@/features/auth/AuthContext';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import {
  cancelFriendRequest,
  getFriendRequests,
  respondFriendRequest,
} from '@/services/friendsService';
import { FriendRequest } from '@/types/domain';
import { formatChatTimestamp, normalizeError } from '@/utils/formatting';
import { triggerHaptic } from '@/utils/haptics';

type Segment = 'incoming' | 'outgoing';

export default function RequestsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { refreshBadges } = useAppData();

  const [segment, setSegment] = useState<Segment>('incoming');
  const [trackWidth, setTrackWidth] = useState(0);
  const [incoming, setIncoming] = useState<FriendRequest[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [acceptedToast, setAcceptedToast] = useState<{
    message: string;
    conversationId: string | null;
  } | null>(null);

  const hasLoadedRef = useRef(false);
  const indicatorX = useSharedValue(0);

  const switchSegment = (next: Segment) => {
    triggerHaptic('light');
    setSegment(next);
    if (trackWidth > 0) {
      const tabWidth = (trackWidth - 6) / 2;
      indicatorX.value = withTiming(next === 'incoming' ? 0 : tabWidth, {
        duration: 200,
        easing: Easing.out(Easing.cubic),
      });
    }
  };

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: indicatorX.value }],
  }));

  const loadRequests = useCallback(
    async (silent = false) => {
      if (!user || !isSupabaseConfigured) {
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await getFriendRequests(user.id);
        hasLoadedRef.current = true;
        setIncoming(res.incoming);
        setOutgoing(res.outgoing);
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
      loadRequests(hasLoadedRef.current);
    }, [loadRequests])
  );

  useEffect(() => {
    if (!user || !isSupabaseConfigured) return;
    const channel = supabase
      .channel(`requests-tab:${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'friend_requests' },
        () => {
          loadRequests(true);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, loadRequests]);

  const handleRespond = async (req: FriendRequest, action: 'accept' | 'reject') => {
    setBusyRequestId(req.id);
    setError(null);
    try {
      const result = await respondFriendRequest(req.id, action);
      setIncoming((prev) => prev.filter((item) => item.id !== req.id));
      refreshBadges();

      if (action === 'accept') {
        await triggerHaptic('success');
        setAcceptedToast({
          message: `Friends with ${req.sender?.full_name ?? 'user'}`,
          conversationId: result.conversation_id,
        });
      } else {
        await triggerHaptic('light');
      }
    } catch (err) {
      await triggerHaptic('error');
      setError(normalizeError(err));
    } finally {
      setBusyRequestId(null);
    }
  };

  const handleCancel = async (req: FriendRequest) => {
    setBusyRequestId(req.id);
    setError(null);
    try {
      await cancelFriendRequest(req.id);
      await triggerHaptic('light');
      setOutgoing((prev) => prev.filter((item) => item.id !== req.id));
      refreshBadges();
    } catch (err) {
      await triggerHaptic('error');
      setError(normalizeError(err));
    } finally {
      setBusyRequestId(null);
    }
  };

  const activeData = segment === 'incoming' ? incoming : outgoing;
  const tabWidth = trackWidth > 0 ? (trackWidth - 6) / 2 : 0;

  return (
    <View style={styles.root}>
      <ToastPill
        visible={Boolean(acceptedToast)}
        message={acceptedToast?.message ?? ''}
        actionLabel={acceptedToast?.conversationId ? 'Message' : undefined}
        onAction={() => {
          if (acceptedToast?.conversationId) {
            router.push(`/chat/${acceptedToast.conversationId}`);
          }
        }}
        onHide={() => setAcceptedToast(null)}
      />

      <ScreenHeader title="Requests" largeTitle />

      <View style={styles.segmentWrap}>
        <View
          style={styles.segmentTrack}
          onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
        >
          {tabWidth > 0 ? (
            <Animated.View
              style={[
                styles.slidingPill,
                Shadows.subtle,
                { width: tabWidth },
                indicatorStyle,
              ]}
            />
          ) : null}

          <Pressable
            onPress={() => switchSegment('incoming')}
            style={styles.segmentTab}
          >
            <Text
              style={[
                styles.segmentText,
                segment === 'incoming' && styles.segmentTextActive,
              ]}
            >
              Incoming{incoming.length > 0 ? ` (${incoming.length})` : ''}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => switchSegment('outgoing')}
            style={styles.segmentTab}
          >
            <Text
              style={[
                styles.segmentText,
                segment === 'outgoing' && styles.segmentTextActive,
              ]}
            >
              Sent{outgoing.length > 0 ? ` (${outgoing.length})` : ''}
            </Text>
          </Pressable>
        </View>
      </View>

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {loading ? (
        <ListSkeleton count={5} />
      ) : (
        <FlatList
          data={activeData}
          keyExtractor={(item) => item.id}
          contentContainerStyle={
            activeData.length === 0 ? styles.emptyContainer : styles.listContent
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadRequests(true);
              }}
              tintColor={Colors.primary}
            />
          }
          renderItem={({ item, index }) => {
            const person = segment === 'incoming' ? item.sender : item.receiver;
            return (
              <ListRow
                onPress={() =>
                  person?.username && router.push(`/profile/${person.username}`)
                }
                showDivider={index < activeData.length - 1}
                dividerInset={78}
                left={
                  <Avatar
                    uri={person?.avatar_url}
                    name={person?.full_name}
                    size={50}
                  />
                }
                right={
                  segment === 'incoming' ? (
                    <View style={styles.incomingActions}>
                      <Pressable
                        onPress={() => handleRespond(item, 'accept')}
                        disabled={busyRequestId === item.id}
                        style={({ pressed }) => [
                          styles.acceptPill,
                          pressed && { opacity: 0.85 },
                        ]}
                        accessibilityLabel="Accept request"
                      >
                        <Check size={15} color={Colors.white} strokeWidth={2.5} />
                        <Text style={styles.acceptText}>Accept</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => handleRespond(item, 'reject')}
                        disabled={busyRequestId === item.id}
                        style={({ pressed }) => [
                          styles.rejectCircle,
                          pressed && { backgroundColor: Colors.border },
                        ]}
                        accessibilityLabel="Decline request"
                      >
                        <X size={16} color={Colors.secondaryText} />
                      </Pressable>
                    </View>
                  ) : (
                    <Button
                      title="Cancel"
                      onPress={() => handleCancel(item)}
                      loading={busyRequestId === item.id}
                      variant="outline"
                      size="sm"
                      fullWidth={false}
                    />
                  )
                }
              >
                <Text style={styles.name} numberOfLines={1}>
                  {person?.full_name ?? 'User'}
                </Text>
                <Text style={styles.username} numberOfLines={1}>
                  @{person?.username ?? 'user'} · {formatChatTimestamp(item.created_at)}
                </Text>
                {segment === 'outgoing' ? (
                  <View style={styles.pendingRow}>
                    <Clock size={12} color={Colors.warning} />
                    <Text style={styles.pendingText}>Pending</Text>
                  </View>
                ) : null}
              </ListRow>
            );
          }}
          ListEmptyComponent={
            <EmptyState
              icon={<UserPlus size={28} color={Colors.primary} />}
              title={
                segment === 'incoming' ? 'No incoming requests' : 'No sent requests'
              }
              description={
                segment === 'incoming'
                  ? 'When someone wants to connect with you, their request appears here.'
                  : 'Find people in Discover and tap Add Friend.'
              }
              actionLabel={segment === 'outgoing' ? 'Discover People' : undefined}
              onAction={
                segment === 'outgoing'
                  ? () => router.push('/(tabs)/discover')
                  : undefined
              }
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
  segmentWrap: {
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  segmentTrack: {
    flexDirection: 'row',
    position: 'relative',
    backgroundColor: Colors.secondaryBackground,
    borderRadius: Radius.md,
    padding: 3,
  },
  slidingPill: {
    position: 'absolute',
    top: 3,
    bottom: 3,
    left: 3,
    backgroundColor: Colors.white,
    borderRadius: Radius.sm,
  },
  segmentTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    zIndex: 1,
  },
  segmentText: {
    fontFamily: Fonts.medium,
    fontSize: 13.5,
    color: Colors.secondaryText,
  },
  segmentTextActive: {
    fontFamily: Fonts.semiBold,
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
  pendingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  pendingText: {
    ...Typography.small,
    color: Colors.warning,
  },
  incomingActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  acceptPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.primary,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: Radius.full,
  },
  acceptText: {
    fontFamily: Fonts.semiBold,
    fontSize: 13,
    color: Colors.white,
  },
  rejectCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.secondaryBackground,
    alignItems: 'center',
    justifyContent: 'center',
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
