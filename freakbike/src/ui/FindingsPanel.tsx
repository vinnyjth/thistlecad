/**
 * The plausibility readout.
 *
 * Deliberately a passive panel rather than anything modal or blocking. The
 * findings are advice about a drawing the user meant to make.
 */

import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Finding } from '../model/checks';
import { severityColor, ui } from '../render/theme';

const LABEL: Record<Finding['severity'], string> = {
  error: 'Problem',
  warn: 'Check',
  info: 'Note',
};

export function FindingsPanel({
  findings,
  spec,
}: {
  findings: Finding[];
  spec: { label: string; value: string }[];
}): React.ReactElement {
  return (
    <ScrollView style={styles.panel} contentContainerStyle={styles.content}>
      <Text style={styles.section}>Numbers</Text>
      <View style={styles.specGrid}>
        {spec.map((s) => (
          <View key={s.label} style={styles.specCell}>
            <Text style={styles.specValue}>{s.value}</Text>
            <Text style={styles.specLabel}>{s.label}</Text>
          </View>
        ))}
      </View>

      <Text style={styles.section}>
        {findings.length === 0 ? 'Nothing to flag' : `${findings.length} notes`}
      </Text>
      {findings.map((f) => (
        <View key={f.id} style={styles.finding}>
          <View style={[styles.dot, { backgroundColor: severityColor(f.severity) }]} />
          <View style={styles.findingText}>
            <Text style={styles.findingTitle}>
              <Text style={{ color: severityColor(f.severity) }}>{LABEL[f.severity]} · </Text>
              {f.title}
            </Text>
            <Text style={styles.findingBody}>{f.message}</Text>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1, backgroundColor: 'transparent' },
  content: { padding: 16, gap: 10, paddingBottom: 48 },
  section: {
    color: ui.textDim,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    marginTop: 6,
  },
  specGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  specCell: {
    minWidth: 92,
    flexGrow: 1,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 2,
  },
  specValue: { color: ui.text, fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  specLabel: { color: ui.textDim, fontSize: 11 },
  finding: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
  findingText: { flex: 1, gap: 3 },
  findingTitle: { color: ui.text, fontSize: 14, fontWeight: '600' },
  findingBody: { color: ui.textDim, fontSize: 13, lineHeight: 18 },
});
