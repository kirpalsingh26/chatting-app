import { Image } from 'expo-image';
import {
  AlertCircle,
  Check,
  CheckCheck,
  Clock,
  ImageIcon,
} from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Colors, Fonts, Radius, Shadows, Spacing, Typography } from '@/constants/theme';
import { getSignedChatMediaUrl } from '@/services/storageService';
import { Message } from '@/types/domain';
import { formatMessageTime } from '@/utils/formatting';

interface ChatBubbleProps {
  message: Message;
  isMine: boolean;
  isFirstInGroup?: boolean;
  isLastInGroup?: boolean;
  onLongPress?: (message: Message) => void;
  onRetry?: (message: Message) => void;
}

function ChatMediaImage({
  mediaPath,
  onOpenPreview,
}: {
  mediaPath: string;
  onOpenPreview: (uri: string) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let mounted = true;
    setFailed(false);
    getSignedChatMediaUrl(mediaPath)
      .then((resolved) => {
        if (mounted) setUrl(resolved);
      })
      .catch(() => {
        if (mounted) setFailed(true);
      });
    return () => {
      mounted = false;
    };
  }, [mediaPath]);

  if (failed) {
    return (
      <View style={styles.imageFallback}>
        <ImageIcon size={22} color={Colors.secondaryText} />
        <Text style={styles.imageFallbackText}>Image unavailable</Text>
      </View>
    );
  }

  if (!url) {
    return (
      <View style={styles.imageLoading}>
        <ActivityIndicator size="small" color={Colors.primary} />
      </View>
    );
  }

  return (
    <Pressable onPress={() => onOpenPreview(url)}>
      <Image
        source={{ uri: url }}
        style={styles.chatImage}
        contentFit="cover"
        transition={160}
      />
    </Pressable>
  );
}

function DeliveryTicks({ message }: { message: Message }) {
  if (message.local_status === 'failed') {
    return <AlertCircle size={13} color="#FEE2E2" />;
  }
  if (message.local_status === 'sending') {
    return <Clock size={11} color="rgba(255,255,255,0.78)" />;
  }
  if (message.read_at) {
    return <CheckCheck size={14.5} color="#DCFCE7" strokeWidth={2.3} />;
  }
  if (message.delivered_at) {
    return <CheckCheck size={14.5} color="rgba(255,255,255,0.76)" />;
  }
  return <Check size={13.5} color="rgba(255,255,255,0.76)" />;
}

export function ChatBubble({
  message,
  isMine,
  isFirstInGroup = true,
  isLastInGroup = true,
  onLongPress,
  onRetry,
}: ChatBubbleProps) {
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const isDeleted = Boolean(message.deleted_at);

  const cornerStyle = isMine
    ? {
        borderTopRightRadius: isFirstInGroup ? 4 : 16,
        borderTopLeftRadius: 16,
        borderBottomLeftRadius: 16,
        borderBottomRightRadius: 16,
      }
    : {
        borderTopLeftRadius: isFirstInGroup ? 4 : 16,
        borderTopRightRadius: 16,
        borderBottomLeftRadius: 16,
        borderBottomRightRadius: 16,
      };

  return (
    <>
      <Animated.View
        entering={FadeIn.duration(140)}
        style={[
          styles.row,
          isMine ? styles.rowMine : styles.rowTheirs,
          {
            marginTop: isFirstInGroup ? 9 : 2.5,
            marginBottom: isLastInGroup ? 2 : 0,
          },
        ]}
      >
        <Pressable
          onLongPress={() => {
            if (!isDeleted) onLongPress?.(message);
          }}
          onPress={() => {
            if (message.local_status === 'failed') onRetry?.(message);
          }}
          delayLongPress={250}
          style={({ pressed }) => [
            styles.bubbleWrap,
            styles.bubble,
            isMine ? styles.bubbleMine : styles.bubbleTheirs,
            Shadows.subtle,
            cornerStyle,
            isDeleted && styles.bubbleDeleted,
            pressed && !isDeleted && styles.bubblePressed,
          ]}
        >
          {isDeleted ? (
            <Text
              style={[
                styles.deletedText,
                isMine ? styles.deletedMine : styles.deletedTheirs,
              ]}
            >
              This message was deleted
            </Text>
          ) : (
            <>
              {message.message_type === 'image' && message.media_url ? (
                <ChatMediaImage
                  mediaPath={message.media_url}
                  onOpenPreview={setPreviewUri}
                />
              ) : null}
              {message.content ? (
                <Text
                  style={[
                    styles.messageText,
                    isMine ? styles.textMine : styles.textTheirs,
                    message.message_type === 'image' && styles.captionSpacing,
                  ]}
                >
                  {message.content}
                </Text>
              ) : null}
            </>
          )}

          <View style={styles.metaRow}>
            <Text style={[styles.time, isMine ? styles.timeMine : styles.timeTheirs]}>
              {message.local_status === 'failed'
                ? 'Tap to retry'
                : formatMessageTime(message.created_at)}
            </Text>
            {isMine && !isDeleted ? <DeliveryTicks message={message} /> : null}
          </View>
        </Pressable>
      </Animated.View>

      <Modal
        visible={Boolean(previewUri)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewUri(null)}
      >
        <Pressable style={styles.previewModal} onPress={() => setPreviewUri(null)}>
          {previewUri ? (
            <Image
              source={{ uri: previewUri }}
              style={styles.previewImage}
              contentFit="contain"
            />
          ) : null}
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingHorizontal: Spacing.sm,
    flexDirection: 'row',
  },
  rowMine: {
    justifyContent: 'flex-end',
  },
  rowTheirs: {
    justifyContent: 'flex-start',
  },
  bubbleWrap: {
    maxWidth: '80%',
  },
  bubble: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 6,
  },
  bubbleMine: {
    backgroundColor: Colors.primary,
  },
  bubbleTheirs: {
    backgroundColor: Colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E8E3DC',
  },
  bubbleDeleted: {
    opacity: 0.78,
  },
  bubblePressed: {
    opacity: 0.9,
  },
  messageText: {
    fontFamily: Fonts.regular,
    fontSize: 15,
    lineHeight: 20.5,
  },
  textMine: {
    color: Colors.white,
  },
  textTheirs: {
    color: Colors.primaryText,
  },
  captionSpacing: {
    marginTop: 6,
  },
  deletedText: {
    ...Typography.caption,
    fontStyle: 'italic',
  },
  deletedMine: {
    color: 'rgba(255,255,255,0.88)',
  },
  deletedTheirs: {
    color: Colors.secondaryText,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 3.5,
    marginTop: 3,
  },
  time: {
    fontFamily: Fonts.regular,
    fontSize: 10.5,
  },
  timeMine: {
    color: 'rgba(255,255,255,0.82)',
  },
  timeTheirs: {
    color: Colors.secondaryText,
  },
  chatImage: {
    width: 224,
    height: 224,
    borderRadius: Radius.md,
    backgroundColor: Colors.secondaryBackground,
  },
  imageLoading: {
    width: 224,
    height: 176,
    borderRadius: Radius.md,
    backgroundColor: Colors.secondaryBackground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageFallback: {
    width: 224,
    height: 124,
    borderRadius: Radius.md,
    backgroundColor: Colors.secondaryBackground,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  imageFallbackText: {
    ...Typography.caption,
  },
  previewModal: {
    flex: 1,
    backgroundColor: 'rgba(24,24,27,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.md,
  },
  previewImage: {
    width: '100%',
    height: '82%',
  },
});
