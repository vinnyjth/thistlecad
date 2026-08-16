import { describe, expect, it } from 'vitest';
import { emptySketch } from './doc';
import { addPart } from './docOps';
import { deserialize, fileNameFor, migrate, serialize } from './serialize';
import { buildScene } from './scene';
import { tallbikeTemplate } from './templates/tallbike';

/**
 * A loose handle on parsed JSON, purely so these tests can corrupt a save
 * file the way a real one gets corrupted. Typing it properly would mean
 * describing every malformed shape, which is the opposite of the point.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

const parse = (text: string): Json => JSON.parse(text) as Json;

describe('round trip', () => {
  it('preserves the tall bike exactly', () => {
    const doc = tallbikeTemplate();
    const back = deserialize(serialize(doc));
    expect(back).toEqual(doc);
  });

  it('still renders identically after a round trip', () => {
    const doc = tallbikeTemplate();
    const a = buildScene(doc);
    const b = buildScene(deserialize(serialize(doc)));
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it('accepts a bare sketch as well as a wrapped save file', () => {
    const doc = tallbikeTemplate();
    expect(migrate(JSON.parse(JSON.stringify(doc)) as unknown).name).toBe(doc.name);
  });
});

describe('a forgiving loader', () => {
  it('never throws on rubbish', () => {
    for (const bad of ['', 'not json', '{', 'null', '[]', '{"sketch":42}']) {
      expect(() => deserialize(bad)).not.toThrow();
    }
    expect(deserialize('nonsense').nodes).toBeDefined();
  });

  it('keeps an unrecognised part, id and settings intact', () => {
    // The single most important property here. The library will churn; a
    // sketch opened on a build that cannot draw one of its parts must not
    // lose that part when it is saved again.
    const s = addPart(emptySketch('x'), 'fork.fromTheFuture', { x: 10, y: 20 }, {
      params: { rake: 640, vibe: 'menacing' },
    }).sketch;
    const back = deserialize(serialize(s));
    expect(back.parts).toHaveLength(1);
    expect(back.parts[0]!.def).toBe('fork.fromTheFuture');
    expect(back.parts[0]!.params).toEqual({ rake: 640, vibe: 'menacing' });
    // And it still renders, as a placeholder rather than a crash.
    expect(() => buildScene(back)).not.toThrow();
  });

  it('repairs one corrupt node without losing the rest', () => {
    const doc = tallbikeTemplate();
    const raw = parse(serialize(doc));
    raw.sketch.nodes['bb'] = { p: 'broken' };
    const back = migrate(raw);
    expect(Object.keys(back.nodes).length).toBe(Object.keys(doc.nodes).length);
    expect(back.nodes['bb']!.p).toEqual({ x: 0, y: 0 });
    expect(back.tubes.length).toBeGreaterThan(10);
  });

  it('drops a tube whose nodes are gone but keeps every other tube', () => {
    const doc = tallbikeTemplate();
    const raw = parse(serialize(doc));
    raw.sketch.tubes.push({ id: 'ghost', path: ['nope', 'alsoNope'] });
    const back = migrate(raw);
    expect(back.tubes.some((t) => t.id === 'ghost')).toBe(false);
    expect(back.tubes).toHaveLength(doc.tubes.length);
  });

  it('drops a binding to a node that no longer exists', () => {
    const doc = tallbikeTemplate();
    const raw = parse(serialize(doc));
    raw.sketch.parts[0].bindings = [{ mount: 'crown', to: { kind: 'node', id: 'vanished' } }];
    const back = migrate(raw);
    expect(back.parts[0]!.bindings).toHaveLength(0);
  });

  it('drops a chain referring to a missing part', () => {
    const doc = tallbikeTemplate();
    const raw = parse(serialize(doc));
    raw.sketch.drive.push({
      id: 'ghost',
      from: { part: 'nope', mount: 'ring' },
      to: { part: 'alsoNope', mount: 'cog' },
      side: 'R',
    });
    expect(migrate(raw).drive).toHaveLength(2);
  });

  it('falls back to a sane datum when the stored one is missing', () => {
    const doc = tallbikeTemplate();
    const raw = parse(serialize(doc));
    raw.sketch.datum = 'vanished';
    const back = migrate(raw);
    expect(back.nodes[back.datum]).toBeDefined();
  });

  it('replaces an unknown archetype rather than carrying it', () => {
    expect(migrate({ archetype: 'hovercraft' }).archetype).toBe('blank');
  });

  it('gives an empty document its datum back', () => {
    const back = migrate({ nodes: {} });
    expect(Object.keys(back.nodes).length).toBeGreaterThan(0);
    expect(back.nodes[back.datum]).toBeDefined();
  });

  it('clamps a nonsensical scale instead of producing an invisible part', () => {
    const s = addPart(emptySketch('x'), 'wheel.spoked', { x: 0, y: 0 }).sketch;
    const raw = parse(serialize(s));
    raw.sketch.parts[0].scale = 0;
    expect(migrate(raw).parts[0]!.scale).toBe(1);
  });
});

describe('file names', () => {
  it('makes a filesystem-safe name', () => {
    const s = { ...emptySketch('x'), name: 'Tall bike / v2 "final"' };
    expect(fileNameFor(s, 'png')).toBe('Tall_bike_v2_final.png');
  });

  it('falls back when the name is empty or all punctuation', () => {
    expect(fileNameFor({ ...emptySketch('x'), name: '' }, 'json')).toBe('bike.json');
    expect(fileNameFor({ ...emptySketch('x'), name: '///' }, 'json')).toBe('bike.json');
  });
});
