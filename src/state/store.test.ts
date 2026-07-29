import { describe, expect, it } from 'vitest';
import { defaultParams } from '../core/defaults';
import { mergeParams, useStore } from './store';

describe('undo/redo', () => {
  it('pushes, undoes, redoes, and coalesces drag edits', () => {
    const s = () => useStore.getState();
    const start = s().params;

    // Two distinct edits → two undo steps.
    s().setParams((p) => ({ ...p, stack: 600 }), 'stack');
    s().commitEdits();
    s().setParams((p) => ({ ...p, reach: 400 }), 'reach');
    s().commitEdits();
    expect(s().params.stack).toBe(600);
    expect(s().params.reach).toBe(400);

    s().undo();
    expect(s().params.reach).toBe(start.reach);
    expect(s().params.stack).toBe(600);
    s().undo();
    expect(s().params.stack).toBe(start.stack);
    s().redo();
    expect(s().params.stack).toBe(600);

    // Coalescing: a drag emits many edits with one key → one undo step.
    const before = s().params.bbDrop;
    s().setParams((p) => ({ ...p, bbDrop: 70 }), 'bbDrop');
    s().setParams((p) => ({ ...p, bbDrop: 68 }), 'bbDrop');
    s().setParams((p) => ({ ...p, bbDrop: 65 }), 'bbDrop');
    s().commitEdits();
    expect(s().params.bbDrop).toBe(65);
    s().undo();
    expect(s().params.bbDrop).toBe(before);
  });

  it('clears the redo stack on a new edit', () => {
    const s = () => useStore.getState();
    s().setParams((p) => ({ ...p, stack: 555 }), 'stack');
    s().commitEdits();
    s().undo();
    s().setParams((p) => ({ ...p, reach: 390 }), 'reach');
    s().redo(); // nothing to redo
    expect(s().params.reach).toBe(390);
    expect(s().future.length).toBe(0);
  });
});

describe('mergeParams', () => {
  it('fills missing fields from defaults and keeps provided ones', () => {
    const merged = mergeParams({ stack: 611, topTube: { diameter: 31.8 } });
    const d = defaultParams();
    expect(merged.stack).toBe(611);
    expect(merged.topTube.diameter).toBe(31.8);
    expect(merged.topTube.htOffset).toBe(d.topTube.htOffset);
    expect(merged.reach).toBe(d.reach);
    expect(merged.colors).toEqual(d.colors);
  });

  it('survives garbage input', () => {
    expect(mergeParams(null)).toEqual(defaultParams());
    expect(mergeParams('nope')).toEqual(defaultParams());
    expect(mergeParams({ stack: 'tall' })).toMatchObject({ stack: defaultParams().stack });
  });
});
