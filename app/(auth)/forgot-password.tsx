import { useRouter } from 'expo-router';
import { AlertCircle, CheckCircle2, Mail } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Colors, Radius, Spacing, Typography } from '@/constants/theme';
import { sendPasswordResetEmail } from '@/services/authService';
import { normalizeError } from '@/utils/formatting';
import { triggerHaptic } from '@/utils/haptics';
import { validateEmail } from '@/utils/validation';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const handleSubmit = async () => {
    setError(null);
    const emailErr = validateEmail(email);
    if (emailErr) {
      setError(emailErr);
      return;
    }

    setLoading(true);
    try {
      await sendPasswordResetEmail(email);
      await triggerHaptic('success');
      setSent(true);
    } catch (err) {
      await triggerHaptic('error');
      setError(normalizeError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      <ScreenHeader title="Reset Password" showBack />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          {sent ? (
            <View style={styles.sentCard}>
              <View style={styles.sentIcon}>
                <CheckCircle2 size={40} color={Colors.success} />
              </View>
              <Text style={styles.sentTitle}>Check your inbox</Text>
              <Text style={styles.sentBody}>
                If an account exists for{' '}
                <Text style={{ fontWeight: '600', color: Colors.primaryText }}>
                  {email.trim().toLowerCase()}
                </Text>
                , we sent instructions to reset your password.
              </Text>
              <Button title="Back to Sign In" onPress={() => router.back()} />
            </View>
          ) : (
            <View style={styles.form}>
              <Text style={styles.lead}>
                Enter the email address associated with your Connect account and we will send
                you a link to reset your password.
              </Text>

              {error ? (
                <View style={styles.errorBanner}>
                  <AlertCircle size={18} color={Colors.error} />
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              <Input
                label="Email Address"
                placeholder="you@example.com"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                leftIcon={<Mail size={18} color={Colors.secondaryText} />}
              />

              <Button
                title="Send Reset Link"
                onPress={handleSubmit}
                loading={loading}
              />
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  flex: {
    flex: 1,
  },
  scroll: {
    padding: Spacing.lg,
    flexGrow: 1,
  },
  form: {
    gap: Spacing.md,
    paddingTop: Spacing.md,
  },
  lead: {
    ...Typography.body,
    color: Colors.secondaryText,
    lineHeight: 22,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.errorLight,
    borderRadius: Radius.md,
    padding: Spacing.sm,
  },
  errorText: {
    ...Typography.captionMedium,
    color: Colors.error,
    flex: 1,
  },
  sentCard: {
    alignItems: 'center',
    paddingTop: Spacing.xxl,
    gap: Spacing.md,
  },
  sentIcon: {
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: Colors.successLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sentTitle: {
    ...Typography.h2,
  },
  sentBody: {
    ...Typography.body,
    color: Colors.secondaryText,
    textAlign: 'center',
    marginBottom: Spacing.sm,
  },
});
