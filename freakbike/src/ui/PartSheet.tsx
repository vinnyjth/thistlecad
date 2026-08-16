/**
 * The parts picker.
 *
 * Category tabs plus a list, sorted so the parts that suit the current
 * archetype come first. Tapping a part arms it for placement; the next tap on
 * the canvas drops it.
 *
 * Deliberately tap-to-arm rather than drag-out-of-a-drawer: a drag that
 * starts inside a sheet and ends on a canvas underneath it has to fight the
 * sheet's own scroll gesture, and on a phone the sheet covers the part of the
 * drawing you are aiming at.
 */

import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Archetype } from '../model/doc';
import { CATEGORY_LABEL, CATEGORY_ORDER, suitedTo } from '../parts/registry';
import type { PartCategory, PartDef } from '../parts/types';
import { ui } from '../render/theme';

export function PartSheet({
  archetype,
  armed,
  onArm,
  onClose,
}: {
  archetype: Archetype;
  armed: PartDef | null;
  onArm: (def: PartDef | null) => void;
  onClose: () => void;
}): React.ReactElement {
  const [category, setCategory] = useState<PartCategory>('wheel');
  const parts = useMemo(() => suitedTo(archetype, category), [archetype, category]);
  const suits = useMemo(
    () => new Set(parts.filter((p) => p.suits.includes(archetype)).map((p) => p.id)),
    [parts, archetype],
  );

  return (
    <View style={styles.sheet}>
      <View style={styles.header}>
        <Text style={styles.title}>Parts</Text>
        <Pressable
          onPress={onClose}
          style={styles.close}
          accessibilityRole="button"
          accessibilityLabel="Close the parts list"
        >
          <Text style={styles.closeGlyph}>✕</Text>
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabsRow}>
        <View style={styles.tabs}>
          {CATEGORY_ORDER.map((c) => {
            const active = c === category;
            return (
              <Pressable
                key={c}
                onPress={() => setCategory(c)}
                style={[styles.tab, active && styles.tabActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {CATEGORY_LABEL[c]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      <ScrollView contentContainerStyle={styles.list}>
        {parts.map((p) => {
          const isArmed = armed?.id === p.id;
          return (
            <Pressable
              key={p.id}
              onPress={() => onArm(isArmed ? null : p)}
              style={[styles.row, isArmed && styles.rowArmed]}
              accessibilityRole="button"
              accessibilityLabel={`Place a ${p.name}`}
              accessibilityState={{ selected: isArmed }}
            >
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>{p.name}</Text>
                <Text style={styles.rowTags}>
                  {suits.has(p.id) ? '★ ' : ''}
                  {p.tags.join(' · ')}
                </Text>
              </View>
              <Text style={[styles.rowAction, isArmed && styles.rowActionArmed]}>
                {isArmed ? 'Tap canvas' : 'Place'}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: ui.canvas },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
  },
  title: { color: ui.text, fontSize: 20, fontWeight: '700' },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  closeGlyph: { color: ui.text, fontSize: 15 },
  tabsRow: { flexGrow: 0 },
  tabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 10 },
  tab: {
    paddingVertical: 7,
    paddingHorizontal: 13,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  tabActive: { backgroundColor: ui.accent },
  tabText: { color: ui.textDim, fontSize: 13, fontWeight: '600' },
  tabTextActive: { color: '#0b0e12' },
  list: { paddingHorizontal: 16, paddingBottom: 48, gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
  },
  rowArmed: { borderColor: ui.accent, backgroundColor: 'rgba(224,96,58,0.12)' },
  rowText: { flex: 1, gap: 3 },
  rowTitle: { color: ui.text, fontSize: 15, fontWeight: '600' },
  rowTags: { color: ui.textDim, fontSize: 12 },
  rowAction: { color: ui.textDim, fontSize: 13, fontWeight: '600' },
  rowActionArmed: { color: ui.accent },
});
