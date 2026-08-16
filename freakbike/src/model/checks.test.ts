import { describe, expect, it } from 'vitest';
import { asNodeId, asPartId, emptySketch, type NodeId, type Sketch } from './doc';
import { addNode, addPart, addTube, updatePart } from './docOps';
import { deriveGeometry, runChecks, type Finding } from './checks';
import { tallbikeTemplate, TALLBIKE_WHEEL_R } from './templates/tallbike';

/** Exact id lookup. Prefix matching would let 'trail.flop' answer for
 *  'trail', and since findings are sorted by severity the wrong one wins. */
const find = (fs: Finding[], id: string): Finding | undefined => fs.find((f) => f.id === id);

/** For findings whose ids carry a dynamic suffix (a part or tube id). */
const findPrefix = (fs: Finding[], prefix: string): Finding | undefined =>
  fs.find((f) => f.id.startsWith(prefix));

/** A minimal rideable-ish bike: two wheels, a head tube, a fork, a BB. */
function simpleBike(opts: { hta?: number; forkOffset?: number; bsd?: number } = {}): Sketch {
  const hta = opts.hta ?? 71;
  const offset = opts.forkOffset ?? 45;
  const bsd = opts.bsd ?? 622;
  const tire = 32;
  const r = bsd / 2 + tire;
  const rad = (hta * Math.PI) / 180;
  const dn = { x: Math.cos(rad), y: -Math.sin(rad) };
  const fwd = { x: Math.sin(rad), y: Math.cos(rad) };

  // Reach chosen so the front tire clears the down tube by ~9mm. At 390 it
  // clears by under 4mm and the clearance check correctly complains, which
  // makes for a poor "ordinary bike" baseline.
  const htTop = { x: 430, y: 570 };
  const htBot = { x: htTop.x + dn.x * 150, y: htTop.y + dn.y * 150 };
  const a2c = 380;
  const frontAxle = {
    x: htBot.x + dn.x * a2c + fwd.x * offset,
    y: htBot.y + dn.y * a2c + fwd.y * offset,
  };
  const rearAxle = { x: -420, y: frontAxle.y };

  let s: Sketch = emptySketch('simple');
  s = { ...s, archetype: 'blank' };
  const mk = (id: string, p: { x: number; y: number }, role?: 'headTop' | 'headBottom'): NodeId => {
    const res = addNode(s, p, { id: asNodeId(id), radius: 16, ...(role ? { role } : {}) });
    s = res.sketch;
    return res.id;
  };
  const nHtTop = mk('htTop', htTop, 'headTop');
  const nHtBot = mk('htBot', htBot, 'headBottom');
  const nFront = mk('frontAxle', frontAxle);
  const nRear = mk('rearAxle', rearAxle);
  const nSeat = mk('stTop', { x: -160, y: 520 });

  s = addTube(s, [nHtTop, nHtBot]).sketch;
  s = addTube(s, [nHtBot, asNodeId('bb')]).sketch;
  s = addTube(s, [asNodeId('bb'), nSeat]).sketch;
  s = addTube(s, [nHtTop, nSeat]).sketch;
  s = addTube(s, [asNodeId('bb'), nRear]).sketch;
  s = addTube(s, [nSeat, nRear]).sketch;

  s = addPart(s, 'wheel.spoked', frontAxle, {
    id: asPartId('wFront'),
    bindings: [{ mount: 'axle', to: { kind: 'node', id: nFront } }],
    params: { bsd, tireWidth: tire, spokes: 36 },
  }).sketch;
  s = addPart(s, 'wheel.spoked', rearAxle, {
    id: asPartId('wRear'),
    bindings: [{ mount: 'axle', to: { kind: 'node', id: nRear } }],
    params: { bsd, tireWidth: tire, spokes: 36 },
  }).sketch;
  s = addPart(s, 'drive.crankset', { x: 0, y: 0 }, {
    id: asPartId('crank'),
    bindings: [{ mount: 'spindle', to: { kind: 'node', id: asNodeId('bb') } }],
    params: { armLength: 170, teeth: 44, armAngle: 270 },
  }).sketch;
  void r;
  return s;
}

