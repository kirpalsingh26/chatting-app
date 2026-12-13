import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { Colors } from '@/constants/theme';

interface PulseDotProps {
  online?: boolean;
  size?: number;
  borderColor?: string;
}

export function PulseDot({
  online = true,
  size = 12,
  borderColor = Colors.white,
}: PulseDotProps) {
  const pulse = useSharedValue(1);
  const pulseOpacity = useSharedValue(0.65);

  useEffect(() => {
    if (!online) return;
    pulse.value = withRepeat(
      withTiming(1.85, { duration: 1500, easing: Easing.out(Easing.ease) }),
      -1,
      false
    );
    pulseOpacity.value = withRepeat(
      withTiming(0, { duration: 1500, easing: Easing.out(Easing.ease) }),
      -1,
      false
    );
  }, [online, pulse, pulseOpacity]);

  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
    opacity: pulseOpacity.value,
  }));

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      {online ? (
        <Animated.View
          style={[
            styles.ring,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: Colors.success,
            },
            ringStyle,
          ]}
        />
      ) : null}
      <View
        style={[
          styles.dot,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: online ? Colors.success : '#CBD5E1',
            borderColor,
            borderWidth: 2,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
  },
  dot: {
    position: 'relative',
  },
});
