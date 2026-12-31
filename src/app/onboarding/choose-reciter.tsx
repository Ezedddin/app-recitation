import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TextInput, View } from 'react-native';

import { ReciterCard } from '@/components/quran';
import { EmptyState, PrimaryButton, ScreenContainer } from '@/components/ui';
import { Colors, Radius, Spacing, Typography } from '@/constants';
import { useAsync } from '@/hooks/useAsync';
import { useReferencePreview } from '@/hooks/useReferencePreview';
import { quranService } from '@/services/quran';
import { reciterService } from '@/services/reciters';
import { useAppStore } from '@/stores/useAppStore';
import type { Reciter } from '@/types';

// Al-Fatihah, ayah 1 — used as the fixed "preview" clip for every reciter.
const PREVIEW_SURAH_ID = '1';
const PREVIEW_AYAH_NUMBER = 1;

export default function ChooseReciterScreen() {
  const [query, setQuery] = useState('');
  const { data: results, loading, error, retry } = useAsync(() => reciterService.search(query), [query]);
  const [selectedId, setSelectedId] = useState<string | null>(useAppStore.getState().selectedReciterId);
  const preview = useReferencePreview();
  const completeOnboarding = useAppStore((state) => state.completeOnboarding);
  const selectReciter = useAppStore((state) => state.selectReciter);

  const handlePreview = (reciter: Reciter) =>
    preview.toggle(reciter.id, async () => {
      const entries = await quranService.getReferenceAudio(PREVIEW_SURAH_ID, PREVIEW_AYAH_NUMBER);
      return entries.find((entry) => entry.reciterId === reciter.id)?.ayahAudioUrl ?? null;
    });

  const handleContinue = () => {
    if (!selectedId) return;
    selectReciter(selectedId);
    completeOnboarding();
    router.replace('/(tabs)');
  };

  return (
    <ScreenContainer edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Text style={styles.headline}>Who inspires your recitation?</Text>
        <Text style={styles.subtitle}>Choose a reciter whose style you would like to learn from.</Text>
      </View>

      <View style={styles.searchRow}>
        <Ionicons name="search" size={18} color={Colors.secondaryText} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search for a reciter"
          placeholderTextColor={Colors.secondaryText}
          style={styles.searchInput}
          accessibilityLabel="Search for a reciter"
        />
      </View>

      {preview.problem ? (
        <Text style={styles.previewUnavailable}>
          {preview.problem === 'unavailable'
            ? 'No preview audio available for that reciter yet.'
            : "Couldn't play this preview. Check your connection and try again."}
        </Text>
      ) : null}

      <FlatList
        data={results}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <ReciterCard
            reciter={item}
            selected={item.id === selectedId}
            isPreviewPlaying={preview.playingKey === item.id}
            onSelect={() => setSelectedId(item.id)}
            onPreviewPress={() => handlePreview(item)}
          />
        )}
        ItemSeparatorComponent={() => <View style={{ height: Spacing.sm }} />}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={Colors.primary} style={styles.loading} />
          ) : error ? (
            <EmptyState
              icon="cloud-offline-outline"
              title="Couldn't load the reciters"
              message={error.message}
              actionLabel="Try again"
              onAction={retry}
            />
          ) : (
            <EmptyState icon="search-outline" title="No reciters found" message="Try a different name or style." />
          )
        }
      />

      <PrimaryButton label="Learn this style" onPress={handleContinue} disabled={!selectedId} style={styles.cta} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: Spacing.xxs,
    marginBottom: Spacing.md,
  },
  headline: {
    ...Typography.title1,
    color: Colors.text,
  },
  subtitle: {
    ...Typography.callout,
    color: Colors.secondaryText,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.surface,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.md,
    height: 44,
    marginBottom: Spacing.md,
  },
  searchInput: {
    flex: 1,
    ...Typography.body,
    color: Colors.text,
  },
  previewUnavailable: {
    ...Typography.caption,
    color: Colors.goldAccent,
    marginBottom: Spacing.sm,
  },
  loading: {
    marginTop: Spacing.xxl,
  },
  list: {
    paddingBottom: Spacing.md,
  },
  cta: {
    marginBottom: Spacing.lg,
  },
});
