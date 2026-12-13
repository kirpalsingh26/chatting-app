import React from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, FadeIn } from 'react-native-reanimated';

interface FadeInSlideProps {
  children: React.ReactNode;
  delay?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
}

export function FadeInSlide({
  children,
  delay = 0,
  duration = 200,
  style,
}: FadeInSlideProps) {
  return (
    <Animated.View
      entering={FadeIn.delay(delay).duration(duration).easing(Easing.out(Easing.cubic))}
      style={style}
    >
      {children}
    </Animated.View>
  );
}
