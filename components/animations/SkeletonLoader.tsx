import React, { useEffect } from 'react';
import { DimensionValue, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { Colors, Radius, Spacing } from '@/constants/theme';

interface SkeletonBoxProps {
  width: DimensionValue;
  height: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

export function SkeletonBox({
  width,
  height,
  borderRadius = Radius.sm,
  style,
}: SkeletonBoxProps) {
  const opacity = useSharedValue(0.45);

  useEffect(() => {
    opacity.value = withRepeat(
      withSequence(
        withTiming(0.92, { duration: 750 }),
        withTiming(0.45, { duration: 750 })
      ),
      -1,
      false
    );
  }, [opacity]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: '#ECEEF3',
        },
        animatedStyle,
        style,
      ]}
    />
  );
}

export function ListSkeleton({ count = 6 }: { count?: number }) {
  return (
    <View style={styles.container}>
      {Array.from({ length: count }).map((_, index) => (
        <View key={index}>
          <View style={styles.row}>
            <SkeletonBox width={50} height={50} borderRadius={25} />
            <View style={styles.lines}>
              <SkeletonBox width="46%" height={15} />
              <SkeletonBox width="72%" height={12} />
            </View>
          </View>
          {index < count - 1 ? <View style={styles.divider} /> : null}
        </View>
      ))}
    </View>
  );
}

const CHAT_SKELETON_ITEMS: Array<{ mine: boolean; width: DimensionValue; height: number }> = [
  { mine: false, width: '58%', height: 40 },
  { mine: false, width: '42%', height: 36 },
  { mine: true, width: '64%', height: 42 },
  { mine: false, width: '70%', height: 54 },
  { mine: true, width: '48%', height: 38 },
  { mine: true, width: '34%', height: 36 },
  { mine: false, width: '54%', height: 40 },
];

export function ChatSkeleton() {
  return (
    <View style={styles.chatContainer}>
      {CHAT_SKELETON_ITEMS.map((item, idx) => (
        <View
          key={idx}
          style={[
            styles.chatRow,
            item.mine ? styles.chatRight : styles.chatLeft,
          ]}
        >
          <SkeletonBox
            width={item.width}
            height={item.height}
            borderRadius={18}
            style={item.mine ? styles.mineTint : styles.theirTint}
          />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.white,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    gap: 12,
  },
  lines: {
    flex: 1,
    gap: 8,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.border,
    marginLeft: 78,
  },
  chatContainer: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.md,
    gap: 10,
  },
  chatRow: {
    flexDirection: 'row',
  },
  chatRight: {
    justifyContent: 'flex-end',
  },
  chatLeft: {
    justifyContent: 'flex-start',
  },
  mineTint: {
    backgroundColor: '#FFE4D4',
  },
  theirTint: {
    backgroundColor: '#ECEAE6',
  },
});
