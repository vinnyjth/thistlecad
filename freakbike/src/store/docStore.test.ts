import { beforeEach, describe, expect, it } from 'vitest';
import { useDocStore } from './docStore';
import { emptySketch, type NodeId } from '../model/doc';
import { addNode, addWeld, moveNode, rename } from '../model/docOps';
import { tallbikeTemplate } from '../model/templates/tallbike';

const reset = (): void => {
  useDocStore.setState({
    doc: emptySketch('t'),
    past: [],
    future: [],
    lastEditKey: null,
    dirty: false,
  });
};

describe('docStore history', () => {
  beforeEach(reset);

  it('records an undo step per edit', () => {
    const s = useDocStore.getState();
    s.apply((d) => rename(d, 'One'));
    s.apply((d) => rename(d, 'Two'));
    expect(useDocStore.getState().doc.name).toBe('Two');
    useDocStore.getState().undo();
    expect(useDocStore.getState().doc.name).toBe('One');
    useDocStore.getState().undo();
    expect(useDocStore.getState().doc.name).toBe('Untitled bike');
  });

  it('coalesces a whole drag into one undo step', () => {
    const s = useDocStore.getState();
    const added = addNode(s.doc, { x: 0, y: 0 });
    s.replace(added.sketch);
    const id = added.id;

    useDocStore.getState().beginEdit(`drag:node:${id}`);
    for (let i = 1; i <= 30; i++) {
      useDocStore.getState().apply((d) => moveNode(d, id, { x: i, y: i }), `drag:node:${id}`);
    }
    useDocStore.getState().endEdit();

    expect(useDocStore.getState().doc.nodes[id]!.p).toEqual({ x: 30, y: 30 });
    // Thirty frames of dragging, one undo.
    useDocStore.getState().undo();
    expect(useDocStore.getState().doc.nodes[id]!.p).toEqual({ x: 0, y: 0 });
  });

  it('starts a new step once the gesture ends', () => {
    const s = useDocStore.getState();
    const added = addNode(s.doc, { x: 0, y: 0 });
    s.replace(added.sketch);
    const id = added.id;

    useDocStore.getState().apply((d) => moveNode(d, id, { x: 10, y: 0 }), 'drag');
    useDocStore.getState().endEdit();
    useDocStore.getState().apply((d) => moveNode(d, id, { x: 20, y: 0 }), 'drag');

    useDocStore.getState().undo();
    expect(useDocStore.getState().doc.nodes[id]!.p.x).toBe(10);
  });

  it('redo replays, and a new edit clears the redo stack', () => {
    const s = useDocStore.getState();
    s.apply((d) => rename(d, 'One'));
    useDocStore.getState().undo();
    expect(useDocStore.getState().canRedo()).toBe(true);
    useDocStore.getState().redo();
    expect(useDocStore.getState().doc.name).toBe('One');

    useDocStore.getState().undo();
    useDocStore.getState().apply((d) => rename(d, 'Other'));
    expect(useDocStore.getState().canRedo()).toBe(false);
  });

  it('ignores an edit that changes nothing', () => {
    const s = useDocStore.getState();
    s.apply((d) => rename(d, 'Same'));
    const before = useDocStore.getState().past.length;
    useDocStore.getState().apply((d) => rename(d, 'Same'));
    expect(useDocStore.getState().past.length).toBe(before);
  });

  it('undo and redo are safe at the ends of history', () => {
    expect(() => {
      useDocStore.getState().undo();
      useDocStore.getState().redo();
    }).not.toThrow();
  });

  it('caps history rather than growing without bound', () => {
    const s = useDocStore.getState();
    for (let i = 0; i < 200; i++) s.apply((d) => rename(d, `n${i}`));
    expect(useDocStore.getState().past.length).toBeLessThanOrEqual(120);
  });

  it('keeps welded joints together through an edit', () => {
    const base = emptySketch('w');
    const a = addNode(base, { x: 100, y: 100 });
    const b = addNode(a.sketch, { x: 100, y: 100 });
    useDocStore.getState().replace(addWeld(b.sketch, a.id, b.id));

    useDocStore.getState().apply((d) => moveNode(d, a.id, { x: 400, y: -50 }));
    const doc = useDocStore.getState().doc;
    // The joint moved as one; it did not come apart.
    expect(doc.nodes[b.id]!.p).toEqual({ x: 400, y: -50 });
  });

  it('shares structure across an undo snapshot', () => {
    // The reason 120 snapshots is affordable at all.
    useDocStore.getState().replace(tallbikeTemplate());
    const before = useDocStore.getState().doc;
    const nodeId = Object.keys(before.nodes)[0]! as NodeId;
    useDocStore.getState().apply((d) => moveNode(d, nodeId, { x: 1, y: 2 }));
    const after = useDocStore.getState().doc;
    expect(after.tubes).toBe(before.tubes);
    expect(after.parts).toBe(before.parts);
  });
});
