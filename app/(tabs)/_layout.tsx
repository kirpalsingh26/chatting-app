import { Tabs } from 'expo-router';
import {
  Compass,
  MessageCircle,
  User,
  UserPlus,
  Users,
} from 'lucide-react-native';
import React, { useEffect } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { Colors, Fonts } from '@/constants/theme';
import { useAppData } from '@/features/app/AppDataContext';
import { triggerHaptic } from '@/utils/haptics';

function AnimatedTabIcon({
  focused,
  badgeCount,
  children,
}: {
  focused: boolean;
  badgeCount?: number;
  children: React.ReactNode;
}) {
  const scale = useSharedValue(focused ? 1.05 : 1);

  useEffect(() => {
    scale.value = withTiming(focused ? 1.05 : 1, {
      duration: 150,
      easing: Easing.out(Easing.quad),
    });
  }, [focused, scale]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View style={[styles.iconWrap, animStyle]}>
      {children}
      {badgeCount && badgeCount > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>
            {badgeCount > 99 ? '99+' : badgeCount}
          </Text>
        </View>
      ) : null}
    </Animated.View>
  );
}

export default function TabsLayout() {
  const { unreadChatsCount, incomingRequestsCount } = useAppData();

  return (
    <Tabs
      screenListeners={{
        tabPress: () => {
          triggerHaptic('light');
        },
      }}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Colors.primary,
        tabBarInactiveTintColor: Colors.secondaryText,
        tabBarLabelStyle: styles.tabLabel,
        tabBarStyle: styles.tabBar,
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tabs.Screen
        name="chats"
        options={{
          title: 'Chats',
          tabBarIcon: ({ color, focused }) => (
            <AnimatedTabIcon focused={focused} badgeCount={unreadChatsCount}>
              <MessageCircle
                size={22}
                color={color}
                strokeWidth={focused ? 2.4 : 2}
              />
            </AnimatedTabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="friends"
        options={{
          title: 'Friends',
          tabBarIcon: ({ color, focused }) => (
            <AnimatedTabIcon focused={focused}>
              <Users size={22} color={color} strokeWidth={focused ? 2.4 : 2} />
            </AnimatedTabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="requests"
        options={{
          title: 'Requests',
          tabBarIcon: ({ color, focused }) => (
            <AnimatedTabIcon focused={focused} badgeCount={incomingRequestsCount}>
              <UserPlus size={22} color={color} strokeWidth={focused ? 2.4 : 2} />
            </AnimatedTabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="discover"
        options={{
          title: 'Discover',
          tabBarIcon: ({ color, focused }) => (
            <AnimatedTabIcon focused={focused}>
              <Compass size={22} color={color} strokeWidth={focused ? 2.4 : 2} />
            </AnimatedTabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, focused }) => (
            <AnimatedTabIcon focused={focused}>
              <User size={22} color={color} strokeWidth={focused ? 2.4 : 2} />
            </AnimatedTabIcon>
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: Colors.white,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    height: Platform.OS === 'ios' ? 84 : 66,
    paddingTop: 8,
    paddingBottom: Platform.OS === 'ios' ? 24 : 10,
  },
  tabLabel: {
    fontFamily: Fonts.medium,
    fontSize: 11,
    marginTop: 2,
  },
  iconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -5,
    right: -11,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: Colors.primary,
    borderWidth: 1.5,
    borderColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontFamily: Fonts.bold,
    fontSize: 10,
    color: Colors.white,
  },
});
