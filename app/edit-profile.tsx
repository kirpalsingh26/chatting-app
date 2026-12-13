import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Image as ImageIcon,
  Trash2,
} from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/Avatar';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { Button } from '@/components/ui/Button';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/constants/theme';
import { useAuth } from '@/features/auth/AuthContext';
import { checkUsernameAvailable } from '@/services/authService';
import { updateMyProfile } from '@/services/profileService';
import { PickedImageAsset } from '@/services/storageService';
import { normalizeError } from '@/utils/formatting';
import { triggerHaptic } from '@/utils/haptics';
import {
  normalizeUsername,
  validateFullName,
  validateImageUpload,
  validateUsername,
} from '@/utils/validation';

export default function EditProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, profile, setProfileLocal } = useAuth();

  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [username, setUsername] = useState(profile?.username ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [avatarAsset, setAvatarAsset] = useState<PickedImageAsset | null>(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);

  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);
  const [checkingUsername, setCheckingUsername] = useState(false);
  const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const avatarScale = useSharedValue(1);
  const avatarAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: avatarScale.value }],
  }));

  useEffect(() => {
    const clean = normalizeUsername(username);
    if (!profile || clean === profile.username) {
      setUsernameAvailable(null);
      setCheckingUsername(false);
      return;
    }
    if (validateUsername(clean)) {
      setUsernameAvailable(null);
      return;
    }

    let cancelled = false;
    setCheckingUsername(true);
    const timer = setTimeout(async () => {
      try {
        const available = await checkUsernameAvailable(clean);
        if (!cancelled) setUsernameAvailable(available);
      } catch {
        if (!cancelled) setUsernameAvailable(null);
      } finally {
        if (!cancelled) setCheckingUsername(false);
      }
    }, 380);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username, profile]);

  const pulseAvatar = () => {
    avatarScale.value = 0.96;
    avatarScale.value = withTiming(1, {
      duration: 160,
      easing: Easing.out(Easing.cubic),
    });
  };

  const applyPickedResult = async (res: ImagePicker.ImagePickerResult) => {
    if (res.canceled || !res.assets?.[0]) return;

    const picked = res.assets[0];
    const asset: PickedImageAsset = {
      uri: picked.uri,
      fileSize: picked.fileSize,
      mimeType: picked.mimeType,
    };

    const validationErr = validateImageUpload(asset);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setAvatarAsset(asset);
    setRemoveAvatar(false);
    pulseAvatar();
    await triggerHaptic('light');
  };

  const handleChooseFromLibrary = async () => {
    setPhotoSheetOpen(false);
    setError(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError('Allow photo library access to choose a profile photo.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    await applyPickedResult(res);
  };

  const handleTakePhoto = async () => {
    setPhotoSheetOpen(false);
    setError(null);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setError('Allow camera access to take a profile photo.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    await applyPickedResult(res);
  };

  const isDirty =
    fullName.trim() !== (profile?.full_name ?? '').trim() ||
    normalizeUsername(username) !== (profile?.username ?? '') ||
    bio.trim() !== (profile?.bio ?? '').trim() ||
    Boolean(avatarAsset) ||
    removeAvatar;

  const handleSave = async () => {
    if (!user || saving) return;
    setError(null);

    const nameErr = validateFullName(fullName);
    if (nameErr) {
      setError(nameErr);
      return;
    }

    const unameErr = validateUsername(username);
    if (unameErr) {
      setError(unameErr);
      return;
    }

    if (usernameAvailable === false) {
      setError('That username is already taken.');
      return;
    }

    if (bio.trim().length > 240) {
      setError('Bio cannot exceed 240 characters.');
      return;
    }

    setSaving(true);
    try {
      const updated = await updateMyProfile(user.id, {
        fullName,
        username,
        bio,
        avatarAsset,
        removeAvatar,
      });
      setProfileLocal(updated);
      await triggerHaptic('success');
      router.back();
    } catch (err) {
      await triggerHaptic('error');
      setError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  };

  const previewUri = removeAvatar
    ? null
    : avatarAsset?.uri ?? profile?.avatar_url ?? null;

  return (
    <View style={styles.root}>
      {/* Native-style Modal/Form Top Bar */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top + 6, Spacing.md) }]}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={10}
          style={({ pressed }) => [styles.headerAction, pressed && { opacity: 0.6 }]}
        >
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>

        <Text style={styles.headerTitle}>Edit Profile</Text>

        <Pressable
          onPress={handleSave}
          disabled={!isDirty || saving || usernameAvailable === false}
          hitSlop={10}
          style={({ pressed }) => [
            styles.savePill,
            (!isDirty || usernameAvailable === false) && styles.savePillDisabled,
            pressed && isDirty && { opacity: 0.85 },
          ]}
        >
          {saving ? (
            <ActivityIndicator size="small" color={Colors.white} />
          ) : (
            <Text
              style={[
                styles.saveText,
                (!isDirty || usernameAvailable === false) && styles.saveTextDisabled,
              ]}
            >
              Save
            </Text>
          )}
        </Pressable>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.avatarSection}>
            <Pressable onPress={() => setPhotoSheetOpen(true)}>
              <Animated.View style={[styles.avatarRing, avatarAnimStyle]}>
                <Avatar uri={previewUri} name={fullName} size={92} />
                <View style={styles.camBadge}>
                  <Camera size={14} color={Colors.white} />
                </View>
              </Animated.View>
            </Pressable>
            <Pressable
              onPress={() => setPhotoSheetOpen(true)}
              hitSlop={8}
              style={styles.changePhotoTap}
            >
              <Text style={styles.changePhotoText}>Change profile photo</Text>
            </Pressable>
          </View>

          {error ? (
            <Animated.View
              entering={FadeIn.duration(160)}
              exiting={FadeOut.duration(120)}
              style={styles.errorBanner}
            >
              <AlertCircle size={17} color={Colors.error} />
              <Text style={styles.errorText}>{error}</Text>
            </Animated.View>
          ) : null}

          <View style={styles.group}>
            <View style={styles.fieldRow}>
              <Text style={styles.fieldLabel}>Name</Text>
              <TextInput
                value={fullName}
                onChangeText={setFullName}
                placeholder="Your name"
                placeholderTextColor={Colors.secondaryText}
                style={styles.fieldInput}
                maxLength={60}
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.fieldRow}>
              <Text style={styles.fieldLabel}>Username</Text>
              <View style={styles.usernameWrap}>
                <Text style={styles.atPrefix}>@</Text>
                <TextInput
                  value={username}
                  onChangeText={(val) =>
                    setUsername(val.replace(/[\s@]+/g, '').toLowerCase())
                  }
                  placeholder="username"
                  placeholderTextColor={Colors.secondaryText}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={styles.fieldInput}
                  maxLength={20}
                />
                {checkingUsername ? (
                  <ActivityIndicator size="small" color={Colors.primary} />
                ) : usernameAvailable === true ? (
                  <CheckCircle2 size={17} color={Colors.success} />
                ) : usernameAvailable === false ? (
                  <AlertCircle size={17} color={Colors.error} />
                ) : null}
              </View>
            </View>

            <View style={styles.divider} />

            <View style={[styles.fieldRow, styles.bioRow]}>
              <Text style={[styles.fieldLabel, styles.bioLabel]}>Bio</Text>
              <TextInput
                value={bio}
                onChangeText={setBio}
                placeholder="Write a short bio..."
                placeholderTextColor={Colors.secondaryText}
                multiline
                maxLength={240}
                style={[styles.fieldInput, styles.bioInput]}
              />
            </View>
          </View>

          <View style={styles.footerNotes}>
            <Text style={styles.noteText}>
              {usernameAvailable === false
                ? 'This username is already taken.'
                : usernameAvailable === true
                ? `@${normalizeUsername(username)} is available.`
                : 'Usernames use lowercase letters, numbers, and underscores.'}
            </Text>
            <Text
              style={[
                styles.charCount,
                bio.length >= 220 && { color: Colors.warning },
              ]}
            >
              {bio.length}/240
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <BottomSheetModal
        visible={photoSheetOpen}
        onClose={() => setPhotoSheetOpen(false)}
        title="Profile Photo"
      >
        <View style={styles.sheetActions}>
          <Button
            title="Take Photo"
            variant="secondary"
            onPress={handleTakePhoto}
            leftIcon={<Camera size={18} color={Colors.primary} />}
          />
          <Button
            title="Choose from Library"
            variant="outline"
            onPress={handleChooseFromLibrary}
            leftIcon={<ImageIcon size={18} color={Colors.primaryText} />}
          />
          {previewUri ? (
            <Button
              title="Remove Current Photo"
              variant="danger"
              onPress={() => {
                setPhotoSheetOpen(false);
                setAvatarAsset(null);
                setRemoveAvatar(true);
                pulseAvatar();
              }}
              leftIcon={<Trash2 size={18} color={Colors.error} />}
            />
          ) : null}
        </View>
      </BottomSheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.secondaryBackground,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.white,
    paddingHorizontal: Spacing.md,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  headerAction: {
    minWidth: 64,
  },
  cancelText: {
    fontFamily: Fonts.regular,
    fontSize: 16,
    color: Colors.secondaryText,
  },
  headerTitle: {
    fontFamily: Fonts.semiBold,
    fontSize: 17,
    color: Colors.primaryText,
    letterSpacing: -0.2,
  },
  savePill: {
    minWidth: 64,
    height: 32,
    paddingHorizontal: 14,
    borderRadius: Radius.full,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savePillDisabled: {
    backgroundColor: Colors.border,
  },
  saveText: {
    fontFamily: Fonts.semiBold,
    fontSize: 14,
    color: Colors.white,
  },
  saveTextDisabled: {
    color: Colors.secondaryText,
  },
  scroll: {
    paddingBottom: Spacing.xxxl,
  },
  avatarSection: {
    backgroundColor: Colors.white,
    alignItems: 'center',
    paddingVertical: Spacing.xl,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  avatarRing: {
    position: 'relative',
  },
  camBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Colors.primary,
    borderWidth: 2.5,
    borderColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  changePhotoTap: {
    marginTop: 12,
  },
  changePhotoText: {
    fontFamily: Fonts.semiBold,
    fontSize: 14.5,
    color: Colors.primary,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.errorLight,
    marginHorizontal: Spacing.md,
    marginTop: Spacing.md,
    borderRadius: Radius.md,
    padding: Spacing.sm,
  },
  errorText: {
    ...Typography.captionMedium,
    color: Colors.error,
    flex: 1,
  },
  group: {
    backgroundColor: Colors.white,
    marginTop: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    minHeight: 50,
    gap: 12,
  },
  bioRow: {
    alignItems: 'flex-start',
    paddingVertical: 12,
  },
  fieldLabel: {
    width: 84,
    fontFamily: Fonts.medium,
    fontSize: 15,
    color: Colors.primaryText,
  },
  bioLabel: {
    paddingTop: 2,
  },
  usernameWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  atPrefix: {
    fontFamily: Fonts.medium,
    fontSize: 15,
    color: Colors.secondaryText,
  },
  fieldInput: {
    flex: 1,
    fontFamily: Fonts.regular,
    fontSize: 15.5,
    color: Colors.primaryText,
    paddingVertical: 12,
  },
  bioInput: {
    minHeight: 76,
    paddingVertical: 0,
    textAlignVertical: 'top',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.border,
    marginLeft: Spacing.md,
  },
  footerNotes: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingHorizontal: Spacing.md,
    paddingTop: 8,
    gap: 12,
  },
  noteText: {
    ...Typography.caption,
    flex: 1,
  },
  charCount: {
    ...Typography.small,
  },
  sheetActions: {
    gap: Spacing.sm,
  },
});
