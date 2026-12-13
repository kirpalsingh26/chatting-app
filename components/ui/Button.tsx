import React from 'react';
import {
  ActivityIndicator,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';

import { AnimatedPressable } from '@/components/animations/AnimatedPressable';
import { Colors, Fonts, Radius, Shadows, Spacing } from '@/constants/theme';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  disabled?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  fullWidth?: boolean;
  accessibilityLabel?: string;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'lg',
  loading = false,
  disabled = false,
  leftIcon,
  rightIcon,
  style,
  textStyle,
  fullWidth = true,
  accessibilityLabel,
}: ButtonProps) {
  const isDisabled = disabled || loading;

  const containerVariantStyle: ViewStyle =
    variant === 'primary'
      ? { backgroundColor: Colors.primary, ...Shadows.subtle }
      : variant === 'secondary'
      ? { backgroundColor: Colors.primaryLight }
      : variant === 'outline'
      ? {
          backgroundColor: Colors.white,
          borderWidth: 1.5,
          borderColor: Colors.border,
        }
      : variant === 'danger'
      ? { backgroundColor: Colors.errorLight }
      : { backgroundColor: 'transparent' };

  const textColor =
    variant === 'primary'
      ? Colors.white
      : variant === 'secondary'
      ? Colors.primary
      : variant === 'danger'
      ? Colors.error
      : Colors.primaryText;

  const height = size === 'sm' ? 40 : size === 'md' ? 46 : 52;
  const paddingHorizontal = size === 'sm' ? Spacing.sm : Spacing.lg;
  const fontSize = size === 'sm' ? 13 : 15;

  return (
    <AnimatedPressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      style={[
        styles.base,
        containerVariantStyle,
        {
          height,
          paddingHorizontal,
          opacity: isDisabled ? 0.55 : 1,
          alignSelf: fullWidth ? 'stretch' : 'flex-start',
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : (
        <View style={styles.inner}>
          {leftIcon ? <View style={styles.iconLeft}>{leftIcon}</View> : null}
          <Text style={[styles.label, { color: textColor, fontSize }, textStyle]}>
            {title}
          </Text>
          {rightIcon ? <View style={styles.iconRight}>{rightIcon}</View> : null}
        </View>
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconLeft: {
    marginRight: Spacing.xs,
  },
  iconRight: {
    marginLeft: Spacing.xs,
  },
  label: {
    fontFamily: Fonts.semiBold,
    letterSpacing: -0.1,
  },
});
