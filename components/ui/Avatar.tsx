import { Image } from 'expo-image';
import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

import { PulseDot } from '@/components/animations/PulseDot';
import { Colors, Fonts } from '@/constants/theme';
import { getInitials } from '@/utils/formatting';

interface AvatarProps {
  uri?: string | null;
  name?: string | null;
  size?: number;
  online?: boolean;
  showPresence?: boolean;
  style?: StyleProp<ViewStyle>;
}

const AVATAR_PALETTES = [
  { bg: '#FFF2EB', text: '#FF6B2C' },
  { bg: '#FEF3C7', text: '#D97706' },
  { bg: '#DCFCE7', text: '#16A34A' },
  { bg: '#E0F2FE', text: '#0284C7' },
  { bg: '#FFE4E6', text: '#E11D48' },
];

function getPaletteForName(name?: string | null) {
  if (!name) return AVATAR_PALETTES[0];
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_PALETTES[Math.abs(hash) % AVATAR_PALETTES.length];
}

export function Avatar({
  uri,
  name,
  size = 48,
  online = false,
  showPresence = false,
  style,
}: AvatarProps) {
  const palette = getPaletteForName(name);
  const dotSize = Math.max(11, Math.round(size * 0.25));

  return (
    <View style={[{ width: size, height: size }, style]}>
      {uri ? (
        <Image
          source={{ uri }}
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: Colors.secondaryBackground,
          }}
          contentFit="cover"
          transition={200}
        />
      ) : (
        <View
          style={[
            styles.fallback,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: palette.bg,
            },
          ]}
        >
          <Text
            style={[
              styles.initials,
              {
                color: palette.text,
                fontSize: Math.max(13, Math.round(size * 0.36)),
              },
            ]}
          >
            {getInitials(name)}
          </Text>
        </View>
      )}

      {showPresence ? (
        <View style={styles.presenceBadge}>
          <PulseDot online={online} size={dotSize} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  initials: {
    fontFamily: Fonts.semiBold,
  },
  presenceBadge: {
    position: 'absolute',
    right: -1,
    bottom: -1,
  },
});
