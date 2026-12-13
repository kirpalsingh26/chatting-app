import { Eye, EyeOff } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { Colors, Fonts, Radius, Spacing, Typography } from '@/constants/theme';

interface InputProps extends TextInputProps {
  label?: string;
  error?: string | null;
  helperText?: string | null;
  leftIcon?: React.ReactNode;
  rightElement?: React.ReactNode;
  isPassword?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
}

export function Input({
  label,
  error,
  helperText,
  leftIcon,
  rightElement,
  isPassword = false,
  containerStyle,
  style,
  onFocus,
  onBlur,
  ...rest
}: InputProps) {
  const [focused, setFocused] = useState(false);
  const [secureVisible, setSecureVisible] = useState(false);

  const focusAnim = useSharedValue(0);
  const errorAnim = useSharedValue(error ? 1 : 0);

  useEffect(() => {
    focusAnim.value = withTiming(focused ? 1 : 0, { duration: 180 });
  }, [focused, focusAnim]);

  useEffect(() => {
    errorAnim.value = withTiming(error ? 1 : 0, { duration: 180 });
  }, [error, errorAnim]);

  const fieldAnimStyle = useAnimatedStyle(() => {
    const borderColor =
      errorAnim.value > 0.5
        ? Colors.error
        : interpolateColor(
            focusAnim.value,
            [0, 1],
            [Colors.border, Colors.primary]
          );

    const backgroundColor = interpolateColor(
      focusAnim.value,
      [0, 1],
      [Colors.secondaryBackground, Colors.white]
    );

    return { borderColor, backgroundColor };
  });

  return (
    <View style={[styles.wrapper, containerStyle]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <Animated.View style={[styles.fieldContainer, fieldAnimStyle]}>
        {leftIcon ? <View style={styles.leftIcon}>{leftIcon}</View> : null}
        <TextInput
          placeholderTextColor={Colors.secondaryText}
          secureTextEntry={isPassword && !secureVisible}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, style]}
          {...rest}
        />
        {isPassword ? (
          <Pressable
            onPress={() => setSecureVisible((prev) => !prev)}
            hitSlop={10}
            style={styles.eyeButton}
            accessibilityLabel={secureVisible ? 'Hide password' : 'Show password'}
          >
            {secureVisible ? (
              <EyeOff size={18} color={Colors.secondaryText} />
            ) : (
              <Eye size={18} color={Colors.secondaryText} />
            )}
          </Pressable>
        ) : rightElement ? (
          <View style={styles.rightElement}>{rightElement}</View>
        ) : null}
      </Animated.View>
      {error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : helperText ? (
        <Text style={styles.helperText}>{helperText}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
  },
  label: {
    ...Typography.captionMedium,
    color: Colors.primaryText,
    marginBottom: 6,
  },
  fieldContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: Radius.md,
    minHeight: 50,
    paddingHorizontal: Spacing.sm,
  },
  leftIcon: {
    marginRight: Spacing.xs,
  },
  input: {
    flex: 1,
    fontFamily: Fonts.regular,
    fontSize: 15,
    color: Colors.primaryText,
    paddingVertical: 12,
  },
  eyeButton: {
    padding: 4,
    marginLeft: Spacing.xs,
  },
  rightElement: {
    marginLeft: Spacing.xs,
  },
  errorText: {
    ...Typography.caption,
    color: Colors.error,
    marginTop: 5,
  },
  helperText: {
    ...Typography.caption,
    color: Colors.secondaryText,
    marginTop: 5,
  },
});
