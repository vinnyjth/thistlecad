import { describe, expect, it } from 'vitest';
import { asNodeId, emptySketch, type Sketch } from './doc';
import { addNode, addPart } from './docOps';
import { mountCandidates, mountLabel, snapMount } from './mountSnap';
import { solvePlacements } from './placement';
import { tallbikeTemplate } from './templates/tallbike';

function frame(): Sketch {
  let s = emptySketch('m');
  s = addNode(s, { x: 430, y: 570 }, { id: asNodeId('htTop'), role: 'headTop' }).sketch;
  s = addNode(s, { x: 480, y: 430 }, { id: asNodeId('htBot'), role: 'headBottom' }).sketch;
  s = addNode(s, { x: -420, y: 0 }, { id: asNodeId('rearAxle'), role: 'rearAxle' }).sketch;
  s = addNode(s, { x: -160, y: 520 }, { id: asNodeId('seat'), role: 'seatClamp' }).sketch;
  return s;
}

const cands = (s: Sketch) => mountCandidates(s, solvePlacements(s));

describe('mountCandidates', () => {
  it('derives sockets from a node role', () => {
    const c = cands(frame());
    const htBot = c.find((x) => x.target.kind === 'node' && x.target.id === 'htBot')!;
    expect(htBot.accepts).toContain('headsetLower');
    expect(htBot.accepts).not.toContain('bbShell');
  });

  it('lets an unlabelled joint accept anything', () => {
    // Freeform sketching means a node the user has not named must still be
    // usable, or the library is unreachable until everything is labelled.
    let s = frame();
    s = addNode(s, { x: 100, y: 100 }, { id: asNodeId('loose') }).sketch;
    const loose = cands(s).find((x) => x.target.kind === 'node' && x.target.id === 'loose')!;
    expect(loose.accepts.length).toBeGreaterThan(10);
  });

  it('offers every mount of every placed part', () => {
    const doc = tallbikeTemplate();
    const c = mountCandidates(doc, solvePlacements(doc));
    const forkTip = c.find(
      (x) => x.target.kind === 'part' && x.target.id === 'pFork' && x.target.mount === 'tip',
    );
    expect(forkTip).toBeDefined();
    expect(forkTip!.accepts).toContain('forkTip');
    expect(forkTip!.dir).not.toBeNull();
  });

  it('can skip the part being dragged, so it cannot mount to itself', () => {
    const doc = tallbikeTemplate();
    const c = mountCandidates(doc, solvePlacements(doc), doc.parts[0]!.id);
    expect(c.some((x) => x.target.kind === 'part' && x.target.id === doc.parts[0]!.id)).toBe(false);
  });
});

describe('snapMount', () => {
  const s = frame();
  const c = cands(s);

  it('clicks a fork onto the bottom of the head tube', () => {
    const fit = snapMount('fork.mtb', {}, { x: 470, y: 440 }, c, 60)!;
    expect(fit).not.toBeNull();
    expect(fit.mount.id).toBe('crown');
    expect(fit.candidate.target).toEqual({ kind: 'node', id: 'htBot' });
  });

  it('refuses a fork on the seat clamp', () => {
    // Compatibility filtering is what lets the tolerance be generous.
    const fit = snapMount('fork.mtb', {}, { x: -160, y: 520 }, c, 60);
    expect(fit).toBeNull();
  });

  it('puts a wheel on the rear dropout', () => {
    const fit = snapMount('wheel.spoked', {}, { x: -410, y: 8 }, c, 60)!;
    expect(fit.mount.id).toBe('axle');
    expect(fit.candidate.target).toEqual({ kind: 'node', id: 'rearAxle' });
  });

  it('positions the part so the mount lands exactly on the target', () => {
    const fit = snapMount('wheel.spoked', {}, { x: -410, y: 8 }, c, 60)!;
    // The wheel's axle is at its local origin, so the placement IS the node.
    expect(fit.p.x).toBeCloseTo(-420, 6);
    expect(fit.p.y).toBeCloseTo(0, 6);
  });

  it('returns null when nothing compatible is in range', () => {
    expect(snapMount('wheel.spoked', {}, { x: 9000, y: 9000 }, c, 60)).toBeNull();
  });

  it('prefers the nearest compatible target', () => {
    let s2 = frame();
    s2 = addNode(s2, { x: -300, y: 0 }, { id: asNodeId('other'), role: 'rearAxle' }).sketch;
    const fit = snapMount('wheel.spoked', {}, { x: -310, y: 0 }, cands(s2), 200)!;
    expect(fit.candidate.target).toEqual({ kind: 'node', id: 'other' });
  });

  it('solves the rotation for a rigid mount against an oriented target', () => {
    // A stem must follow the steering axis; a fork on a bare node cannot know
    // the angle, so it keeps whatever the user set.
    const doc = tallbikeTemplate();
    const pls = solvePlacements(doc);
    const c2 = mountCandidates(doc, pls, 'pStem' as never);
    const steererTop = pls['pFork']!.mounts['steererTop']!;
    const fit = snapMount('stem.threadless', {}, steererTop.p, c2, 40, 0)!;
    expect(fit.mount.id).toBe('steerer');
    // Anti-parallel to the target's facing.
    const expected = ((steererTop.dir + 180 + 90) % 360 + 360) % 360;
    expect(fit.rotationDeg).toBeCloseTo(expected, 6);
  });

  it('keeps the user rotation for an adjustable clamp', () => {
    // A saddle stays level on a laid-back seat tube.
    const doc = tallbikeTemplate();
    const pls = solvePlacements(doc);
    const c2 = mountCandidates(doc, pls, 'pSaddle' as never);
    const top = pls['pPost']!.mounts['top']!;
    const fit = snapMount('saddle.road', {}, top.p, c2, 40, 0)!;
    expect(fit.rotationDeg).toBe(0);
  });

  it('rejects a clamp-diameter mismatch', () => {
    // A 31.8 bar does not go into a 25.4 stem.
    const doc = tallbikeTemplate();
    const pls = solvePlacements(doc);
    const c2 = mountCandidates(doc, pls, 'pBar' as never);
    const barClamp = pls['pStem']!.mounts['bar']!;
    // bar.ape declares a 25.4 clamp; the stem in this template is 31.8.
    expect(snapMount('bar.ape', {}, barClamp.p, c2, 40)).toBeNull();
    // The riser bar is 31.8 and fits.
    expect(snapMount('bar.riser', {}, barClamp.p, c2, 40)).not.toBeNull();
  });

  it('returns null for an unknown part rather than throwing', () => {
    expect(snapMount('fork.fromTheFuture', {}, { x: 0, y: 0 }, c, 60)).toBeNull();
  });

  it('describes the attachment for the drag HUD', () => {
    const fit = snapMount('fork.mtb', {}, { x: 470, y: 440 }, c, 60)!;
    expect(mountLabel(fit)).toMatch(/crown →/);
  });
});

describe('placing a part through the document', () => {
  it('a bound part solves to the mount it was snapped to', () => {
    const s = frame();
    const fit = snapMount('wheel.spoked', {}, { x: -410, y: 8 }, cands(s), 60)!;
    const added = addPart(s, 'wheel.spoked', fit.p, {
      rotation: fit.rotationDeg,
      bindings: [{ mount: fit.mount.id, to: fit.candidate.target }],
    });
    const pls = solvePlacements(added.sketch);
    const axle = pls[added.id]!.mounts['axle']!.p;
    expect(axle.x).toBeCloseTo(-420, 6);
    expect(axle.y).toBeCloseTo(0, 6);
  });
});
