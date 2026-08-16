import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildScene, groundContacts } from './scene';
import { sceneToSvg } from './sceneToSvg';
import { solvePlacements } from './placement';
import { levelContacts } from './level';
import { tallbikeTemplate, TALLBIKE_GEARING, TALLBIKE_WHEEL_R } from './templates/tallbike';
import { emptySketch } from './doc';
import { addNode, addPart, addTube } from './docOps';
import { chainLinks } from '../parts/drivetrain';

const OUT = resolve(import.meta.dirname, '../../test/out');

function writeOut(name: string, svg: string): void {
  mkdirSync(dirname(resolve(OUT, name)), { recursive: true });
  writeFileSync(resolve(OUT, name), svg, 'utf8');
}

describe('the tall bike renders', () => {
  const doc = tallbikeTemplate();

  it('produces a scene with body and silhouette layers', () => {
    const scene = buildScene(doc);
    expect(scene.body.length).toBeGreaterThan(20);
    // The outline pass emits an extra stroke alongside each filled polygon,
    // so it is never shorter than the body pass but may be longer.
    expect(scene.silhouette.length).toBeGreaterThanOrEqual(scene.body.length);
    expect(scene.bounds.maxX).toBeGreaterThan(scene.bounds.minX);
  });

  it('writes an SVG you can actually open', () => {
    const scene = buildScene(doc);
    const svg = sceneToSvg(scene, { background: doc.canvas.background, width: 900 });
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('</svg>');
    writeOut('tallbike.svg', svg);
  });

  it('emits only finite coordinates', () => {
    const svg = sceneToSvg(buildScene(doc));
    expect(svg).not.toMatch(/NaN|Infinity|undefined|null/);
  });
});

describe('tall bike geometry', () => {
  const doc = tallbikeTemplate();
  const pls = solvePlacements(doc);
  const contacts = groundContacts(doc, pls);
  const level = levelContacts(contacts);

  const front = pls['pFrontWheel']!.mounts['axle']!.p;
  const rear = pls['pRearWheel']!.mounts['axle']!.p;

  it('finds exactly two ground contacts, both at the wheel radius', () => {
    expect(contacts).toHaveLength(2);
    for (const c of contacts) expect(c.r).toBeCloseTo(TALLBIKE_WHEEL_R, 6);
  });

  it('sits level, because both wheels are the same size', () => {
    expect(level.attitudeDeg).toBeCloseTo(0, 6);
    expect(level.gaps.every((g) => Math.abs(g) < 1e-6)).toBe(true);
  });

  it('puts the fork tip exactly on the front axle node', () => {
    // The fork is bound by its crown and rotated to the head angle; the tip
    // landing on the axle node is what proves the rotation is right.
    // Node coordinates are stored rounded to 0.01mm, so agreement to 0.1mm
    // is exact agreement as far as the document is concerned.
    const tip = pls['pFork']!.mounts['tip']!.p;
    expect(tip.x).toBeCloseTo(front.x, 1);
    expect(tip.y).toBeCloseTo(front.y, 1);
  });

  it('has a plausible wheelbase for a 26" donor frame', () => {
    const wheelbase = front.x - rear.x;
    expect(wheelbase).toBeGreaterThan(1000);
    expect(wheelbase).toBeLessThan(1120);
  });

  it('puts the bottom bracket about 950mm up — the whole point of the thing', () => {
    const bbHeight = -level.groundY; // BB is the datum at y=0
    expect(bbHeight).toBeGreaterThan(900);
    expect(bbHeight).toBeLessThan(1000);
  });

  it('keeps both head tubes on one steering axis', () => {
    // A single steerer has to pass through both, so this is a hard build
    // requirement, not a nicety.
    const a = doc.nodes['htTopU']!.p;
    const b = doc.nodes['htBotU']!.p;
    const c = doc.nodes['htTopL']!.p;
    const d = doc.nodes['mastBot']!.p;
    const ux = b.x - a.x;
    const uy = b.y - a.y;
    const len = Math.hypot(ux, uy);
    for (const p of [c, d]) {
      const cross = Math.abs((p.x - a.x) * uy - (p.y - a.y) * ux) / len;
      expect(cross).toBeLessThan(0.05);
    }
  });

  it('has positive, stable trail', () => {
    const a = doc.nodes['htTopU']!.p;
    const b = doc.nodes['htBotU']!.p;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const g = level.groundY;
    const xs = a.x + (a.y - g) * (dx / -dy);
    const trail = xs - front.x;
    // Closed form cross-check: (r*cos(hta) - offset) / sin(hta).
    const hta = Math.atan2(-dy, dx);
    const closed = (TALLBIKE_WHEEL_R * Math.cos(hta) - 43) / Math.sin(hta);
    expect(trail).toBeCloseTo(closed, 1);
    expect(trail).toBeGreaterThan(50);
    expect(trail).toBeLessThan(90);
  });

  it('gears low, as a bike you cannot stand up on must', () => {
    expect(TALLBIKE_GEARING.ratio).toBeCloseTo(44 / 18, 6);
    expect(TALLBIKE_GEARING.gearInches).toBeGreaterThan(55);
    expect(TALLBIKE_GEARING.gearInches).toBeLessThan(70);
  });

  it('needs two chains of sane length', () => {
    const crank = pls['pCrank']!.mounts['ring']!.p;
    const jack = pls['pJack']!.mounts['cog']!.p;
    const d1 = Math.hypot(jack.x - crank.x, jack.y - crank.y);
    const d2 = Math.hypot(rear.x - jack.x, rear.y - jack.y);
    expect(chainLinks(44, 44, d1)).toBe(156);
    expect(chainLinks(44, 18, d2)).toBe(102);
  });

  it('resolves every part, including the ones bound to other parts', () => {
    for (const p of doc.parts) {
      expect(pls[p.id]).toBeDefined();
      expect(pls[p.id]!.build).toBeDefined();
    }
    // The saddle hangs off the post, which hangs off the seat clamp node.
    const saddle = pls['pSaddle']!.mounts['sit']!.p;
    const post = pls['pPost']!.mounts['top']!.p;
    expect(saddle.y).toBeGreaterThan(post.y - 60);
  });

  it('puts the grips within reach of the saddle, not a metre above it', () => {
    // One steerer runs the full height of the machine, so its length falls
    // out of the stack. Guessing it instead put the bars 600mm over the
    // saddle, which looks fine in isolation and is unrideable.
    const sit = pls['pSaddle']!.mounts['sit']!.p;
    const grip = pls['pBar']!.mounts['grip']!.p;
    const drop = sit.y - grip.y;
    expect(Math.abs(drop)).toBeLessThan(220);
    // And the bars are ahead of the saddle, as on any upright bike.
    expect(grip.x).toBeGreaterThan(sit.x);
  });

  it('puts the saddle way up in the air', () => {
    const sit = pls['pSaddle']!.mounts['sit']!.p;
    const above = sit.y - level.groundY;
    expect(above).toBeGreaterThan(1500);
    expect(above).toBeLessThan(1800);
  });
});

