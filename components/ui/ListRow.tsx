import React from 'react';
import { Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

import { Colors, Spacing } from '@/constants/theme';

interface ListRowProps {
  left?: React.ReactNode;
  children: React.ReactNode;
  right?: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  showDivider?: boolean;
  dividerInset?: number;
  style?: StyleProp<ViewStyle>;
  highlighted?: boolean;
}

export function ListRow({
  left,
  children,
  right,
  onPress,
  onLongPress,
  showDivider = true,
  dividerInset = 76,
  style,
  highlighted = false,
}: ListRowProps) {
  return (
    <View style={[styles.outer, highlighted && styles.highlighted]}>
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        disabled={!onPress && !onLongPress}
        style={({ pressed }) => [
          styles.row,
          pressed && (onPress || onLongPress) ? styles.pressed : null,
          style,
        ]}
      >
        {left ? <View style={styles.left}>{left}</View> : null}
        <View style={styles.center}>{children}</View>
        {right ? <View style={styles.right}>{right}</View> : null}
      </Pressable>
      {showDivider ? (
        <View style={[styles.divider, { marginLeft: dividerInset }]} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    backgroundColor: Colors.white,
  },
  highlighted: {
    backgroundColor: '#FFF8F4',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    gap: 12,
  },
  pressed: {
    backgroundColor: Colors.secondaryBackground,
  },
  left: {
    flexShrink: 0,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
  },
  right: {
    flexShrink: 0,
    alignItems: 'flex-end',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.border,
  },
});
