import { Platform, ViewStyle } from 'react-native';

export const Colors = {
  primary: '#FF6B2C',
  primaryLight: '#FFF2EB',
  primaryPressed: '#E85A1E',
  primarySoftBorder: '#FFD8C4',
  background: '#FFFFFF',
  secondaryBackground: '#F8F7F5',
  chatCanvas: '#F6F2ED',
  cardBackground: '#FFFFFF',
  primaryText: '#18181B',
  secondaryText: '#71717A',
  border: '#ECEAE6',
  success: '#22C55E',
  successLight: '#DCFCE7',
  error: '#EF4444',
  errorLight: '#FEE2E2',
  warning: '#F59E0B',
  warningLight: '#FEF3C7',
  white: '#FFFFFF',
  overlay: 'rgba(24, 24, 27, 0.42)',
} as const;

export const Spacing = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 40,
} as const;

export const Radius = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  full: 9999,
} as const;

export const Fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semiBold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export const Typography = {
  display: {
    fontFamily: Fonts.bold,
    fontSize: 28,
    lineHeight: 36,
    letterSpacing: -0.5,
    color: Colors.primaryText,
  },
  h1: {
    fontFamily: Fonts.bold,
    fontSize: 24,
    lineHeight: 32,
    letterSpacing: -0.4,
    color: Colors.primaryText,
  },
  h2: {
    fontFamily: Fonts.semiBold,
    fontSize: 20,
    lineHeight: 28,
    letterSpacing: -0.3,
    color: Colors.primaryText,
  },
  h3: {
    fontFamily: Fonts.semiBold,
    fontSize: 17,
    lineHeight: 24,
    letterSpacing: -0.2,
    color: Colors.primaryText,
  },
  body: {
    fontFamily: Fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    color: Colors.primaryText,
  },
  bodyMedium: {
    fontFamily: Fonts.medium,
    fontSize: 15,
    lineHeight: 22,
    color: Colors.primaryText,
  },
  caption: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: Colors.secondaryText,
  },
  captionMedium: {
    fontFamily: Fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: Colors.secondaryText,
  },
  small: {
    fontFamily: Fonts.medium,
    fontSize: 11,
    lineHeight: 16,
    color: Colors.secondaryText,
  },
} as const;

export const Shadows: Record<'subtle' | 'card' | 'floating', ViewStyle> = {
  subtle: Platform.select({
    ios: {
      shadowColor: '#18181B',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.05,
      shadowRadius: 8,
    },
    android: {
      elevation: 1,
    },
    default: {
      shadowColor: '#18181B',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.05,
      shadowRadius: 8,
    },
  }) as ViewStyle,
  card: Platform.select({
    ios: {
      shadowColor: '#18181B',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.07,
      shadowRadius: 14,
    },
    android: {
      elevation: 3,
    },
    default: {
      shadowColor: '#18181B',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.07,
      shadowRadius: 14,
    },
  }) as ViewStyle,
  floating: Platform.select({
    ios: {
      shadowColor: '#FF6B2C',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.22,
      shadowRadius: 16,
    },
    android: {
      elevation: 6,
    },
    default: {
      shadowColor: '#FF6B2C',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.22,
      shadowRadius: 16,
    },
  }) as ViewStyle,
};
