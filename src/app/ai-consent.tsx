import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { BackHeader, Card, PrimaryButton, ScreenContainer, SecondaryButton } from '@/components/ui';
import { Colors, Spacing, Typography } from '@/constants';
import { useAppStore } from '@/stores/useAppStore';

const POINTS = [
  {
    heading: 'What is sent',
    text: 'Your voice recording, the Arabic text and the reciter’s recording. No name or email address.',
  },
  {
    heading: 'Who receives it',
    text: 'Our server, which passes it on to OpenAI, a company in the United States. OpenAI’s AI writes your score and feedback.',
  },
  {
    heading: 'How long it is kept',
    text: 'Our server deletes your recording right after the analysis. OpenAI can keep it for up to 30 days to detect abuse and does not train its models with it.',
  },
  {
    heading: 'Good to know',
    text: 'A recitation of the Quran can say something about your religious beliefs. That is why we ask for your explicit permission.',
  },
];

function goBack() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/');
  }
}

/**
 * Explicit permission to send recordings to OpenAI. Nothing is uploaded
 * without it (RemoteAnalysisService checks). Shown during onboarding
 * (`?next=onboarding`), when someone without permission wants to record, and
 * from Profile, where it can be withdrawn again.
 */
export default function AiConsentScreen() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const isOnboarding = next === 'onboarding';
  const consentAt = useAppStore((state) => state.aiConsentAt);
  const giveAiConsent = useAppStore((state) => state.giveAiConsent);
  const withdrawAiConsent = useAppStore((state) => state.withdrawAiConsent);

  const allow = () => {
    giveAiConsent();
    if (isOnboarding) {
      router.replace('/onboarding/discover-voice');
    } else {
      goBack();
    }
  };

  const decline = () => {
    withdrawAiConsent();
    if (isOnboarding) {
      router.replace('/onboarding/choose-reciter');
    } else {
      goBack();
    }
  };

  return (
    <ScreenContainer edges={['top', 'bottom']}>
      <BackHeader title="AI feedback" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <Text style={styles.headline}>May we send your recordings to OpenAI?</Text>
        <Text style={styles.intro}>
          To give you a score and feedback, AI has to listen to your recitation. This only happens when you send a
          recording for analysis.
        </Text>

        <Card style={styles.card}>
          {POINTS.map((point) => (
            <View key={point.heading} style={styles.point}>
              <Text style={styles.heading}>{point.heading}</Text>
              <Text style={styles.text}>{point.text}</Text>
            </View>
          ))}
        </Card>

        <Text style={styles.note}>
          Without permission you can still read and listen, but not get a score. You can change your choice at any time
          in Profile.{' '}
          <Text
            accessibilityRole="link"
            style={styles.link}
            onPress={() => router.push({ pathname: '/legal/[document]', params: { document: 'privacy' } })}>
            Read the Privacy Policy
          </Text>
        </Text>
      </ScrollView>

      <View style={styles.actions}>
        {consentAt && !isOnboarding ? (
          <>
            <Text style={styles.status}>You gave permission on {new Date(consentAt).toLocaleDateString()}.</Text>
            <SecondaryButton label="Withdraw permission" onPress={decline} />
          </>
        ) : (
          <>
            <PrimaryButton label="I give permission" onPress={allow} />
            <SecondaryButton label="Continue without AI" onPress={decline} />
          </>
        )}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.lg,
    gap: Spacing.md,
  },
  headline: {
    ...Typography.title1,
    color: Colors.text,
  },
  intro: {
    ...Typography.callout,
    color: Colors.secondaryText,
  },
  card: {
    gap: Spacing.md,
  },
  point: {
    gap: Spacing.xxs,
  },
  heading: {
    ...Typography.bodyEmphasis,
    color: Colors.text,
  },
  text: {
    ...Typography.callout,
    color: Colors.secondaryText,
  },
  note: {
    ...Typography.footnote,
    color: Colors.secondaryText,
  },
  link: {
    color: Colors.primary,
    textDecorationLine: 'underline',
  },
  actions: {
    gap: Spacing.sm,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.md,
  },
  status: {
    ...Typography.footnote,
    color: Colors.secondaryText,
    textAlign: 'center',
  },
});
