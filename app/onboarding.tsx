import { useRouter } from 'expo-router';
import { MessageCircle, QrCode, ShieldCheck } from 'lucide-react-native';
import React, { useRef, useState } from 'react';
import { Dimensions, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  interpolateColor,
  SharedValue,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/constants/theme';
import { useAuth } from '@/features/auth/AuthContext';
import { triggerHaptic } from '@/utils/haptics';

const { width } = Dimensions.get('window');

interface SlideItem {
  id: string;
  title: string;
  description: string;
  tint: string;
  icon: React.ReactNode;
}

const SLIDES: SlideItem[] = [
  {
    id: 'friends-only',
    title: 'Only people you add',
    description:
      'No random messages from strangers. Chat opens only after you accept a friend request.',
    tint: Colors.primaryLight,
    icon: <ShieldCheck size={42} color={Colors.primary} strokeWidth={1.9} />,
  },
  {
    id: 'discover-qr',
    title: 'Share your @username',
    description:
      'Find friends by name or username, or let them scan your personal QR code.',
    tint: '#E0F2FE',
    icon: <QrCode size={42} color="#0284C7" strokeWidth={1.9} />,
  },
  {
    id: 'realtime-chat',
    title: 'Fast, simple chats',
    description:
      'Real-time texts, photos, typing indicators, and read receipts in one bright space.',
    tint: Colors.successLight,
    icon: <MessageCircle size={42} color={Colors.success} strokeWidth={1.9} />,
  },
];

function SlideView({
  item,
  index,
  scrollX,
}: {
  item: SlideItem;
  index: number;
  scrollX: SharedValue<number>;
}) {
  const animStyle = useAnimatedStyle(() => {
    const inputRange = [(index - 1) * width, index * width, (index + 1) * width];
    const scale = interpolate(
      scrollX.value,
      inputRange,
      [0.9, 1, 0.9],
      Extrapolation.CLAMP
    );
    const opacity = interpolate(
      scrollX.value,
      inputRange,
      [0.45, 1, 0.45],
      Extrapolation.CLAMP
    );
    return { transform: [{ scale }], opacity };
  });

  return (
    <Animated.View style={[styles.slide, animStyle]}>
      <View style={[styles.iconCircle, { backgroundColor: item.tint }]}>
        {item.icon}
      </View>
      <Text style={styles.title}>{item.title}</Text>
      <Text style={styles.description}>{item.description}</Text>
    </Animated.View>
  );
}

function PaginationDot({
  index,
  scrollX,
}: {
  index: number;
  scrollX: SharedValue<number>;
}) {
  const dotStyle = useAnimatedStyle(() => {
    const inputRange = [(index - 1) * width, index * width, (index + 1) * width];
    const dotWidth = interpolate(
      scrollX.value,
      inputRange,
      [7, 24, 7],
      Extrapolation.CLAMP
    );
    const backgroundColor = interpolateColor(scrollX.value, inputRange, [
      Colors.border,
      Colors.primary,
      Colors.border,
    ]);
    return { width: dotWidth, backgroundColor };
  });

  return <Animated.View style={[styles.dot, dotStyle]} />;
}

export default function OnboardingScreen() {
  const router = useRouter();
  const { completeOnboarding } = useAuth();
  const listRef = useRef<Animated.FlatList<SlideItem>>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const scrollX = useSharedValue(0);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollX.value = event.contentOffset.x;
    },
  });

  const finishOnboarding = async () => {
    await triggerHaptic('light');
    await completeOnboarding();
    router.replace('/(auth)/login');
  };

  const handleNext = async () => {
    await triggerHaptic('light');
    if (activeIndex < SLIDES.length - 1) {
      const next = activeIndex + 1;
      setActiveIndex(next);
      listRef.current?.scrollToOffset({ offset: next * width, animated: true });
    } else {
      await finishOnboarding();
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.topRow}>
        <Text style={styles.brand}>Connect</Text>
        <Pressable onPress={finishOnboarding} hitSlop={10}>
          <Text style={styles.skipText}>Skip</Text>
        </Pressable>
      </View>

      <Animated.FlatList
        ref={listRef}
        data={SLIDES}
        keyExtractor={(item) => item.id}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onMomentumScrollEnd={(e) => {
          setActiveIndex(Math.round(e.nativeEvent.contentOffset.x / width));
        }}
        renderItem={({ item, index }) => (
          <SlideView item={item} index={index} scrollX={scrollX} />
        )}
      />

      <View style={styles.footer}>
        <View style={styles.dots}>
          {SLIDES.map((s, idx) => (
            <PaginationDot key={s.id} index={idx} scrollX={scrollX} />
          ))}
        </View>

        <Button
          title={activeIndex === SLIDES.length - 1 ? 'Get Started' : 'Continue'}
          onPress={handleNext}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.white,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
  },
  brand: {
    fontFamily: Fonts.bold,
    fontSize: 20,
    color: Colors.primary,
    letterSpacing: -0.4,
  },
  skipText: {
    fontFamily: Fonts.medium,
    fontSize: 15,
    color: Colors.secondaryText,
  },
  slide: {
    width,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
  },
  iconCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xl,
  },
  title: {
    fontFamily: Fonts.bold,
    fontSize: 26,
    lineHeight: 33,
    letterSpacing: -0.5,
    color: Colors.primaryText,
    textAlign: 'center',
    marginBottom: Spacing.sm,
  },
  description: {
    ...Typography.body,
    color: Colors.secondaryText,
    textAlign: 'center',
    maxWidth: 300,
    lineHeight: 23,
  },
  footer: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xl,
    gap: Spacing.lg,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 7,
  },
  dot: {
    height: 7,
    borderRadius: Radius.full,
  },
});
