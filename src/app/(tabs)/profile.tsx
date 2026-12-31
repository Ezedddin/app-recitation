import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ScreenContainer, SectionHeader } from '@/components/ui';
import { Colors, Radius, Spacing, Typography } from '@/constants';
import { useAsync } from '@/hooks/useAsync';
import { isPremium, presentPaywall, presentSubscriptionManagement } from '@/services/purchases';
import { reciterService } from '@/services/reciters';
import { getUserId } from '@/services/user/userId';
import { useAppStore } from '@/stores/useAppStore';

const SETTINGS_ROWS: { icon: keyof typeof Ionicons.glyphMap; label: string }[] = [
  { icon: 'text-outline', label: 'Arabic text settings' },
  { icon: 'volume-medium-outline', label: 'Audio settings' },
  { icon: 'speedometer-outline', label: 'Playback speed' },
  { icon: 'notifications-outline', label: 'Notifications' },
  { icon: 'person-circle-outline', label: 'Account' },
];

const LEGAL_ROWS = [
  { icon: 'shield-checkmark-outline', label: 'Privacy Policy', document: 'privacy' },
  { icon: 'document-text-outline', label: 'Terms of Use', document: 'terms' },
] as const;

export default function ProfileScreen() {
  const selectedReciterId = useAppStore((state) => state.selectedReciterId);
  const hasAiConsent = useAppStore((state) => state.aiConsentAt !== null);
  const [subscriptionVersion, setSubscriptionVersion] = useState(0);
  const { data: premium } = useAsync(() => isPremium(), [subscriptionVersion]);
  const [subscriptionError, setSubscriptionError] = useState<string | null>(null);

  const openSubscription = () => {
    setSubscriptionError(null);
    (premium ? presentSubscriptionManagement() : presentPaywall())
      .catch((error: unknown) => setSubscriptionError(error instanceof Error ? error.message : String(error)))
      .finally(() => setSubscriptionVersion((v) => v + 1));
  };

  const { data: userId } = useAsync(() => getUserId(), []);
  const { data: reciter } = useAsync(
    () => (selectedReciterId ? reciterService.getById(selectedReciterId) : Promise.resolve(undefined)),
    [selectedReciterId],
  );

  return (
    <ScreenContainer edges={['top', 'bottom']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <Text style={styles.headline}>Profile</Text>

        <View style={styles.card}>
          <View style={styles.avatar}>
            <Ionicons name="person" size={28} color={Colors.primaryDark} />
          </View>
          <View style={styles.cardInfo}>
            <Text style={styles.name}>Your recitation journey</Text>
            <Text style={styles.detail}>Training goal: Improve pronunciation</Text>
            <Text style={styles.detail}>Daily practice goal: 10 minutes</Text>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change reciter"
          onPress={() => router.push('/onboarding/choose-reciter')}
          style={styles.reciterRow}>
          <View style={styles.reciterInfo}>
            <Text style={styles.reciterLabel}>Learning from</Text>
            <Text style={styles.reciterName}>{reciter?.name}</Text>
          </View>
          <Text style={styles.changeLabel}>Change</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Your Voice"
          onPress={() => router.push('/onboarding/voice-results')}
          style={styles.reciterRow}>
          <View style={styles.reciterInfo}>
            <Text style={styles.reciterLabel}>Your natural strengths and style</Text>
            <Text style={styles.reciterName}>Your Voice</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={Colors.secondaryText} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Subscription"
          onPress={openSubscription}
          style={styles.reciterRow}>
          <View style={styles.reciterInfo}>
            <Text style={styles.reciterLabel}>Subscription</Text>
            <Text style={styles.reciterName}>{premium ? 'Premium — unlimited' : 'Free — 1 ayah per day'}</Text>
            {subscriptionError ? <Text style={styles.errorText}>{subscriptionError}</Text> : null}
          </View>
          <Text style={styles.changeLabel}>{premium ? 'Manage' : 'Upgrade'}</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="AI feedback permission"
          onPress={() => router.push('/ai-consent')}
          style={styles.reciterRow}>
          <View style={styles.reciterInfo}>
            <Text style={styles.reciterLabel}>AI feedback</Text>
            <Text style={styles.reciterName}>{hasAiConsent ? 'Permission given' : 'Off — no permission'}</Text>
          </View>
          <Text style={styles.changeLabel}>Change</Text>
        </Pressable>

        <SectionHeader title="Settings" />
        <View style={styles.settingsList}>
          {SETTINGS_ROWS.map((row) => (
            <View key={row.label} style={styles.settingsRow}>
              <Ionicons name={row.icon} size={18} color={Colors.secondaryText} />
              <Text style={styles.settingsLabel}>{row.label}</Text>
              <Text style={styles.comingSoon}>Coming soon</Text>
            </View>
          ))}
        </View>

        <View style={[styles.settingsList, styles.legalList]}>
          {LEGAL_ROWS.map((row) => (
            <Pressable
              key={row.document}
              accessibilityRole="link"
              accessibilityLabel={row.label}
              onPress={() => router.push({ pathname: '/legal/[document]', params: { document: row.document } })}
              style={styles.settingsRow}>
              <Ionicons name={row.icon} size={18} color={Colors.secondaryText} />
              <Text style={styles.settingsLabel}>{row.label}</Text>
              <Ionicons name="chevron-forward" size={18} color={Colors.secondaryText} />
            </Pressable>
          ))}
        </View>

        {userId ? (
          <Text selectable style={styles.appId}>
            App ID: {userId}
          </Text>
        ) : null}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingBottom: Spacing.xxl,
  },
  headline: {
    ...Typography.title1,
    color: Colors.text,
    marginTop: Spacing.md,
    marginBottom: Spacing.md,
  },
  card: {
    flexDirection: 'row',
    gap: Spacing.sm,
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Colors.sageMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardInfo: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...Typography.bodyEmphasis,
    color: Colors.text,
  },
  detail: {
    ...Typography.footnote,
    color: Colors.secondaryText,
  },
  reciterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  reciterInfo: {
    flex: 1,
    gap: 2,
  },
  reciterLabel: {
    ...Typography.caption,
    color: Colors.secondaryText,
  },
  reciterName: {
    ...Typography.bodyEmphasis,
    color: Colors.text,
  },
  errorText: {
    ...Typography.footnote,
    color: Colors.feedbackCaution,
  },
  changeLabel: {
    ...Typography.subhead,
    color: Colors.primary,
  },
  settingsList: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    overflow: 'hidden',
  },
  appId: {
    ...Typography.caption,
    color: Colors.tertiaryText,
    textAlign: 'center',
    marginTop: Spacing.md,
  },
  legalList: {
    marginTop: Spacing.lg,
  },
  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: Colors.divider,
  },
  settingsLabel: {
    ...Typography.body,
    color: Colors.text,
    flex: 1,
  },
  comingSoon: {
    ...Typography.caption,
    color: Colors.tertiaryText,
  },
});