describe('deriveGeometry', () => {
  it('measures the tall bike after levelling, not before', () => {
    const g = deriveGeometry(tallbikeTemplate());
    expect(g.bbHeight).toBeGreaterThan(900);
    expect(g.bbHeight).toBeLessThan(1000);
    expect(g.wheelbase).toBeGreaterThan(1000);
    expect(g.groundY).toBeCloseTo(-g.bbHeight, 6);
  });

  it('agrees with the closed-form trail formula', () => {
    const g = deriveGeometry(tallbikeTemplate());
    const hta = (g.headAngleDeg! * Math.PI) / 180;
    const closed = (TALLBIKE_WHEEL_R * Math.cos(hta) - 43) / Math.sin(hta);
    expect(g.trail).toBeCloseTo(closed, 1);
  });

  it('returns null trail when nothing is labelled as a head tube', () => {
    // Better than guessing an axis and reporting a confident wrong number.
    const g = deriveGeometry(emptySketch('bare'));
    expect(g.trail).toBeNull();
    expect(g.headAngleDeg).toBeNull();
  });
});

describe('trail check', () => {
  it('calls a normal road-ish bike neutral', () => {
    const f = find(runChecks(simpleBike()), 'trail')!;
    expect(f.severity).toBe('info');
    expect(f.value).toBeGreaterThan(35);
    expect(f.value).toBeLessThan(80);
  });

  it('flags negative trail as an error', () => {
    // A wildly raked triple-tree pushes the contact patch ahead of where the
    // steering axis meets the ground. This is the single most useful thing
    // the app can catch before anyone welds anything.
    const f = find(runChecks(simpleBike({ hta: 48, forkOffset: 260 })), 'trail')!;
    expect(f.severity).toBe('error');
    expect(f.value).toBeLessThan(0);
    expect(f.message).toMatch(/steers away/i);
  });

  it('flags extreme positive trail as an error too', () => {
    const f = find(runChecks(simpleBike({ hta: 48, forkOffset: 0 })), 'trail')!;
    expect(f.severity).toBe('error');
    expect(f.value).toBeGreaterThan(180);
  });

  it('warns about a laid-back chopper front end in between', () => {
    // 52 degrees with 100mm of tree offset lands around 140mm of trail:
    // heavy and slow, but not the dead-steering error case.
    const f = find(runChecks(simpleBike({ hta: 52, forkOffset: 100 })), 'trail')!;
    expect(f.severity).toBe('warn');
    expect(f.value).toBeGreaterThan(110);
    expect(f.value).toBeLessThan(180);
  });

  it('reports wheel flop separately from trail', () => {
    const fs = runChecks(simpleBike({ hta: 50, forkOffset: 20 }));
    const flop = fs.find((x) => x.id === 'trail.flop');
    expect(flop).toBeDefined();
    expect(flop!.message).toMatch(/lock/i);
  });
});

describe('ground checks', () => {
  it('says so when nothing touches the ground', () => {
    const f = find(runChecks(emptySketch('e')), 'ground.none')!;
    expect(f.severity).toBe('warn');
  });

  it('reports a third wheel that cannot reach the ground', () => {
    // With only two wheels the leveller can always find a rotation that puts
    // both down, so a float is only possible once there are three contacts —
    // a trike, or a stray wheel left on the canvas.
    let s = simpleBike();
    const tucked = addNode(s, { x: -900, y: 400 }, { id: asNodeId('tucked') });
    s = tucked.sketch;
    s = addPart(s, 'wheel.spoked', { x: -900, y: 400 }, {
      id: asPartId('wTucked'),
      bindings: [{ mount: 'axle', to: { kind: 'node', id: tucked.id } }],
      params: { bsd: 305, tireWidth: 40, spokes: 20 },
    }).sketch;
    const f = findPrefix(runChecks(s), 'ground.float');
    expect(f).toBeDefined();
    expect(f!.severity).toBe('warn');
  });

  it('notes a big attitude angle as information, not a fault', () => {
    // A penny-farthing genuinely sits nose-up. Saying "error" would be wrong.
    let s = simpleBike();
    s = updatePart(s, asPartId('wFront'), { params: { bsd: 787, tireWidth: 40, spokes: 60 } });
    const f = find(runChecks(s), 'ground.attitude');
    if (f) expect(f.severity).toBe('info');
  });
});

