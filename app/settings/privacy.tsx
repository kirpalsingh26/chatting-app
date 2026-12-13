import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { ListRow } from '@/components/ui/ListRow';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/constants/theme';
import { useAuth } from '@/features/auth/AuthContext';
import { isSupabaseConfigured } from '@/lib/supabase';
import { getBlockedUsers, unblockUser } from '@/services/friendsService';
import { updateUserSettings } from '@/services/profileService';
import { BlockedUser, PrivacyPreferences } from '@/types/domain';
import { normalizeError } from '@/utils/formatting';
import { triggerHaptic } from '@/utils/haptics';

function PrivacyToggle({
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

export default function PrivacySettingsScreen() {
  const { user, settings, setSettingsLocal } = useAuth();
  const [blocked, setBlocked] = useState<BlockedUser[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadBlocked = useCallback(async () => {
    if (!user || !isSupabaseConfigured) return;
    try {
      const list = await getBlockedUsers(user.id);
      setBlocked(list);
    } catch (err) {
      setError(normalizeError(err));
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      loadBlocked();
    }, [loadBlocked])
  );

  const togglePrivacy = async (key: keyof PrivacyPreferences, value: boolean) => {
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

  const handleUnblock = async (entry: BlockedUser) => {
    setBusyId(entry.blocked_id);
    setError(null);
    try {
      await unblockUser(entry.blocked_id);
      await triggerHaptic('success');
      setBlocked((prev) => prev.filter((b) => b.id !== entry.id));
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View style={styles.root}>
      <ScreenHeader title="Privacy" showBack borderBottom />

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <Text style={styles.sectionLabel}>Discovery & Activity</Text>
        <View style={styles.group}>
          <PrivacyToggle
            label="Findable by @username"
            description="Let people search for your username"
            value={settings?.searchable_by_username ?? true}
            onValueChange={(v) => togglePrivacy('searchable_by_username', v)}
          />
          <PrivacyToggle
            label="Findable by Full Name"
            description="Let people search for your display name"
            value={settings?.searchable_by_name ?? true}
            onValueChange={(v) => togglePrivacy('searchable_by_name', v)}
          />
          <PrivacyToggle
            label="Online Status"
            description="Show friends when you are active"
            value={settings?.show_online_status ?? true}
            onValueChange={(v) => togglePrivacy('show_online_status', v)}
          />
          <PrivacyToggle
            label="Read Receipts"
            description="Let friends see when you read messages"
            value={settings?.send_read_receipts ?? true}
            onValueChange={(v) => togglePrivacy('send_read_receipts', v)}
            showDivider={false}
          />
        </View>

        <Text style={styles.sectionLabel}>Blocked Users ({blocked.length})</Text>
        <View style={styles.group}>
          {blocked.length === 0 ? (
            <View style={styles.emptyBlocked}>
              <Text style={styles.emptyBlockedText}>No blocked users</Text>
            </View>
          ) : (
            blocked.map((item, idx) => (
              <ListRow
                key={item.id}
                showDivider={idx < blocked.length - 1}
                dividerInset={72}
                left={
                  <Avatar
                    uri={item.blocked_profile?.avatar_url}
                    name={item.blocked_profile?.full_name}
                    size={44}
                  />
                }
                right={
                  <Button
                    title="Unblock"
                    onPress={() => handleUnblock(item)}
                    loading={busyId === item.blocked_id}
                    variant="outline"
                    size="sm"
                    fullWidth={false}
                  />
                }
              >
                <Text style={styles.blockedName}>
                  {item.blocked_profile?.full_name ?? 'Blocked User'}
                </Text>
                <Text style={styles.blockedUsername}>
                  @{item.blocked_profile?.username ?? 'user'}
                </Text>
              </ListRow>
            ))
          )}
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
  emptyBlocked: {
    alignItems: 'center',
    paddingVertical: 22,
  },
  emptyBlockedText: {
    ...Typography.caption,
  },
  blockedName: {
    fontFamily: Fonts.medium,
    fontSize: 15.5,
    color: Colors.primaryText,
  },
  blockedUsername: {
    ...Typography.caption,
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
