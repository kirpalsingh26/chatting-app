import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';

import { AnimatedPressable } from '@/components/animations/AnimatedPressable';
import { Colors, Radius, Spacing } from '@/constants/theme';

const QUICK_EMOJIS = [
  '😀', '😂', '🥹', '😍', '🥳', '😎', '🤔', '🙌',
  '👍', '❤️', '🔥', '✨', '🎉', '🙏', '💯', '👋',
  '😊', '😅', '🤩', '🫶', '🤝', '💬', '📸', '☕️',
];

interface EmojiBarProps {
  visible: boolean;
  onSelect: (emoji: string) => void;
}

export function EmojiBar({ visible, onSelect }: EmojiBarProps) {
  if (!visible) return null;

  return (
    <Animated.View
      entering={FadeInDown.duration(160)}
      exiting={FadeOutDown.duration(140)}
      style={styles.container}
    >
      <ScrollView
        horizontal={false}
        contentContainerStyle={styles.grid}
        showsVerticalScrollIndicator={false}
      >
        {QUICK_EMOJIS.map((emoji) => (
          <AnimatedPressable
            key={emoji}
            onPress={() => onSelect(emoji)}
            style={styles.emojiBtn}
          >
            <Text style={styles.emojiText}>{emoji}</Text>
          </AnimatedPressable>
        ))}
      </ScrollView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.white,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.sm,
    maxHeight: 168,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 6,
  },
  emojiBtn: {
    width: '11.5%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.sm,
    backgroundColor: Colors.secondaryBackground,
  },
  emojiText: {
    fontSize: 22,
  },
});
