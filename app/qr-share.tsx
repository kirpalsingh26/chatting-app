import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { ArrowRight, Check, Copy, Link2, Share2 } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Colors, Fonts, Radius, Shadows, Spacing, Typography } from '@/constants/theme';
import { useAuth } from '@/features/auth/AuthContext';
import { buildProfileLink, extractUsernameFromProfileLink } from '@/lib/linking';
import { triggerHaptic } from '@/utils/haptics';

export default function QrShareScreen() {
  const router = useRouter();
  const { profile } = useAuth();
  const [copied, setCopied] = useState(false);
  const [sharedInput, setSharedInput] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);

  const username = profile?.username ?? 'connect';
  const profileLink = buildProfileLink(username);

  const handleCopy = async () => {
    await Clipboard.setStringAsync(profileLink);
    await triggerHaptic('success');
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = async () => {
    await triggerHaptic('light');
    await Share.share({
      message: `Add me on Connect: @${username}\n${profileLink}`,
    });
  };

  const handleOpenSharedProfile = async () => {
    setLinkError(null);
    const extracted = extractUsernameFromProfileLink(sharedInput);
    if (!extracted) {
      setLinkError('Enter a valid Connect link or @username.');
      return;
    }
    await triggerHaptic('light');
    router.replace(`/profile/${extracted}`);
  };

  return (
    <View style={styles.root}>
      <ScreenHeader title="QR Code" showBack borderBottom />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[styles.nametag, Shadows.card]}>
            <View style={styles.avatarRing}>
              <Avatar
                uri={profile?.avatar_url}
                name={profile?.full_name}
                size={68}
              />
            </View>
            <Text style={styles.name}>{profile?.full_name ?? 'Connect User'}</Text>
            <Text style={styles.username}>@{username}</Text>

            <View style={styles.qrFrame}>
              <QRCode
                value={profileLink}
                size={190}
                color={Colors.primaryText}
                backgroundColor={Colors.white}
              />
            </View>

            <Text style={styles.hint}>
              Scan to view your profile and send a friend request
            </Text>

            <View style={styles.btnRow}>
              <Button
                title={copied ? 'Copied' : 'Copy Link'}
                onPress={handleCopy}
                variant="secondary"
                size="md"
                fullWidth={false}
                style={styles.flexBtn}
                leftIcon={
                  copied ? (
                    <Check size={16} color={Colors.success} />
                  ) : (
                    <Copy size={16} color={Colors.primary} />
                  )
                }
              />
              <Button
                title="Share"
                onPress={handleShare}
                size="md"
                fullWidth={false}
                style={styles.flexBtn}
                leftIcon={<Share2 size={16} color={Colors.white} />}
              />
            </View>
          </View>

          <View style={styles.openBox}>
            <Text style={styles.openTitle}>Open a shared profile</Text>
            <Input
              placeholder="Paste connect://profile/... or @username"
              value={sharedInput}
              onChangeText={setSharedInput}
              autoCapitalize="none"
              autoCorrect={false}
              error={linkError}
              leftIcon={<Link2 size={18} color={Colors.secondaryText} />}
            />
            <Button
              title="Open Profile"
              onPress={handleOpenSharedProfile}
              variant="outline"
              size="md"
              rightIcon={<ArrowRight size={16} color={Colors.primaryText} />}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.primaryLight,
  },
  flex: {
    flex: 1,
  },
  scroll: {
    padding: Spacing.lg,
    gap: Spacing.lg,
    paddingBottom: Spacing.xxxl,
  },
  nametag: {
    backgroundColor: Colors.white,
    borderRadius: Radius.xl,
    padding: Spacing.xl,
    alignItems: 'center',
  },
  avatarRing: {
    padding: 4,
    borderRadius: 40,
    backgroundColor: Colors.primaryLight,
  },
  name: {
    fontFamily: Fonts.bold,
    fontSize: 20,
    color: Colors.primaryText,
    marginTop: Spacing.sm,
  },
  username: {
    fontFamily: Fonts.medium,
    fontSize: 15,
    color: Colors.primary,
    marginBottom: Spacing.lg,
  },
  qrFrame: {
    padding: Spacing.md,
    backgroundColor: Colors.white,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.md,
  },
  hint: {
    ...Typography.caption,
    textAlign: 'center',
    marginBottom: Spacing.lg,
  },
  btnRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    width: '100%',
  },
  flexBtn: {
    flex: 1,
  },
  openBox: {
    backgroundColor: Colors.white,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  openTitle: {
    fontFamily: Fonts.semiBold,
    fontSize: 15,
    color: Colors.primaryText,
  },
});