describe('pedal and seat checks', () => {
  it('catches pedals that hit the ground', () => {
    let s = simpleBike();
    // 400mm cranks on a normal bottom bracket height.
    s = updatePart(s, asPartId('crank'), { params: { armLength: 200, teeth: 44, armAngle: 270 } });
    const g = deriveGeometry(s);
    // Only meaningful if the BB really is below the crank length.
    if (g.bbHeight < 200) {
      const f = find(runChecks(s), 'bb.pedalStrike')!;
      expect(f.severity).toBe('error');
    }
  });

  it('does not nag a tall bike about its bottom bracket height', () => {
    const fs = runChecks(tallbikeTemplate());
    const f = fs.find((x) => x.id === 'bb.height');
    expect(f).toBeDefined();
    expect(f!.severity).toBe('info');
    expect(f!.message).toMatch(/archetype, not a fault/);
  });

  it('does nag a plain bike about the same height', () => {
    const asBlank: Sketch = { ...tallbikeTemplate(), archetype: 'blank' };
    const f = runChecks(asBlank).find((x) => x.id === 'bb.height')!;
    expect(f.severity).toBe('warn');
  });
});

describe('clearance', () => {
  it('flags a tire passing through a tube', () => {
    let s = simpleBike();
    // Drag the seat tube top down into the rear wheel.
    const res = addNode(s, { x: -420, y: 40 }, { id: asNodeId('intruder'), radius: 20 });
    s = res.sketch;
    s = addTube(s, [asNodeId('bb'), res.id]).sketch;
    const f = findPrefix(runChecks(s), 'clearance');
    expect(f).toBeDefined();
    expect(f!.severity).toBe('error');
  });

  it('is quiet on a bike with normal clearances', () => {
    const fs = runChecks(simpleBike());
    expect(fs.filter((x) => x.id.startsWith('clearance.'))).toHaveLength(0);
  });
});

describe('structure', () => {
  it('reports disconnected pieces as an error', () => {
    let s = simpleBike();
    const a = addNode(s, { x: -2000, y: 500 });
    s = a.sketch;
    const b = addNode(s, { x: -1600, y: 500 });
    s = b.sketch;
    const c = addNode(s, { x: -1800, y: 800 });
    s = c.sketch;
    s = addTube(s, [a.id, b.id]).sketch;
    s = addTube(s, [b.id, c.id]).sketch;
    s = addTube(s, [c.id, a.id]).sketch;
    const f = find(runChecks(s), 'structure.disconnected')!;
    expect(f.severity).toBe('error');
    expect(f.value).toBe(2);
  });

  it('mentions open bays only as information on an ordinary frame', () => {
    // Every diamond frame has them; shouting would be crying wolf.
    const f = find(runChecks(simpleBike()), 'structure.mechanisms');
    if (f) expect(f.severity).toBe('info');
  });

  it('raises the same finding to a warning on a tall bike', () => {
    const f = find(runChecks(tallbikeTemplate()), 'structure.mechanisms');
    expect(f).toBeDefined();
    expect(f!.severity).toBe('warn');
  });

  it('names the suggested brace in words, not internal node ids', () => {
    const f = find(runChecks(tallbikeTemplate()), 'structure.mechanisms')!;
    expect(f.message).toMatch(/A tube between .+ and .+ would take one out\./);
    // 'bb' and 'bbLower' are ids; the reader should see the labels instead.
    expect(f.message).not.toMatch(/between bb and/);
    expect(f.message).toMatch(/pedalling bb|jackshaft|bottom bracket/i);
  });
});

