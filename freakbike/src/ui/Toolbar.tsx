/**
 * Editor chrome.
 *
 * The tool rail is vertical and on the left, not a bottom bar: the bottom of
 * the screen belongs to the sheet and to the resting thumb.
 */

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Tool } from '../store/uiStore';
import { ui } from '../render/theme';

const TOOLS: { id: Tool; glyph: string; label: string }[] = [
  { id: 'select', glyph: '↖', label: 'Select' },
  { id: 'tube', glyph: '╱', label: 'Draw tube' },
  { id: 'bend', glyph: '⌒', label: 'Bend' },
  { id: 'part', glyph: '⊕', label: 'Parts' },
  { id: 'measure', glyph: '⇹', label: 'Measure' },
];

export function ToolRail({
  tool,
  onChange,
}: {
  tool: Tool;
  onChange: (t: Tool) => void;
}): React.ReactElement {
  return (
    <View style={styles.rail}>
      {TOOLS.map((t) => {
        const active = t.id === tool;
        return (
          <Pressable
            key={t.id}
            onPress={() => onChange(t.id)}
            style={[styles.railButton, active && styles.railButtonActive]}
            accessibilityRole="button"
            accessibilityLabel={t.label}
            accessibilityState={{ selected: active }}
          >
            <Text style={[styles.railGlyph, active && styles.railGlyphActive]}>{t.glyph}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function TopBar({
  title,
  canUndo,
  canRedo,
  onBack,
  onUndo,
  onRedo,
  onToggleFindings,
  findingsBadge,
  onShare,
  sharing,
}: {
  title: string;
  canUndo: boolean;
  canRedo: boolean;
  onBack: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleFindings: () => void;
  findingsBadge: { count: number; color: string } | null;
  onShare: () => void;
  sharing: boolean;
}): React.ReactElement {
  return (
    <View style={styles.topBar} pointerEvents="box-none">
      <View style={styles.topLeft}>
        <IconButton label="Back" glyph="‹" onPress={onBack} />
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
      </View>
      <View style={styles.topRight}>
        <IconButton label="Undo" glyph="↺" onPress={onUndo} disabled={!canUndo} />
        <IconButton label="Redo" glyph="↻" onPress={onRedo} disabled={!canRedo} />
        <IconButton
          label="Share a picture of this bike"
          glyph={sharing ? '…' : '↥'}
          onPress={onShare}
          disabled={sharing}
        />
        <Pressable
          onPress={onToggleFindings}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Show the numbers and warnings"
        >
          <Text style={styles.iconGlyph}>ⓘ</Text>
          {findingsBadge && findingsBadge.count > 0 && (
            <View style={[styles.badge, { backgroundColor: findingsBadge.color }]}>
              <Text style={styles.badgeText}>{findingsBadge.count}</Text>
            </View>
          )}
        </Pressable>
      </View>
    </View>
  );
}

function IconButton({
  glyph,
  label,
  onPress,
  disabled,
}: {
  glyph: string;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}): React.ReactElement {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.iconButton, disabled && styles.iconDisabled]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
    >
      <Text style={styles.iconGlyph}>{glyph}</Text>
    </Pressable>
  );
}

const CHIP = {
  backgroundColor: ui.panel,
  borderColor: ui.panelBorder,
  borderWidth: StyleSheet.hairlineWidth,
} as const;

const styles = StyleSheet.create({
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  topLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: ui.text, fontSize: 15, fontWeight: '600', flexShrink: 1 },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    ...CHIP,
  },
  iconDisabled: { opacity: 0.35 },
  iconGlyph: { color: ui.text, fontSize: 20, lineHeight: 24 },
  badge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#0b0e12', fontSize: 10, fontWeight: '800' },
  rail: {
    position: 'absolute',
    left: 12,
    top: '32%',
    gap: 8,
    borderRadius: 24,
    padding: 4,
    ...CHIP,
  },
  railButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  railButtonActive: { backgroundColor: ui.accent },
  railGlyph: { color: ui.textDim, fontSize: 18 },
  railGlyphActive: { color: '#0b0e12', fontWeight: '700' },
});