describe('scene robustness', () => {
  it('handles an empty sketch without throwing', () => {
    const scene = buildScene(emptySketch('e'));
    expect(scene.body).toHaveLength(0);
    expect(Number.isFinite(scene.bounds.minX)).toBe(true);
  });

  it('draws a placeholder for an unknown part def instead of failing', () => {
    // A sketch saved against a newer library must still open and render.
    const base = emptySketch('u');
    const withPart = addPart(base, 'fork.fromTheFuture', { x: 100, y: 100 }, {
      params: { mystery: 42 },
    });
    const scene = buildScene(withPart.sketch);
    expect(scene.overlay.some((c) => c.t === 'ring')).toBe(true);
    // And the params survive untouched, so re-saving loses nothing.
    expect(withPart.sketch.parts[0]!.params['mystery']).toBe(42);
  });

  it('renders a bare two-node tube', () => {
    let s = emptySketch('t');
    const n = addNode(s, { x: 300, y: 200 });
    s = n.sketch;
    s = addTube(s, [s.datum, n.id]).sketch;
    const scene = buildScene(s);
    expect(scene.body).toHaveLength(1);
    expect(scene.body[0]!.t).toBe('path');
  });

  it('flips world Y into drawing Y exactly once', () => {
    let s = emptySketch('f');
    const n = addNode(s, { x: 0, y: 500 }, { radius: 10 });
    s = n.sketch;
    s = addTube(s, [s.datum, n.id]).sketch;
    const scene = buildScene(s);
    const d = (scene.body[0] as { d: string }).d;
    // The node is 500mm UP in world space, so it must be at NEGATIVE y in
    // drawing space. Getting this wrong renders every bike upside-down.
    expect(d).toContain('-500');
  });
});
