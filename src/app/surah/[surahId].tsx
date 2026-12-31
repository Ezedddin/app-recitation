import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';

import { AyahCard } from '@/components/quran';
import { BackHeader, EmptyState, ScreenContainer } from '@/components/ui';
import { Colors, Spacing, Typography } from '@/constants';
import { useAsync } from '@/hooks/useAsync';
import { useReferencePreview } from '@/hooks/useReferencePreview';
import { quranService } from '@/services/quran';
import { isFlowAttempt, useAppStore } from '@/stores/useAppStore';

export default function AyahListScreen() {
  const { surahId } = useLocalSearchParams<{ surahId: string }>();
  const { data: surah } = useAsync(() => quranService.getSurah(surahId), [surahId]);
  const { data: ayahs, loading, error, retry } = useAsync(() => quranService.getAyahs(surahId), [surahId]);
  const selectedReciterId = useAppStore((state) => state.selectedReciterId);
  const attempts = useAppStore((state) => state.attempts);
  const setLastPosition = useAppStore((state) => state.setLastPosition);

  const preview = useReferencePreview();

  const bestScoreByAyah = useMemo(() => {
    const map = new Map<number, number>();
    for (const attempt of attempts) {
      if (attempt.surahId !== surahId || isFlowAttempt(attempt)) continue;
      map.set(attempt.ayahNumber, Math.max(map.get(attempt.ayahNumber) ?? 0, attempt.analysis.overallScore));
    }
    return map;
  }, [attempts, surahId]);

  const handlePlayReference = (ayahNumber: number) =>
    preview.toggle(String(ayahNumber), async () => {
      const entries = await quranService.getReferenceAudio(surahId, ayahNumber);
      return entries.find((entry) => entry.reciterId === selectedReciterId)?.ayahAudioUrl ?? null;
    });

  const handlePractice = (ayahNumber: number) => {
    setLastPosition(surahId, ayahNumber);
    router.push(`/practice/${surahId}/${ayahNumber}`);
  };

  return (
    <ScreenContainer edges={['top', 'bottom']}>
      <BackHeader title={surah?.transliteratedName ?? 'Surah'} subtitle={surah?.arabicName} />

      {preview.problem ? (
        <Text style={styles.previewProblem}>
          {preview.problem === 'unavailable'
            ? 'No audio available from your reciter for this ayah yet.'
            : "Couldn't play this ayah. Check your connection and try again."}
        </Text>
      ) : null}

      {loading ? (
        <ActivityIndicator color={Colors.primary} style={styles.loading} />
      ) : error || !ayahs || ayahs.length === 0 ? (
        <EmptyState
          icon="cloud-offline-outline"
          title="Couldn't load this surah"
          message={error?.message ?? 'Please try again later.'}
          actionLabel="Try again"
          onAction={retry}
        />
      ) : (
        <FlatList
          data={ayahs}
          keyExtractor={(item) => String(item.number)}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={{ height: Spacing.sm }} />}
          renderItem={({ item }) => (
            <AyahCard
              ayah={item}
              isPlayingReference={preview.playingKey === String(item.number)}
              bestScore={bestScoreByAyah.get(item.number)}
              onPlayReference={() => handlePlayReference(item.number)}
              onPractice={() => handlePractice(item.number)}
            />
          )}
        />
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  previewProblem: {
    ...Typography.footnote,
    color: Colors.feedbackCaution,
    marginBottom: Spacing.sm,
  },
  list: {
    paddingBottom: Spacing.xxl,
  },
  loading: {
    marginTop: Spacing.xxl,
  },
});
