import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  Ban,
  Camera,
  ChevronDown,
  ChevronLeft,
  Lock,
  MessageCircle,
  MoreVertical,
  Send,
  Smile,
  User,
  UserMinus,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AnimatedPressable } from '@/components/animations/AnimatedPressable';
import { ChatSkeleton } from '@/components/animations/SkeletonLoader';
import { TypingIndicator } from '@/components/animations/TypingIndicator';
import { ChatBubble } from '@/components/chat/ChatBubble';
import { EmojiBar } from '@/components/chat/EmojiBar';
import { Avatar } from '@/components/ui/Avatar';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Colors, Fonts, Radius, Shadows, Spacing, Typography } from '@/constants/theme';
import { useAppData } from '@/features/app/AppDataContext';
import { useAuth } from '@/features/auth/AuthContext';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import {
  enterActiveConversation,
  leaveActiveConversation,
} from '@/services/activeChatService';
import {
  deleteMessage,
  getConversationPeer,
  getMessagesPage,
  markConversationRead,
  sendImageMessage,
  sendTextMessage,
} from '@/services/chatService';
import {
  blockUser,
  getRelationshipInfo,
  removeFriend,
} from '@/services/friendsService';
import { PickedImageAsset } from '@/services/storageService';
import { Message, Profile } from '@/types/domain';
import {
  formatDateSeparator,
  isSameDay,
  normalizeError,
} from '@/utils/formatting';
import { triggerHaptic } from '@/utils/haptics';
import { validateImageUpload } from '@/utils/validation';

type ChatListItem =
  | { kind: 'date'; id: string; label: string }
  | { kind: 'message'; id: string; message: Message };

