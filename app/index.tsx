import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { Colors, Fonts, Shadows, Spacing } from '@/constants/theme';

function ConnectBrandMark() {
  return (
    <Svg width={44} height={44} viewBox="0 0 48 48" fill="none">
      <Path
        d="M31 11C37.075 11 42 15.477 42 21C42 24.086 40.46 26.846 38.042 28.678L39.2 33.4L34.48 31.32C33.37 31.758 32.208 32 31 32C24.925 32 20 27.523 20 22C20 16.477 24.925 11 31 11Z"
        fill="rgba(255,255,255,0.45)"
      />
      <Path
        d="M19.5 14C12.596 14 7 19.037 7 25.25C7 28.644 8.672 31.688 11.318 33.75L10.1 39L15.48 36.66C16.758 37.042 18.106 37.25 19.5 37.25C26.404 37.25 32 32.213 32 26C32 19.787 26.404 14 19.5 14Z"
        fill="#FFFFFF"
      />
    </Svg>
  );
}

export default function SplashRoute() {
  const insets = useSafeAreaInsets();

  const logoScale = useSharedValue(0.94);
  const logoOpacity = useSharedValue(0);
  const textOpacity = useSharedValue(0);

  useEffect(() => {
    logoScale.value = withTiming(1, {
      duration: 280,
      easing: Easing.out(Easing.cubic),
    });
    logoOpacity.value = withTiming(1, { duration: 260 });
    textOpacity.value = withDelay(
      100,
      withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) })
    );
  }, [logoOpacity, logoScale, textOpacity]);

  const logoStyle = useAnimatedStyle(() => ({
    transform: [{ scale: logoScale.value }],
    opacity: logoOpacity.value,
  }));

  const textStyle = useAnimatedStyle(() => ({
    opacity: textOpacity.value,
  }));

  return (
    <View style={styles.container}>
      <View style={styles.centerContent}>
        <Animated.View style={[styles.logoSquircle, Shadows.floating, logoStyle]}>
          <ConnectBrandMark />
        </Animated.View>

        <Animated.View style={[styles.wordmarkWrap, textStyle]}>
          <Text style={styles.brandName}>Connect</Text>
          <Text style={styles.subtitle}>Private messaging for real friends</Text>
        </Animated.View>
      </View>

      <View
        style={[
          styles.footer,
          { paddingBottom: Math.max(insets.bottom + 24, 40) },
        ]}
      >
        <ActivityIndicator size="small" color={Colors.primary} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerContent: {
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
  },
  logoSquircle: {
    width: 82,
    height: 82,
    borderRadius: 24,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.lg,
  },
  wordmarkWrap: {
    alignItems: 'center',
  },
  brandName: {
    fontFamily: Fonts.bold,
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.7,
    color: Colors.primaryText,
  },
  subtitle: {
    fontFamily: Fonts.regular,
    fontSize: 14.5,
    color: Colors.secondaryText,
    marginTop: 5,
  },
  footer: {
    position: 'absolute',
    bottom: 0,
    alignItems: 'center',
  },
});
