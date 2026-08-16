import React, { useCallback } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TEMPLATES } from '../src/model/templates';
import { useDocStore } from '../src/store/docStore';
import { ui } from '../src/render/theme';

export default function Gallery(): React.ReactElement {
  const router = useRouter();
  const replace = useDocStore((s) => s.replace);
  const insets = useSafeAreaInsets();

  const start = useCallback(
    (templateId: string) => {
      const t = TEMPLATES.find((x) => x.id === templateId);
      if (!t) return;
      const now = Date.now();
      replace(t.build(`${templateId}-${now}`, now));
      router.push(`/editor/${templateId}-${now}`);
    },
    [replace, router],
  );

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
    >
      <Text style={styles.lede}>
        Draw alt bikes. Tubes freehand, parts from the library, and the app tells you whether
        the thing would actually ride.
      </Text>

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