export default function IndividualChatScreen() {
  const { id: conversationId } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { isUserOnline, refreshBadges } = useAppData();

  const [peer, setPeer] = useState<Profile | null>(null);
  const [canMessage, setCanMessage] = useState(true);
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [text, setText] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const listRef = useRef<FlatList<ChatListItem>>(null);
  const isNearBottomRef = useRef(true);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastBroadcastTypingRef = useRef<number>(0);
  const typingChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const hasTextAnim = useSharedValue(0);
  useEffect(() => {
    const active = text.trim().length > 0 ? 1 : 0;
    hasTextAnim.value = withTiming(active, { duration: 150 });
  }, [text, hasTextAnim]);

  const sendBtnAnimStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      hasTextAnim.value,
      [0, 1],
      ['#FFD0B8', Colors.primary]
    ),
    transform: [
      {
        scale: withTiming(hasTextAnim.value > 0.5 ? 1 : 0.94, {
          duration: 140,
          easing: Easing.out(Easing.quad),
        }),
      },
    ],
  }));

  const handleListScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const distanceFromBottom =
      contentSize.height - layoutMeasurement.height - contentOffset.y;
    const nearBottom = distanceFromBottom < 120;
    isNearBottomRef.current = nearBottom;
    setShowScrollBottom(distanceFromBottom > 240);
  };

  const loadInitial = useCallback(async () => {
    if (!conversationId || !user || !isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const [peerProf, page] = await Promise.all([
        getConversationPeer(String(conversationId), user.id),
        getMessagesPage(String(conversationId), { limit: 35 }),
      ]);

      setPeer(peerProf);
      setMessages(page.messages);
      setHasMore(page.hasMore);

      if (peerProf) {
        const rel = await getRelationshipInfo(user.id, peerProf.id);
        setCanMessage(rel.state === 'friends');
      } else {
        setCanMessage(false);
      }

      await markConversationRead(String(conversationId));
      refreshBadges();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setLoading(false);
    }
  }, [conversationId, user, refreshBadges]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  // Register active conversation while this chat screen is focused; clear on blur/unmount
  useFocusEffect(
    useCallback(() => {
      if (!conversationId || !user || !isSupabaseConfigured) return;
      const activeId = String(conversationId);
      enterActiveConversation(activeId).catch(() => {});

      return () => {
        leaveActiveConversation(activeId).catch(() => {});
      };
    }, [conversationId, user])
  );

  // Realtime messages & typing indicator
  useEffect(() => {
    if (!conversationId || !user || !isSupabaseConfigured) return;

    const msgChannel = supabase
      .channel(`chat-messages:${conversationId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const incoming = payload.new as Message;
          setMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            return [...prev, incoming];
          });

          if (incoming.sender_id !== user.id) {
            setPeerTyping(false);
            markConversationRead(String(conversationId)).catch(() => {});
            refreshBadges();
          }
          setTimeout(() => {
            listRef.current?.scrollToEnd({ animated: true });
          }, 80);
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const updated = payload.new as Message;
          setMessages((prev) =>
            prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m))
          );
        }
      )
      .subscribe();

    const typingChannel = supabase.channel(`typing:${conversationId}`);
    typingChannel
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (payload?.userId && payload.userId !== user.id) {
          setPeerTyping(Boolean(payload.isTyping));
          if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
          if (payload.isTyping) {
            typingTimeoutRef.current = setTimeout(() => {
              setPeerTyping(false);
            }, 3000);
          }
        }
      })
      .subscribe();

    typingChannelRef.current = typingChannel;

    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      supabase.removeChannel(msgChannel);
      supabase.removeChannel(typingChannel);
      typingChannelRef.current = null;
    };
  }, [conversationId, user, refreshBadges]);

  const broadcastTyping = (isTyping: boolean) => {
    if (!typingChannelRef.current || !user || !canMessage) return;
    const now = Date.now();
    if (isTyping && now - lastBroadcastTypingRef.current < 1200) return;
    lastBroadcastTypingRef.current = now;

    typingChannelRef.current.send({
      type: 'broadcast',
      event: 'typing',
      payload: { userId: user.id, isTyping },
    });
  };

  const handleLoadEarlier = async () => {
    if (!hasMore || loadingMore || messages.length === 0 || !conversationId) return;
    setLoadingMore(true);
    try {
      const oldest = messages[0].created_at;
      const page = await getMessagesPage(String(conversationId), {
        limit: 30,
        beforeIso: oldest,
      });
      setMessages((prev) => {
        const existingIds = new Set(prev.map((m) => m.id));
        const uniqueOlder = page.messages.filter((m) => !existingIds.has(m.id));
        return [...uniqueOlder, ...prev];
      });
      setHasMore(page.hasMore);
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setLoadingMore(false);
    }
  };

  const handleSendText = async () => {
    if (!user || !conversationId || !canMessage) return;
    const trimmed = text.trim();
    if (!trimmed) return;

    setError(null);
    setText('');
    setShowEmoji(false);
    broadcastTyping(false);
    await triggerHaptic('light');

    const localId = `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const nowIso = new Date().toISOString();
    const optimistic: Message = {
      id: localId,
      local_id: localId,
      conversation_id: String(conversationId),
      sender_id: user.id,
      content: trimmed,
      message_type: 'text',
      media_url: null,
      created_at: nowIso,
      updated_at: nowIso,
      delivered_at: null,
      read_at: null,
      deleted_at: null,
      local_status: 'sending',
    };

    setMessages((prev) => [...prev, optimistic]);
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 60);

    try {
      const saved = await sendTextMessage(String(conversationId), user.id, trimmed);
      setMessages((prev) => {
        const alreadyInsertedByRealtime = prev.some((m) => m.id === saved.id);
        if (alreadyInsertedByRealtime) {
          return prev.filter((m) => m.local_id !== localId);
        }
        return prev.map((m) =>
          m.local_id === localId ? { ...saved, local_status: 'sent' } : m
        );
      });
      refreshBadges();
    } catch (err) {
      await triggerHaptic('error');
      setError(normalizeError(err));
      setMessages((prev) =>
        prev.map((m) =>
          m.local_id === localId ? { ...m, local_status: 'failed' } : m
        )
      );
    }
  };

  const handleRetryFailed = async (failedMsg: Message) => {
    if (!user || !conversationId || failedMsg.message_type !== 'text' || !failedMsg.content) {
      return;
    }
    setMessages((prev) =>
      prev.map((m) => (m.id === failedMsg.id ? { ...m, local_status: 'sending' } : m))
    );
    try {
      const saved = await sendTextMessage(
        String(conversationId),
        user.id,
        failedMsg.content
      );
      setMessages((prev) => {
        const hasReal = prev.some((m) => m.id === saved.id);
        if (hasReal) return prev.filter((m) => m.id !== failedMsg.id);
        return prev.map((m) =>
          m.id === failedMsg.id ? { ...saved, local_status: 'sent' } : m
        );
      });
    } catch (err) {
      setError(normalizeError(err));
      setMessages((prev) =>
        prev.map((m) => (m.id === failedMsg.id ? { ...m, local_status: 'failed' } : m))
      );
    }
  };

  const handlePickImage = async () => {
    if (!user || !conversationId || !canMessage) return;
    setError(null);

    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError('Photo library permission is needed to send images.');
      return;
    }

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });

    if (res.canceled || !res.assets?.[0]) return;
    const picked = res.assets[0];
    const asset: PickedImageAsset = {
      uri: picked.uri,
      fileSize: picked.fileSize,
      mimeType: picked.mimeType,
    };

    const validationErr = validateImageUpload(asset);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setUploadingImage(true);
    try {
      const saved = await sendImageMessage(String(conversationId), user.id, asset);
      await triggerHaptic('success');
      setMessages((prev) =>
        prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]
      );
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (err) {
      await triggerHaptic('error');
      setError(normalizeError(err));
    } finally {
      setUploadingImage(false);
    }
  };

  const handleLongPressMessage = (msg: Message) => {
    if (!user || msg.sender_id !== user.id || msg.local_status === 'sending') return;
    Alert.alert('Delete Message', 'Delete this message for everyone?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteMessage(msg.id);
            await triggerHaptic('light');
            setMessages((prev) =>
              prev.map((m) =>
                m.id === msg.id
                  ? {
                      ...m,
                      deleted_at: new Date().toISOString(),
                      content: null,
                      media_url: null,
                    }
                  : m
              )
            );
          } catch (err) {
            setError(normalizeError(err));
          }
        },
      },
    ]);
  };

  const handleRemoveFriend = () => {
    if (!peer) return;
    setMenuOpen(false);
    Alert.alert(
      'Remove Friend',
      `Remove ${peer.full_name} from your friends? Messaging will be disabled.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await removeFriend(peer.id);
              setCanMessage(false);
              refreshBadges();
            } catch (err) {
              setError(normalizeError(err));
            }
          },
        },
      ]
    );
  };

  const handleBlockUser = () => {
    if (!peer) return;
    setMenuOpen(false);
    Alert.alert(
      'Block User',
      `Block @${peer.username}? They will no longer be able to contact you.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block',
          style: 'destructive',
          onPress: async () => {
            try {
              await blockUser(peer.id);
              setCanMessage(false);
              refreshBadges();
              router.back();
            } catch (err) {
              setError(normalizeError(err));
            }
          },
        },
      ]
    );
  };

  const listItems = useMemo<ChatListItem[]>(() => {
    const items: ChatListItem[] = [];
    for (let i = 0; i < messages.length; i += 1) {
      const msg = messages[i];
      const prev = i > 0 ? messages[i - 1] : null;
      if (!prev || !isSameDay(prev.created_at, msg.created_at)) {
        items.push({
          kind: 'date',
          id: `date_${msg.created_at.slice(0, 10)}_${i}`,
          label: formatDateSeparator(msg.created_at),
        });
      }
      items.push({ kind: 'message', id: msg.local_id ?? msg.id, message: msg });
    }
    return items;
  }, [messages]);

  const peerOnline = peer ? isUserOnline(peer.id) : false;

  return (
    <View style={styles.root}>
      {/* Chat Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, Spacing.sm) }]}>
        <AnimatedPressable onPress={() => router.back()} style={styles.backBtn}>
          <ChevronLeft size={24} color={Colors.primaryText} />
        </AnimatedPressable>

        <AnimatedPressable
          onPress={() => peer && router.push(`/profile/${peer.username}`)}
          style={styles.peerHeaderTap}
        >
          <Avatar
            uri={peer?.avatar_url}
            name={peer?.full_name}
            size={40}
            showPresence={canMessage}
            online={peerOnline}
          />
          <View style={styles.peerMeta}>
            <Text style={styles.peerName} numberOfLines={1}>
              {peer?.full_name ?? 'Chat'}
            </Text>
            <Text
              style={[
                styles.peerStatus,
                peerTyping
                  ? styles.peerStatusTyping
                  : peerOnline && canMessage
                  ? styles.peerStatusOnline
                  : undefined,
              ]}
              numberOfLines={1}
            >
              {peerTyping
                ? 'typing...'
                : peer
                ? peerOnline && canMessage
                  ? 'online'
                  : `@${peer.username} · offline`
                : 'Loading...'}
            </Text>
          </View>
        </AnimatedPressable>

        <AnimatedPressable onPress={() => setMenuOpen(true)} style={styles.moreBtn}>
          <MoreVertical size={20} color={Colors.primaryText} />
        </AnimatedPressable>
      </View>

      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
      >
        {loading ? (
          <ChatSkeleton />
        ) : (
          <View style={styles.flex}>
            <FlatList
              ref={listRef}
              data={listItems}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.messagesList}
              onScroll={handleListScroll}
              scrollEventThrottle={32}
              onContentSizeChange={() => {
                if (messages.length > 0 && !loadingMore && isNearBottomRef.current) {
                  listRef.current?.scrollToEnd({ animated: false });
                }
              }}
            ListHeaderComponent={
              hasMore ? (
                <View style={styles.loadMoreWrap}>
                  <Button
                    title={loadingMore ? 'Loading...' : 'Load earlier messages'}
                    onPress={handleLoadEarlier}
                    loading={loadingMore}
                    variant="secondary"
                    size="sm"
                    fullWidth={false}
                  />
                </View>
              ) : undefined
            }
            renderItem={({ item, index }) => {
              if (item.kind === 'date') {
                return (
                  <View style={styles.datePillWrap}>
                    <View style={styles.datePill}>
                      <Text style={styles.dateText}>{item.label}</Text>
                    </View>
                  </View>
                );
              }

              const prevItem = index > 0 ? listItems[index - 1] : null;
              const nextItem = index < listItems.length - 1 ? listItems[index + 1] : null;
              const prevMsg = prevItem?.kind === 'message' ? prevItem.message : null;
              const nextMsg = nextItem?.kind === 'message' ? nextItem.message : null;

              const sameAsPrev =
                Boolean(prevMsg) &&
                prevMsg!.sender_id === item.message.sender_id &&
                Math.abs(
                  new Date(item.message.created_at).getTime() -
                    new Date(prevMsg!.created_at).getTime()
                ) < 120_000;

              const sameAsNext =
                Boolean(nextMsg) &&
                nextMsg!.sender_id === item.message.sender_id &&
                Math.abs(
                  new Date(nextMsg!.created_at).getTime() -
                    new Date(item.message.created_at).getTime()
                ) < 120_000;

              return (
                <ChatBubble
                  message={item.message}
                  isMine={item.message.sender_id === user?.id}
                  isFirstInGroup={!sameAsPrev}
                  isLastInGroup={!sameAsNext}
                  onLongPress={handleLongPressMessage}
                  onRetry={handleRetryFailed}
                />
              );
            }}
            ListFooterComponent={
              peerTyping ? (
                <View style={styles.typingWrap}>
                  <TypingIndicator />
                </View>
              ) : undefined
            }
              ListEmptyComponent={
                <EmptyState
                  icon={<MessageCircle size={28} color={Colors.primary} />}
                  title={`Say hello to ${peer?.full_name ?? 'your friend'}`}
                  description="Your messages are private between the two of you."
                />
              }
            />
            {showScrollBottom ? (
              <Animated.View
                entering={FadeIn.duration(150)}
                exiting={FadeOut.duration(120)}
                style={styles.scrollBottomWrap}
              >
                <Pressable
                  onPress={() => listRef.current?.scrollToEnd({ animated: true })}
                  style={[styles.scrollBottomBtn, Shadows.card]}
                  accessibilityLabel="Scroll to latest message"
                >
                  <ChevronDown size={20} color={Colors.primaryText} />
                </Pressable>
              </Animated.View>
            ) : null}
          </View>
        )}

        {!canMessage ? (
          <View
            style={[
              styles.lockedBar,
              { paddingBottom: Math.max(insets.bottom, Spacing.md) },
            ]}
          >
            <Lock size={16} color={Colors.secondaryText} />
            <Text style={styles.lockedText}>
              Messaging is available only between accepted friends.
            </Text>
          </View>
        ) : (
          <>
            <EmojiBar
              visible={showEmoji}
              onSelect={(emoji) => setText((prev) => `${prev}${emoji}`)}
            />
            <View
              style={[
                styles.composer,
                { paddingBottom: Math.max(insets.bottom + 4, Spacing.sm) },
              ]}
            >
              <View style={[styles.composerPill, Shadows.subtle]}>
                <AnimatedPressable
                  onPress={() => setShowEmoji((v) => !v)}
                  style={[styles.pillToolBtn, showEmoji && styles.toolBtnActive]}
                  accessibilityLabel="Toggle emojis"
                >
                  <Smile
                    size={21}
                    color={showEmoji ? Colors.primary : Colors.secondaryText}
                  />
                </AnimatedPressable>

                <TextInput
                  value={text}
                  onChangeText={(val) => {
                    setText(val);
                    broadcastTyping(val.trim().length > 0);
                  }}
                  placeholder="Message"
                  placeholderTextColor={Colors.secondaryText}
                  multiline
                  maxLength={4000}
                  style={styles.input}
                />

                <AnimatedPressable
                  onPress={handlePickImage}
                  disabled={uploadingImage}
                  style={styles.pillToolBtn}
                  accessibilityLabel="Attach image"
                >
                  {uploadingImage ? (
                    <ActivityIndicator size="small" color={Colors.primary} />
                  ) : (
                    <Camera size={20} color={Colors.secondaryText} />
                  )}
                </AnimatedPressable>
              </View>

              <AnimatedPressable
                onPress={handleSendText}
                disabled={!text.trim()}
                accessibilityLabel="Send message"
              >
                <Animated.View
                  style={[
                    styles.sendBtn,
                    text.trim().length > 0 && Shadows.floating,
                    sendBtnAnimStyle,
                  ]}
                >
                  <Send size={18} color={Colors.white} />
                </Animated.View>
              </AnimatedPressable>
            </View>
          </>
        )}
      </KeyboardAvoidingView>

      <BottomSheetModal
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        title={peer ? peer.full_name : 'Chat Options'}
      >
        {peer ? (
          <View style={styles.sheetActions}>
            <Button
              title="View Profile"
              variant="secondary"
              onPress={() => {
                setMenuOpen(false);
                router.push(`/profile/${peer.username}`);
              }}
              leftIcon={<User size={18} color={Colors.primary} />}
            />
            {canMessage ? (
              <Button
                title="Remove Friend"
                variant="outline"
                onPress={handleRemoveFriend}
                leftIcon={<UserMinus size={18} color={Colors.primaryText} />}
              />
            ) : null}
            <Button
              title="Block User"
              variant="danger"
              onPress={handleBlockUser}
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
    backgroundColor: Colors.chatCanvas,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
    paddingHorizontal: Spacing.sm,
    paddingBottom: 10,
    gap: Spacing.xs,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  peerHeaderTap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  peerMeta: {
    flex: 1,
  },
  peerName: {
    fontFamily: Fonts.semiBold,
    fontSize: 16.5,
    color: Colors.primaryText,
  },
  peerStatus: {
    ...Typography.small,
    color: Colors.secondaryText,
  },
  peerStatusOnline: {
    color: Colors.success,
    fontFamily: Fonts.medium,
  },
  peerStatusTyping: {
    color: Colors.primary,
    fontFamily: Fonts.medium,
  },
  moreBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messagesList: {
    paddingVertical: Spacing.sm,
    flexGrow: 1,
  },
  loadMoreWrap: {
    alignItems: 'center',
    paddingVertical: Spacing.sm,
  },
  datePillWrap: {
    alignItems: 'center',
    marginVertical: Spacing.sm,
  },
  datePill: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E5DFD7',
    borderRadius: Radius.full,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  dateText: {
    fontFamily: Fonts.medium,
    fontSize: 11.5,
    color: Colors.secondaryText,
  },
  typingWrap: {
    paddingHorizontal: Spacing.sm,
    marginTop: 4,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: 'transparent',
    paddingHorizontal: Spacing.sm,
    paddingTop: 6,
    gap: 8,
  },
  composerPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: Colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E5DFD7',
    borderRadius: 24,
    paddingHorizontal: 6,
    paddingVertical: 4,
    minHeight: 46,
    maxHeight: 120,
    gap: 2,
  },
  pillToolBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolBtnActive: {
    backgroundColor: Colors.primaryLight,
  },
  input: {
    flex: 1,
    fontFamily: Fonts.regular,
    fontSize: 15.5,
    color: Colors.primaryText,
    paddingVertical: Platform.OS === 'ios' ? 8 : 6,
    paddingHorizontal: 4,
    maxHeight: 100,
  },
  sendBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBottomWrap: {
    position: 'absolute',
    right: Spacing.md,
    bottom: Spacing.md,
  },
  scrollBottomBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.white,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    padding: Spacing.md,
  },
  lockedText: {
    ...Typography.captionMedium,
  },
  errorBanner: {
    backgroundColor: Colors.errorLight,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
  },
  errorText: {
    ...Typography.captionMedium,
    color: Colors.error,
  },
  sheetActions: {
    gap: Spacing.sm,
  },
});