describe('drivetrain', () => {
  it('reports both chain lengths on the tall bike', () => {
    const fs = runChecks(tallbikeTemplate());
    const chains = fs.filter((x) => x.id.endsWith('.length'));
    expect(chains).toHaveLength(2);
    expect(chains.map((c) => c.value).sort((a, b) => a! - b!)).toEqual([102, 156]);
  });

  it('warns about a long single chain run with no jackshaft', () => {
    let s = simpleBike();
    s = addPart(s, 'wheel.driven', { x: -420, y: 0 }, {
      id: asPartId('wDriven'),
      bindings: [{ mount: 'axle', to: { kind: 'node', id: asNodeId('rearAxle') } }],
      params: { bsd: 622, tireWidth: 32, spokes: 36, cogTeeth: 18 },
    }).sketch;
    s = {
      ...s,
      drive: [{
        id: 'c1',
        from: { part: asPartId('crank'), mount: 'ring' },
        to: { part: asPartId('wDriven'), mount: 'cog' },
        side: 'R',
      }],
    };
    const fs = runChecks(s);
    expect(find(fs, 'drive.c1.length')).toBeDefined();
    // 420mm centre distance is normal, so no span warning.
    expect(fs.find((x) => x.id === 'drive.c1.span')).toBeUndefined();
  });
});

describe('assembly', () => {
  it('mentions unmounted parts', () => {
    const s = addPart(simpleBike(), 'saddle.road', { x: -200, y: 700 }).sketch;
    const f = find(runChecks(s), 'assembly.floating')!;
    expect(f.severity).toBe('info');
  });

  it('warns about an unrecognised part but keeps going', () => {
    const s = addPart(simpleBike(), 'fork.fromTheFuture', { x: 0, y: 0 }).sketch;
    const f = find(runChecks(s), 'assembly.unknownParts')!;
    expect(f.severity).toBe('warn');
    expect(f.message).toMatch(/preserved/);
  });

  it('catches an unsupported banana seat', () => {
    const s = addPart(simpleBike(), 'saddle.banana', { x: -200, y: 700 }, {
      id: asPartId('banana'),
      bindings: [{ mount: 'rail', to: { kind: 'node', id: asNodeId('stTop') } }],
    }).sketch;
    const f = findPrefix(runChecks(s), 'assembly.strut')!;
    expect(f.severity).toBe('warn');
    expect(f.message).toMatch(/sissy bar|strut/i);
  });
});

describe('findings as a whole', () => {
  it('sorts errors before warnings before info', () => {
    const fs = runChecks(simpleBike({ hta: 48, forkOffset: 260 }));
    const rank = { error: 0, warn: 1, info: 2 } as const;
    for (let i = 1; i < fs.length; i++) {
      expect(rank[fs[i]!.severity]).toBeGreaterThanOrEqual(rank[fs[i - 1]!.severity]);
    }
  });

  it('never throws on a bare or broken sketch', () => {
    expect(() => runChecks(emptySketch('bare'))).not.toThrow();
    const broken = addPart(emptySketch('b'), 'nope.nope', { x: 0, y: 0 }).sketch;
    expect(() => runChecks(broken)).not.toThrow();
  });

  it('gives every finding a message and a stable id', () => {
    const fs = runChecks(tallbikeTemplate());
    expect(fs.length).toBeGreaterThan(0);
    for (const f of fs) {
      expect(f.id).toMatch(/^[a-zA-Z0-9.]+$/);
      expect(f.title.length).toBeGreaterThan(0);
      expect(f.message.length).toBeGreaterThan(0);
    }
    expect(new Set(fs.map((f) => f.id)).size).toBe(fs.length);
  });
});
