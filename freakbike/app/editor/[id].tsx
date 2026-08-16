import React, { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { runChecks } from '../../src/model/checks';
import { buildSpec } from '../../src/model/spec';
import { CanvasHost } from '../../src/render/CanvasHost';
import { useCamera } from '../../src/render/useCamera';
import { severityColor, ui } from '../../src/render/theme';
import { useDocStore } from '../../src/store/docStore';
import { useUiStore } from '../../src/store/uiStore';
import { FindingsPanel } from '../../src/ui/FindingsPanel';
import { ToolRail, TopBar } from '../../src/ui/Toolbar';

export default function Editor(): React.ReactElement {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const camera = useCamera();

  const doc = useDocStore((s) => s.doc);
  const undo = useDocStore((s) => s.undo);
  const redo = useDocStore((s) => s.redo);
  const past = useDocStore((s) => s.past);
  const future = useDocStore((s) => s.future);

  const tool = useUiStore((s) => s.tool);
  const setTool = useUiStore((s) => s.setTool);

  const [showFindings, setShowFindings] = useState(false);

  // Checks are pure and take about a millisecond at these sizes, but they are
  // still only recomputed when the document changes — never while panning.
  const findings = useMemo(() => runChecks(doc), [doc]);
  const spec = useMemo(() => buildSpec(doc), [doc]);

  const worst = findings[0];
  const badge = worst
    ? { count: findings.filter((f) => f.severity !== 'info').length, color: severityColor(worst.severity) }
    : null;

  return (
    <View style={styles.screen}>
      <CanvasHost doc={doc} camera={camera} />

      <View style={[styles.chrome, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
        <TopBar
          title={doc.name}
          canUndo={past.length > 0}
          canRedo={future.length > 0}
          onBack={() => router.back()}
          onUndo={undo}
          onRedo={redo}
          onToggleFindings={() => setShowFindings(true)}
          findingsBadge={badge}
        />
        <ToolRail tool={tool} onChange={setTool} />
      </View>

      {/* Placeholder until the drawing tools land — better an honest note
          than a rail of buttons that silently do nothing. */}
      {tool !== 'select' && (
        <View style={[styles.hint, { bottom: insets.bottom + 20 }]} pointerEvents="none">
          <Text style={styles.hintText}>
            {tool === 'part'
              ? 'The parts library is not wired to the canvas yet.'
              : 'Drawing tools are not wired up yet — pinch and drag to look around.'}
          </Text>
        </View>
      )}

      <Modal
        visible={showFindings}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowFindings(false)}
      >
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{doc.name}</Text>
            <Pressable
              onPress={() => setShowFindings(false)}
              accessibilityRole="button"
              accessibilityLabel="Close"
              style={styles.close}
            >
              <Text style={styles.closeGlyph}>✕</Text>
            </Pressable>
          </View>
          <FindingsPanel findings={findings} spec={spec} />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: ui.canvas },
  chrome: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  hint: {
    position: 'absolute',
    left: 16,
    right: 16,
    backgroundColor: ui.panel,
    borderColor: ui.panelBorder,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  hintText: { color: ui.textDim, fontSize: 13, textAlign: 'center' },
  sheet: { flex: 1, backgroundColor: ui.canvas },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 4,
  },
  sheetTitle: { color: ui.text, fontSize: 20, fontWeight: '700' },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  closeGlyph: { color: ui.text, fontSize: 15 },
});
