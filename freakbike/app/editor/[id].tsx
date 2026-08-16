import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { runChecks } from '../../src/model/checks';
import { buildSpec } from '../../src/model/spec';
import { CanvasHost } from '../../src/render/CanvasHost';
import { shareImage, type CanvasRef } from '../../src/render/exportImage';
import { useCamera } from '../../src/render/useCamera';
import { useTools } from '../../src/render/useTools';
import { severityColor, ui } from '../../src/render/theme';
import { useDocStore } from '../../src/store/docStore';
import { useAutosave } from '../../src/store/useAutosave';
import { useUiStore, type Tool } from '../../src/store/uiStore';
import type { PartDef } from '../../src/parts/types';
import { FindingsPanel } from '../../src/ui/FindingsPanel';
import { PartSheet } from '../../src/ui/PartSheet';
import { ToolRail, TopBar } from '../../src/ui/Toolbar';

/** Keep a chrome press from reaching the canvas gesture underneath. */
const swallow = (e: { stopPropagation: () => void }): void => e.stopPropagation();

export default function Editor(): React.ReactElement {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const camera = useCamera();

  const doc = useDocStore((s) => s.doc);
  const apply = useDocStore((s) => s.apply);
  const beginEdit = useDocStore((s) => s.beginEdit);
  const endEdit = useDocStore((s) => s.endEdit);
  const undo = useDocStore((s) => s.undo);
  const redo = useDocStore((s) => s.redo);
  const past = useDocStore((s) => s.past);
  const future = useDocStore((s) => s.future);

  const tool = useUiStore((s) => s.tool);
  const setTool = useUiStore((s) => s.setTool);
  const selection = useUiStore((s) => s.selection);
  const select = useUiStore((s) => s.select);
  const snapEnabled = useUiStore((s) => s.snapEnabled);
  const lockAngles = useUiStore((s) => s.lockAngles);

  const [showFindings, setShowFindings] = useState(false);
  const [showParts, setShowParts] = useState(false);
  const [armedPart, setArmedPart] = useState<PartDef | null>(null);
  const [zoom, setZoom] = useState(0.25);
  const [sharing, setSharing] = useState(false);
  const canvasRef = useRef<CanvasRef | null>(null);

  useAutosave(doc);

  const tools = useTools({
    doc, camera, tool, selection, snapEnabled, lockAngles,
    apply, beginEdit, endEdit, select,
    armedPart,
    onPartPlaced: () => setArmedPart(null),
  });

  // Checks are pure and take about a millisecond here, but they still only
  // run when the document changes — never while panning.
  const findings = useMemo(() => runChecks(doc), [doc]);
  const spec = useMemo(() => buildSpec(doc), [doc]);

  const worst = findings[0];
  const badge = worst
    ? {
        count: findings.filter((f) => f.severity !== 'info').length,
        color: severityColor(worst.severity),
      }
    : null;

  const onShare = useCallback(async () => {
    setSharing(true);
    try {
      await shareImage(canvasRef.current, doc);
    } catch {
      // A cancelled share sheet is not an error worth reporting.
    } finally {
      setSharing(false);
    }
  }, [doc]);

  const switchTool = useCallback(
    (t: Tool) => {
      tools.cancelPending();
      setTool(t);
      // The parts tool has nothing to do until something is armed, so open
      // the picker with it rather than making that a second, hidden step.
      if (t === 'part') setShowParts(true);
      else setArmedPart(null);
    },
    [tools, setTool],
  );

  return (
    <View style={styles.screen}>
      <CanvasHost
        doc={doc}
        camera={camera}
        toolGesture={tools.gesture}
        onZoomSettled={setZoom}
        onCanvasRef={(r) => {
          canvasRef.current = r;
        }}
        // Tapping is how a tube gets drawn, so the double-tap recogniser
        // only runs where taps are not the primary action.
        enableDoubleTapFit={tool === 'select'}
        overlay={{
          selection,
          indicator: tools.indicator,
          pending: tools.pending,
          k: zoom,
        }}
      />

      <View
        style={[styles.chrome, { paddingTop: insets.top + 8 }]}
        pointerEvents="box-none"
      >
        <TopBar
          title={doc.name}
          canUndo={past.length > 0}
          canRedo={future.length > 0}
          onBack={() => router.back()}
          onUndo={undo}
          onRedo={redo}
          onToggleFindings={() => setShowFindings(true)}
          findingsBadge={badge}
          onShare={onShare}
          sharing={sharing}
        />
        <ToolRail tool={tool} onChange={switchTool} />
      </View>

      {/* Replaces the hover feedback touch does not have. */}
      {tools.hud !== '' && (
        <View style={[styles.hud, { top: insets.top + 60 }]} pointerEvents="none">
          <Text style={styles.hudText}>{tools.hud}</Text>
        </View>
      )}

      {tool === 'tube' && tools.pending.length > 0 && (
        <View
          style={[styles.actions, { bottom: insets.bottom + 20 }]}
          // Stop a press on the chrome from also registering as a canvas
          // tap. The gesture recogniser hit-tests from the root, so without
          // this, pressing "Finish tube" immediately starts a new one.
          onPointerDown={swallow}
        >
          <Pressable style={styles.actionGhost} onPress={tools.cancelPending}>
            <Text style={styles.actionGhostText}>Cancel</Text>
          </Pressable>
          <Pressable
            style={[styles.action, tools.pending.length < 2 && styles.actionDisabled]}
            onPress={tools.commitPending}
            disabled={tools.pending.length < 2}
          >
            <Text style={styles.actionText}>
              Finish tube ({tools.pending.length}{' '}
              {tools.pending.length === 1 ? 'point' : 'points'})
            </Text>
          </Pressable>
        </View>
      )}

      {tool === 'tube' && tools.pending.length === 0 && (
        <Hint bottom={insets.bottom}>Tap to place the first point of a tube.</Hint>
      )}
      {tool === 'bend' && <Hint bottom={insets.bottom}>Tap a tube to add a bend.</Hint>}
      {tool === 'part' && !armedPart && (
        <Pressable
          style={[styles.hint, { bottom: insets.bottom + 20 }]}
          onPress={() => setShowParts(true)}
          onPointerDown={swallow}
          accessibilityRole="button"
          accessibilityLabel="Open the parts list"
        >
          <Text style={styles.hintText}>Choose a part to place.</Text>
        </Pressable>
      )}
      {tool === 'part' && armedPart && (
        <View style={[styles.actions, { bottom: insets.bottom + 20 }]} onPointerDown={swallow}>
          <Pressable style={styles.actionGhost} onPress={() => setArmedPart(null)}>
            <Text style={styles.actionGhostText}>Cancel</Text>
          </Pressable>
          <View style={[styles.action, styles.armed]}>
            <Text style={styles.actionText}>Tap to place the {armedPart.name}</Text>
          </View>
        </View>
      )}
      {tool === 'measure' && <Hint bottom={insets.bottom}>Measuring is not wired up yet.</Hint>}

      <Modal
        visible={showParts}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowParts(false)}
      >
        <PartSheet
          archetype={doc.archetype}
          armed={armedPart}
          onArm={(def) => {
            setArmedPart(def);
            if (def) setShowParts(false);
          }}
          onClose={() => setShowParts(false)}
        />
      </Modal>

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

function Hint({
  children,
  bottom,
}: {
  children: React.ReactNode;
  bottom: number;
}): React.ReactElement {
  return (
    <View style={[styles.hint, { bottom: bottom + 20 }]} pointerEvents="none">
      <Text style={styles.hintText}>{children}</Text>
    </View>
  );
}

const PANEL = {
  backgroundColor: ui.panel,
  borderColor: ui.panelBorder,
  borderWidth: StyleSheet.hairlineWidth,
} as const;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: ui.canvas },
  chrome: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  hud: {
    position: 'absolute',
    alignSelf: 'center',
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 14,
    ...PANEL,
  },
  hudText: {
    color: ui.snap,
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  hint: {
    position: 'absolute',
    left: 16,
    right: 16,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    ...PANEL,
  },
  hintText: { color: ui.textDim, fontSize: 13, textAlign: 'center' },
  actions: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', gap: 10 },
  action: {
    flex: 1,
    backgroundColor: ui.accent,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionDisabled: { opacity: 0.4 },
  armed: { backgroundColor: ui.accent },
  actionText: { color: '#0b0e12', fontSize: 15, fontWeight: '700' },
  actionGhost: { borderRadius: 12, paddingVertical: 13, paddingHorizontal: 18, ...PANEL },
  actionGhostText: { color: ui.text, fontSize: 15, fontWeight: '600' },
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
