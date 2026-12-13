import { CheckCircle2 } from 'lucide-react-native';
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, Fonts, Radius, Shadows, Spacing } from '@/constants/theme';

interface ToastPillProps {
  visible: boolean;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onHide: () => void;
  durationMs?: number;
}

export function ToastPill({
  visible,
  message,
  actionLabel,
  onAction,
  onHide,
  durationMs = 2600,
}: ToastPillProps) {
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(onHide, durationMs);
    return () => clearTimeout(timer);
  }, [visible, onHide, durationMs]);

  if (!visible) return null;

  return (
    <Animated.View
      entering={FadeIn.duration(180).easing(Easing.out(Easing.cubic))}
      exiting={FadeOut.duration(150)}
      style={[
        styles.wrapper,
        { top: Math.max(insets.top + 8, 16) },
      ]}
      pointerEvents="box-none"
    >
      <View style={[styles.pill, Shadows.card]}>
        <CheckCircle2 size={17} color={Colors.success} />
        <Text style={styles.message} numberOfLines={1}>
          {message}
        </Text>
        {actionLabel && onAction ? (
          <Pressable
            onPress={() => {
              onHide();
              onAction();
            }}
            hitSlop={8}
            style={styles.actionBtn}
          >
            <Text style={styles.actionText}>{actionLabel}</Text>
          </Pressable>
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: Spacing.md,
    right: Spacing.md,
    zIndex: 50,
    alignItems: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.full,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxWidth: '100%',
  },
  message: {
    fontFamily: Fonts.medium,
    fontSize: 13.5,
    color: Colors.primaryText,
    flexShrink: 1,
  },
  actionBtn: {
    marginLeft: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Colors.primaryLight,
  },
  actionText: {
    fontFamily: Fonts.semiBold,
    fontSize: 12.5,
    color: Colors.primary,
  },
});
