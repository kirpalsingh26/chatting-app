import { CheckCircle2 } from 'lucide-react-native';
import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut } from 'react-native-reanimated';

import { Colors, Radius, Shadows, Spacing, Typography } from '@/constants/theme';

interface SuccessBannerProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  onHide?: () => void;
  durationMs?: number;
}

export function SuccessBanner({
  visible,
  title,
  subtitle,
  onHide,
  durationMs = 2800,
}: SuccessBannerProps) {
  useEffect(() => {
    if (!visible || !onHide) return;
    const timer = setTimeout(onHide, durationMs);
    return () => clearTimeout(timer);
  }, [visible, onHide, durationMs]);

  if (!visible) return null;

  return (
    <Animated.View
      entering={FadeIn.duration(200).easing(Easing.out(Easing.cubic))}
      exiting={FadeOut.duration(160)}
      style={[styles.wrapper, Shadows.card]}
    >
      <View style={styles.iconCircle}>
        <CheckCircle2 size={22} color={Colors.success} />
      </View>
      <View style={styles.textWrap}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.cardBackground,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: Radius.lg,
    padding: Spacing.sm,
    marginHorizontal: Spacing.md,
    marginBottom: Spacing.sm,
    gap: Spacing.sm,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.successLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textWrap: {
    flex: 1,
  },
  title: {
    ...Typography.bodyMedium,
    color: Colors.primaryText,
  },
  subtitle: {
    ...Typography.caption,
    color: Colors.secondaryText,
  },
});
