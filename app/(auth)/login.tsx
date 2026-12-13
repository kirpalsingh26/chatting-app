import { Link, useRouter } from 'expo-router';
import { AlertCircle, Lock, Mail } from 'lucide-react-native';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { AnimatedPressable } from '@/components/animations/AnimatedPressable';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Colors, Radius, Shadows, Spacing, Typography } from '@/constants/theme';
import { isSupabaseConfigured } from '@/lib/supabase';
import { loginWithEmailOrUsername } from '@/services/authService';
import { normalizeError } from '@/utils/formatting';
import { triggerHaptic } from '@/utils/haptics';

export default function LoginScreen() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async () => {
    setError(null);

    if (!identifier.trim()) {
      setError('Please enter your email address or username.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setLoading(true);
    try {
      await loginWithEmailOrUsername(identifier, password);
      await triggerHaptic('success');
      router.replace('/(tabs)/chats');
    } catch (err) {
      await triggerHaptic('error');
      setError(normalizeError(err, 'Unable to sign in. Please check your credentials.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <View style={[styles.logoBadge, Shadows.floating]}>
              <Svg width={32} height={32} viewBox="0 0 48 48" fill="none">
                <Path
                  d="M31 11C37.075 11 42 15.477 42 21C42 24.086 40.46 26.846 38.042 28.678L39.2 33.4L34.48 31.32C33.37 31.758 32.208 32 31 32C24.925 32 20 27.523 20 22C20 16.477 24.925 11 31 11Z"
                  fill="rgba(255,255,255,0.45)"
                />
                <Path
                  d="M19.5 14C12.596 14 7 19.037 7 25.25C7 28.644 8.672 31.688 11.318 33.75L10.1 39L15.48 36.66C16.758 37.042 18.106 37.25 19.5 37.25C26.404 37.25 32 32.213 32 26C32 19.787 26.404 14 19.5 14Z"
                  fill="#FFFFFF"
                />
              </Svg>
            </View>
            <Text style={styles.title}>Sign in to Connect</Text>
            <Text style={styles.subtitle}>
              Use your email or @username
            </Text>
          </View>

          {!isSupabaseConfigured ? (
            <Card style={styles.configCard}>
              <View style={styles.configRow}>
                <AlertCircle size={20} color={Colors.warning} />
                <Text style={styles.configTitle}>Supabase Configuration Required</Text>
              </View>
              <Text style={styles.configBody}>
                Copy <Text style={styles.mono}>.env.example</Text> to{' '}
                <Text style={styles.mono}>.env</Text> and add your{' '}
                <Text style={styles.mono}>EXPO_PUBLIC_SUPABASE_URL</Text> and{' '}
                <Text style={styles.mono}>EXPO_PUBLIC_SUPABASE_ANON_KEY</Text>.
              </Text>
            </Card>
          ) : null}

          <View style={styles.form}>
            {error ? (
              <View style={styles.errorBanner}>
                <AlertCircle size={18} color={Colors.error} />
                <Text style={styles.errorBannerText}>{error}</Text>
              </View>
            ) : null}

            <Input
              label="Email or Username"
              placeholder="you@example.com or @username"
              value={identifier}
              onChangeText={setIdentifier}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="username"
              leftIcon={<Mail size={18} color={Colors.secondaryText} />}
              returnKeyType="next"
            />

            <Input
              label="Password"
              placeholder="Enter your password"
              value={password}
              onChangeText={setPassword}
              isPassword
              textContentType="password"
              leftIcon={<Lock size={18} color={Colors.secondaryText} />}
              returnKeyType="done"
              onSubmitEditing={handleLogin}
            />

            <View style={styles.forgotRow}>
              <Link href="/(auth)/forgot-password" asChild>
                <AnimatedPressable>
                  <Text style={styles.forgotLink}>Forgot password?</Text>
                </AnimatedPressable>
              </Link>
            </View>

            <Button
              title="Sign In"
              onPress={handleLogin}
              loading={loading}
              style={styles.submitBtn}
            />
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>New to Connect? </Text>
            <Link href="/(auth)/register" asChild>
              <AnimatedPressable>
                <Text style={styles.footerLink}>Create an account</Text>
              </AnimatedPressable>
            </Link>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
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
    flexGrow: 1,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.xxl,
    paddingBottom: Spacing.xl,
    justifyContent: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: Spacing.xl,
  },
  logoBadge: {
    width: 64,
    height: 64,
    borderRadius: Radius.lg,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  title: {
    ...Typography.h1,
    marginBottom: 6,
  },
  subtitle: {
    ...Typography.body,
    color: Colors.secondaryText,
    textAlign: 'center',
  },
  configCard: {
    backgroundColor: Colors.warningLight,
    borderColor: '#FDE68A',
    marginBottom: Spacing.lg,
  },
  configRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginBottom: 6,
  },
  configTitle: {
    ...Typography.bodyMedium,
    color: '#92400E',
  },
  configBody: {
    ...Typography.caption,
    color: '#92400E',
    lineHeight: 19,
  },
  mono: {
    fontWeight: '700',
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
  forgotRow: {
    alignItems: 'flex-end',
  },
  forgotLink: {
    ...Typography.captionMedium,
    color: Colors.primary,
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
});
