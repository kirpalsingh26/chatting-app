import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  Bell,
  Check,
  ChevronRight,
  Copy,
  Edit3,
  Lock,
  LogOut,
  QrCode,
  Settings,
  Share2,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Avatar } from '@/components/ui/Avatar';
import { CountBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/constants/theme';
import { useAppData } from '@/features/app/AppDataContext';
import { useAuth } from '@/features/auth/AuthContext';
import { buildProfileLink } from '@/lib/linking';
import { isSupabaseConfigured } from '@/lib/supabase';
import { getFriendCount } from '@/services/profileService';
import { formatMemberSince } from '@/utils/formatting';
import { triggerHaptic } from '@/utils/haptics';

function SettingsRow({
  icon,
  title,
  badgeCount,
  onPress,
  showDivider = true,
}: {
  icon: React.ReactNode;
  title: string;
  badgeCount?: number;
  onPress: () => void;
  showDivider?: boolean;
}) {
  return (
    <>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.menuRow, pressed && styles.menuPressed]}
      >
        <View style={styles.menuIcon}>{icon}</View>
        <Text style={styles.menuTitle}>{title}</Text>
        {badgeCount && badgeCount > 0 ? <CountBadge count={badgeCount} /> : null}
        <ChevronRight size={18} color={Colors.secondaryText} />
      </Pressable>
      {showDivider ? <View style={styles.divider} /> : null}
    </>
  );
}

export default function MyProfileScreen() {
  const router = useRouter();
  const { user, profile, refreshProfile, signOut } = useAuth();
  const { unreadNotificationsCount } = useAppData();

  const [friendCount, setFriendCount] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [copiedHandle, setCopiedHandle] = useState(false);

  const loadStats = useCallback(async () => {
    if (!user || !isSupabaseConfigured) return;
    try {
      const [count] = await Promise.all([getFriendCount(user.id), refreshProfile()]);
      setFriendCount(count);
    } catch {
      // Ignore offline stat error
    } finally {
      setRefreshing(false);
    }
  }, [user, refreshProfile]);

  useFocusEffect(
    useCallback(() => {
      loadStats();
    }, [loadStats])
  );

  const handleCopyUsername = async () => {
    if (!profile) return;
    await Clipboard.setStringAsync(`@${profile.username}`);
    await triggerHaptic('light');
    setCopiedHandle(true);
    setTimeout(() => setCopiedHandle(false), 1800);
  };

  const handleShareProfile = async () => {
    if (!profile) return;
    await triggerHaptic('light');
    const link = buildProfileLink(profile.username);
    await Share.share({
      message: `Add me on Connect: @${profile.username}\n${link}`,
    });
  };

  const handleLogout = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          await triggerHaptic('medium');
          await signOut();
          router.replace('/(auth)/login');
        },
      },
    ]);
  };

  return (
    <View style={styles.root}>
      <ScreenHeader
        title="Profile"
        largeTitle
        rightSlot={
          <Pressable
            onPress={() => router.push('/qr-share')}
            style={({ pressed }) => [styles.qrBtn, pressed && { opacity: 0.7 }]}
            accessibilityLabel="QR code"
          >
            <QrCode size={20} color={Colors.primaryText} />
          </Pressable>
        }
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadStats();
            }}
            tintColor={Colors.primary}
          />
        }
      >
        <View style={styles.heroSection}>
          <Avatar
            uri={profile?.avatar_url}
            name={profile?.full_name ?? user?.email}
            size={88}
          />
          <Text style={styles.name}>{profile?.full_name ?? 'Connect User'}</Text>

          <Pressable onPress={handleCopyUsername} style={styles.handleChip}>
            <Text style={styles.username}>@{profile?.username ?? 'username'}</Text>
            {copiedHandle ? (
              <Check size={13} color={Colors.success} />
            ) : (
              <Copy size={12} color={Colors.secondaryText} />
            )}
          </Pressable>

          {profile?.bio ? (
            <Text style={styles.bio}>{profile.bio}</Text>
          ) : null}

          <Text style={styles.metaLine}>
            {friendCount} {friendCount === 1 ? 'Friend' : 'Friends'}
            {profile?.created_at ? ` · Joined ${formatMemberSince(profile.created_at)}` : ''}
          </Text>

          <View style={styles.actionRow}>
            <Button
              title="Edit Profile"
              onPress={() => router.push('/edit-profile')}
              variant="secondary"
              size="md"
              fullWidth={false}
              style={styles.actionBtn}
              leftIcon={<Edit3 size={15} color={Colors.primary} />}
            />
            <Button
              title="Share"
              onPress={handleShareProfile}
              variant="outline"
              size="md"
              fullWidth={false}
              style={styles.actionBtn}
              leftIcon={<Share2 size={15} color={Colors.primaryText} />}
            />
          </View>
        </View>

        <View style={styles.group}>
          <SettingsRow
            icon={<Bell size={19} color={Colors.primary} />}
            title="Notifications"
            badgeCount={unreadNotificationsCount}
            onPress={() => router.push('/notifications')}
          />
          <SettingsRow
            icon={<Settings size={19} color={Colors.primary} />}
            title="Settings"
            onPress={() => router.push('/settings')}
          />
          <SettingsRow
            icon={<Lock size={19} color={Colors.primary} />}
            title="Privacy & Blocked Users"
            onPress={() => router.push('/settings/privacy')}
            showDivider={false}
          />
        </View>

        <View style={styles.group}>
          <Pressable
            onPress={handleLogout}
            style={({ pressed }) => [styles.logoutRow, pressed && styles.menuPressed]}
          >
            <LogOut size={19} color={Colors.error} />
            <Text style={styles.logoutText}>Sign Out</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.secondaryBackground,
  },
  qrBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.secondaryBackground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingBottom: Spacing.xxxl,
  },
  heroSection: {
    backgroundColor: Colors.white,
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.xl,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  name: {
    fontFamily: Fonts.bold,
    fontSize: 22,
    color: Colors.primaryText,
    marginTop: Spacing.sm,
  },
  handleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Colors.secondaryBackground,
  },
  username: {
    fontFamily: Fonts.medium,
    fontSize: 14,
    color: Colors.primary,
  },
  bio: {
    ...Typography.body,
    color: Colors.primaryText,
    textAlign: 'center',
    marginTop: Spacing.sm,
    maxWidth: 300,
  },
  metaLine: {
    ...Typography.caption,
    marginTop: Spacing.xs,
  },
  actionRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.md,
    width: '100%',
  },
  actionBtn: {
    flex: 1,
  },
  group: {
    backgroundColor: Colors.white,
    marginTop: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: 14,
    gap: 12,
  },
  menuPressed: {
    backgroundColor: Colors.secondaryBackground,
  },
  menuIcon: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: Colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuTitle: {
    fontFamily: Fonts.medium,
    fontSize: 15.5,
    color: Colors.primaryText,
    flex: 1,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.border,
    marginLeft: 62,
  },
  logoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
  },
  logoutText: {
    fontFamily: Fonts.semiBold,
    fontSize: 15.5,
    color: Colors.error,
  },
});
