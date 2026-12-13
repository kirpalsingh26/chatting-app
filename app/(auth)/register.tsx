import * as ImagePicker from 'expo-image-picker';
import { Link, useRouter } from 'expo-router';
import {
  AlertCircle,
  AtSign,
  Camera,
  CheckCircle2,
  Lock,
  Mail,
  User,
  X,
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
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AnimatedPressable } from '@/components/animations/AnimatedPressable';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Colors, Radius, Spacing, Typography } from '@/constants/theme';
import { isSupabaseConfigured } from '@/lib/supabase';
import { checkUsernameAvailable, registerUser } from '@/services/authService';
import { PickedImageAsset } from '@/services/storageService';
import { normalizeError } from '@/utils/formatting';
import { triggerHaptic } from '@/utils/haptics';
import {
  normalizeUsername,
  validateConfirmPassword,
  validateEmail,
  validateFullName,
  validateImageUpload,
  validatePassword,
  validateUsername,
} from '@/utils/validation';

export default function RegisterScreen() {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [avatarAsset, setAvatarAsset] = useState<PickedImageAsset | null>(null);

  const [checkingUsername, setCheckingUsername] = useState(false);
  const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({});
  const [pendingConfirmationEmail, setPendingConfirmationEmail] = useState<string | null>(
    null
  );

  // Debounced live username availability check
  useEffect(() => {
    const clean = normalizeUsername(username);
    const formatErr = validateUsername(clean);
    if (!clean || formatErr || !isSupabaseConfigured) {
      setUsernameAvailable(null);
      setCheckingUsername(false);
      return;
    }

    let cancelled = false;
    setCheckingUsername(true);
    const timer = setTimeout(async () => {
      try {
        const available = await checkUsernameAvailable(clean);
        if (!cancelled) {
          setUsernameAvailable(available);
        }
      } catch {
        if (!cancelled) {
          setUsernameAvailable(null);
        }
      } finally {
        if (!cancelled) {
          setCheckingUsername(false);
        }
      }
    }, 400);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username]);

  const handlePickAvatar = async () => {
    setFormError(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setFormError('Photo library access is needed to pick a profile picture.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });

    if (result.canceled || !result.assets?.[0]) return;

    const picked = result.assets[0];
    const asset: PickedImageAsset = {
      uri: picked.uri,
      fileSize: picked.fileSize,
      mimeType: picked.mimeType,
    };

    const validationErr = validateImageUpload(asset);
    if (validationErr) {
      setFormError(validationErr);
      return;
    }

    setAvatarAsset(asset);
    await triggerHaptic('light');
  };

  const handleRegister = async () => {
    setFormError(null);

    const nextErrors: Record<string, string | null> = {
      fullName: validateFullName(fullName),
      username: validateUsername(username),
      email: validateEmail(email),
      password: validatePassword(password),
      confirmPassword: validateConfirmPassword(password, confirmPassword),
    };

    if (!nextErrors.username && usernameAvailable === false) {
      nextErrors.username = 'That username is already taken.';
    }

    setFieldErrors(nextErrors);
    const hasErrors = Object.values(nextErrors).some(Boolean);
    if (hasErrors) {
      await triggerHaptic('warning');
      return;
    }

    setSubmitting(true);
    try {
      const result = await registerUser({
        fullName,
        username,
        email,
        password,
        avatarAsset,
      });
      await triggerHaptic('success');

      if (result.session) {
        router.replace('/(tabs)/chats');
      } else {
        setPendingConfirmationEmail(email.trim().toLowerCase());
      }
    } catch (err) {
      await triggerHaptic('error');
      setFormError(normalizeError(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (pendingConfirmationEmail) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.confirmationWrap}>
          <View style={styles.confirmIcon}>
            <CheckCircle2 size={44} color={Colors.success} />
          </View>
          <Text style={styles.confirmTitle}>Account Created!</Text>
          <Text style={styles.confirmBody}>
            We sent a verification link to{' '}
            <Text style={{ fontWeight: '600', color: Colors.primaryText }}>
              {pendingConfirmationEmail}
            </Text>
            . Please verify your email, then sign in to Connect.
          </Text>
          <Button
            title="Go to Sign In"
            onPress={() => router.replace('/(auth)/login')}
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.safe}>
      <ScreenHeader title="Create Account" showBack />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.avatarPickerWrap}>
            <Pressable onPress={handlePickAvatar} style={styles.avatarTouch}>
              <Avatar
                uri={avatarAsset?.uri}
                name={fullName || 'Connect'}
                size={92}
              />
              <View style={styles.cameraBadge}>
                <Camera size={16} color={Colors.white} />
              </View>
            </Pressable>
            {avatarAsset ? (
              <Pressable
                onPress={() => setAvatarAsset(null)}
                style={styles.removePhotoBtn}
              >
                <X size={14} color={Colors.secondaryText} />
                <Text style={styles.removePhotoText}>Remove photo</Text>
              </Pressable>
            ) : (
              <Text style={styles.avatarHint}>Add profile photo (optional)</Text>
            )}
          </View>

          <View style={styles.form}>
            {formError ? (
              <View style={styles.errorBanner}>
                <AlertCircle size={18} color={Colors.error} />
                <Text style={styles.errorBannerText}>{formError}</Text>
              </View>
            ) : null}

            <Input
              label="Full Name"
              placeholder="e.g. John Doe"
              value={fullName}
              onChangeText={(val) => {
                setFullName(val);
                if (fieldErrors.fullName) {
                  setFieldErrors((p) => ({ ...p, fullName: null }));
                }
              }}
              error={fieldErrors.fullName}
              leftIcon={<User size={18} color={Colors.secondaryText} />}
              autoCapitalize="words"
            />

            <Input
              label="Unique Username"
              placeholder="e.g. johndoe"
              value={username}
              onChangeText={(val) => {
                setUsername(val.replace(/\s+/g, '').toLowerCase());
                if (fieldErrors.username) {
                  setFieldErrors((p) => ({ ...p, username: null }));
                }
              }}
              error={
                fieldErrors.username ??
                (usernameAvailable === false ? 'Username is already taken.' : null)
              }
              helperText={
                usernameAvailable === true
                  ? `@${normalizeUsername(username)} is available`
                  : 'Lowercase letters, numbers, and underscores (3-20 chars)'
              }
              autoCapitalize="none"
              autoCorrect={false}
              leftIcon={<AtSign size={18} color={Colors.secondaryText} />}
              rightElement={
                checkingUsername ? (
                  <ActivityIndicator size="small" color={Colors.primary} />
                ) : usernameAvailable === true ? (
                  <CheckCircle2 size={18} color={Colors.success} />
                ) : usernameAvailable === false ? (
                  <AlertCircle size={18} color={Colors.error} />
                ) : null
              }
            />

            <Input
              label="Email Address"
              placeholder="you@example.com"
              value={email}
              onChangeText={(val) => {
                setEmail(val);
                if (fieldErrors.email) {
                  setFieldErrors((p) => ({ ...p, email: null }));
                }
              }}
              error={fieldErrors.email}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              leftIcon={<Mail size={18} color={Colors.secondaryText} />}
            />

            <Input
              label="Password"
              placeholder="At least 8 characters with a number"
              value={password}
              onChangeText={(val) => {
                setPassword(val);
                if (fieldErrors.password) {
                  setFieldErrors((p) => ({ ...p, password: null }));
                }
              }}
              error={fieldErrors.password}
              isPassword
              leftIcon={<Lock size={18} color={Colors.secondaryText} />}
            />

            <Input
              label="Confirm Password"
              placeholder="Re-enter your password"
              value={confirmPassword}
              onChangeText={(val) => {
                setConfirmPassword(val);
                if (fieldErrors.confirmPassword) {
                  setFieldErrors((p) => ({ ...p, confirmPassword: null }));
                }
              }}
              error={fieldErrors.confirmPassword}
              isPassword
              leftIcon={<Lock size={18} color={Colors.secondaryText} />}
            />

            <Button
              title="Create Account"
              onPress={handleRegister}
              loading={submitting}
              style={styles.submitBtn}
            />
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>Already have an account? </Text>
            <Link href="/(auth)/login" asChild>
              <AnimatedPressable>
                <Text style={styles.footerLink}>Sign In</Text>
              </AnimatedPressable>
            </Link>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  flex: {
    flex: 1,
  },
  scroll: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.xxxl,
  },
  avatarPickerWrap: {
    alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  avatarTouch: {
    position: 'relative',
  },
  cameraBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Colors.primary,
    borderWidth: 2,
    borderColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarHint: {
    ...Typography.caption,
    marginTop: Spacing.xs,
  },
  removePhotoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: Spacing.xs,
    padding: 4,
  },
  removePhotoText: {
    ...Typography.caption,
    color: Colors.secondaryText,
  },
  form: {
    gap: Spacing.md,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.errorLight,
    borderRadius: Radius.md,
    padding: Spacing.sm,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  errorBannerText: {
    ...Typography.captionMedium,
    color: Colors.error,
    flex: 1,
  },
  submitBtn: {
    marginTop: Spacing.xs,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: Spacing.xl,
  },
  footerText: {
    ...Typography.body,
    color: Colors.secondaryText,
  },
  footerLink: {
    ...Typography.bodyMedium,
    color: Colors.primary,
  },
  confirmationWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  confirmIcon: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: Colors.successLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmTitle: {
    ...Typography.h1,
  },
  confirmBody: {
    ...Typography.body,
    color: Colors.secondaryText,
    textAlign: 'center',
    marginBottom: Spacing.sm,
  },
});
