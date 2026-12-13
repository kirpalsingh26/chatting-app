import { useRouter } from 'expo-router';
import { ChevronRight, Lock, User } from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/constants/theme';
import { useAuth } from '@/features/auth/AuthContext';
import { updateUserSettings } from '@/services/profileService';
import { NotificationPreferences } from '@/types/domain';
import { normalizeError } from '@/utils/formatting';
import { triggerHaptic } from '@/utils/haptics';

function SettingToggle({
  label,
  description,
  value,
  onValueChange,
  showDivider = true,
}: {
  label: string;
  description: string;
  value: boolean;
  onValueChange: (val: boolean) => void;
  showDivider?: boolean;
}) {
  return (
    <>
      <View style={styles.toggleRow}>
        <View style={styles.toggleText}>
          <Text style={styles.toggleLabel}>{label}</Text>
          <Text style={styles.toggleDesc}>{description}</Text>
        </View>
        <Switch
          value={value}
          onValueChange={onValueChange}
          trackColor={{ false: Colors.border, true: '#FFB596' }}
          thumbColor={value ? Colors.primary : '#F4F4F5'}
        />
      </View>
      {showDivider ? <View style={styles.divider} /> : null}
    </>
  );
}

export default function SettingsScreen() {
  const router = useRouter();
  const { user, settings, setSettingsLocal } = useAuth();
  const [error, setError] = useState<string | null>(null);

  const togglePref = async (key: keyof NotificationPreferences, value: boolean) => {
    if (!user) return;
    setError(null);
    await triggerHaptic('light');
    try {
      const updated = await updateUserSettings(user.id, { [key]: value });
      setSettingsLocal(updated);
    } catch (err) {
      setError(normalizeError(err));
    }
  };

  return (
    <View style={styles.root}>
      <ScreenHeader title="Settings" showBack borderBottom />

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <Text style={styles.sectionLabel}>Notifications</Text>
        <View style={styles.group}>
          <SettingToggle
            label="Push Notifications"
            description="Alerts on this device"
            value={settings?.push_enabled ?? true}
            onValueChange={(v) => togglePref('push_enabled', v)}
          />
          <SettingToggle
            label="Friend Requests"
            description="When someone wants to add you"
            value={settings?.friend_requests ?? true}
            onValueChange={(v) => togglePref('friend_requests', v)}
          />
          <SettingToggle
            label="Accepted Requests"
            description="When your request is accepted"
            value={settings?.friend_accepted ?? true}
            onValueChange={(v) => togglePref('friend_accepted', v)}
          />
          <SettingToggle
            label="Messages"
            description="When a friend sends you a message"
            value={settings?.messages ?? true}
            onValueChange={(v) => togglePref('messages', v)}
          />
          <SettingToggle
            label="Show Message Previews"
            description="Keep message text hidden when off"
            value={settings?.show_message_preview ?? false}
            onValueChange={(v) => togglePref('show_message_preview', v)}
            showDivider={false}
          />
        </View>

        <Text style={styles.sectionLabel}>Account</Text>
        <View style={styles.group}>
          <Pressable
            onPress={() => router.push('/edit-profile')}
            style={({ pressed }) => [styles.navRow, pressed && styles.pressed]}
          >
            <View style={styles.navIcon}>
              <User size={18} color={Colors.primary} />
            </View>
            <View style={styles.navText}>
              <Text style={styles.navTitle}>Edit Profile</Text>
              <Text style={styles.navSub}>Name, @username, photo & bio</Text>
            </View>
            <ChevronRight size={18} color={Colors.secondaryText} />
          </Pressable>
          <View style={styles.navDivider} />
          <Pressable
            onPress={() => router.push('/settings/privacy')}
            style={({ pressed }) => [styles.navRow, pressed && styles.pressed]}
          >
            <View style={styles.navIcon}>
              <Lock size={18} color={Colors.primary} />
            </View>
            <View style={styles.navText}>
              <Text style={styles.navTitle}>Privacy</Text>
              <Text style={styles.navSub}>Discovery, read receipts & blocked list</Text>
            </View>
            <ChevronRight size={18} color={Colors.secondaryText} />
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
  scrollContent: {
    paddingBottom: Spacing.xxxl,
  },
  sectionLabel: {
    fontFamily: Fonts.medium,
    fontSize: 12.5,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    color: Colors.secondaryText,
    marginTop: Spacing.lg,
    marginBottom: 8,
    paddingHorizontal: Spacing.md,
  },
  group: {
    backgroundColor: Colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: 13,
    gap: Spacing.sm,
  },
  toggleText: {
    flex: 1,
  },
  toggleLabel: {
    fontFamily: Fonts.medium,
    fontSize: 15.5,
    color: Colors.primaryText,
  },
  toggleDesc: {
    ...Typography.caption,
    marginTop: 1,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.border,
    marginLeft: Spacing.md,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: 13,
    gap: 12,
  },
  pressed: {
    backgroundColor: Colors.secondaryBackground,
  },
  navIcon: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: Colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navText: {
    flex: 1,
  },
  navTitle: {
    fontFamily: Fonts.medium,
    fontSize: 15.5,
    color: Colors.primaryText,
  },
  navSub: {
    ...Typography.caption,
  },
  navDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.border,
    marginLeft: 62,
  },
  errorBox: {
    margin: Spacing.md,
    backgroundColor: Colors.errorLight,
    padding: Spacing.sm,
    borderRadius: Radius.md,
  },
  errorText: {
    ...Typography.captionMedium,
    color: Colors.error,
  },
});
