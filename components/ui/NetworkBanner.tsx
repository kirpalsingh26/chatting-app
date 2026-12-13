import { WifiOff } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';

import { Colors, Spacing, Typography } from '@/constants/theme';

interface NetworkBannerProps {
  isConnected: boolean;
}

export function NetworkBanner({ isConnected }: NetworkBannerProps) {
  if (isConnected) return null;

  return (
    <Animated.View
      entering={FadeInUp.duration(200)}
      exiting={FadeOutUp.duration(200)}
      style={styles.banner}
    >
      <WifiOff size={15} color={Colors.warning} />
      <Text style={styles.text}>
        You are offline. Messages will sync once connected.
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.warningLight,
    borderBottomWidth: 1,
    borderBottomColor: '#FDE68A',
    paddingVertical: 8,
    paddingHorizontal: Spacing.md,
  },
  text: {
    ...Typography.captionMedium,
    color: '#92400E',
  },
});
