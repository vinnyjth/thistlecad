import React, { useCallback, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TEMPLATES } from '../src/model/templates';
import type { GalleryEntry } from '../src/model/serialize';
import { deleteSketch, listSketches, loadSketch } from '../src/store/persistence';
import { useDocStore } from '../src/store/docStore';
import { ui } from '../src/render/theme';

export default function Gallery(): React.ReactElement {
  const router = useRouter();
  const replace = useDocStore((s) => s.replace);
  const insets = useSafeAreaInsets();
  const [saved, setSaved] = useState<GalleryEntry[]>([]);

  // Re-read on focus so a bike edited and backed out of shows its new name
  // and position immediately.
  useFocusEffect(
    useCallback(() => {
      try {
        setSaved(listSketches());
      } catch {
        setSaved([]);
      }
    }, []),
  );

  const start = useCallback(
    (templateId: string) => {
      const t = TEMPLATES.find((x) => x.id === templateId);
      if (!t) return;
      const now = Date.now();
      const id = `${templateId}-${now}`;
      replace(t.build(id, now));
      router.push(`/editor/${id}`);
    },
    [replace, router],
  );

  const open = useCallback(
    (id: string) => {
      const doc = loadSketch(id);
      if (!doc) return;
      replace(doc);
      router.push(`/editor/${id}`);
    },
    [replace, router],
  );

  const remove = useCallback((entry: GalleryEntry) => {
    const drop = (): void => {
      deleteSketch(entry.id);
      setSaved(listSketches());
    };
    if (Platform.OS === 'web') {
      drop();
      return;
    }
    Alert.alert(`Delete “${entry.name}”?`, 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: drop },
    ]);
  }, []);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
    >
      <Text style={styles.lede}>
        Draw alt bikes. Tubes freehand, parts from the library, and the app tells you whether
        the thing would actually ride.
      </Text>

      {saved.length > 0 && (
        <>
          <Text style={styles.section}>Your bikes</Text>
          {saved.map((b) => (
            <Pressable
              key={b.id}
              style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
              onPress={() => open(b.id)}
              onLongPress={() => remove(b)}
              accessibilityRole="button"
              accessibilityLabel={`Open ${b.name}`}
            >
              <View style={styles.cardText}>
                <Text style={styles.cardTitle}>{b.name}</Text>
                <Text style={styles.cardBlurb}>
                  {b.archetype === 'blank' ? 'sketch' : b.archetype} · {when(b.updatedAt)}
                </Text>
              </View>
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          ))}
          <Text style={styles.footnote}>Long-press a bike to delete it.</Text>
        </>
      )}

      <Text style={styles.section}>Start from</Text>
      {TEMPLATES.map((t) => (
        <Pressable
          key={t.id}
          style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
          onPress={() => start(t.id)}
          accessibilityRole="button"
          accessibilityLabel={`Start a new ${t.name}`}
        >
          <View style={styles.cardText}>
            <Text style={styles.cardTitle}>{t.name}</Text>
            <Text style={styles.cardBlurb}>{t.blurb}</Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function when(ts: number): string {
  if (!ts) return 'never saved';
  const mins = Math.round((Date.now() - ts) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: ui.canvas },
  content: { padding: 20, gap: 12 },
  lede: { color: ui.textDim, fontSize: 15, lineHeight: 21, marginBottom: 8 },
  section: {
    color: ui.textDim,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    marginTop: 8,
  },
  footnote: { color: ui.textDim, fontSize: 12, opacity: 0.7 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: ui.panel,
    borderColor: ui.panelBorder,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    padding: 16,
  },
  cardPressed: { opacity: 0.7 },
  cardText: { flex: 1, gap: 4 },
  cardTitle: { color: ui.text, fontSize: 17, fontWeight: '600' },
  cardBlurb: { color: ui.textDim, fontSize: 13, lineHeight: 18 },
  chevron: { color: ui.textDim, fontSize: 26, lineHeight: 26 },
});
