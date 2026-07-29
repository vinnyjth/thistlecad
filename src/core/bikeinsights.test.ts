import { describe, expect, it } from 'vitest';
import { parseBikeInsights } from './bikeinsights';
import { defaultParams } from './defaults';

describe('parseBikeInsights', () => {
  const base = defaultParams();

  it('parses a copied BikeInsights-style geometry table', () => {
    const text = `Surly Midnight Special 54cm
Stack	575 mm
Reach	383 mm
Head Tube Angle	71.8°
Seat Tube Angle	73°
Head Tube Length	155 mm
Seat Tube Length	540 mm
Chainstay Length	430 mm
Bottom Bracket Drop	73 mm
Fork Offset	50 mm
Fork Length	395 mm
Wheelbase	1032 mm
Top Tube Effective	560 mm
Standover	780 mm
Wheel Size	650b`;
    const r = parseBikeInsights(text, base);
    expect(r.params.name).toBe('Surly Midnight Special 54cm');
    expect(r.params.stack).toBe(575);
    expect(r.params.reach).toBe(383);
    expect(r.params.headTubeAngle).toBe(71.8);
    expect(r.params.seatTubeAngle).toBe(73);
    expect(r.params.headTubeLength).toBe(155);
    expect(r.params.seatTubeLength).toBe(540);
    expect(r.params.chainstayLength).toBe(430);
    expect(r.params.bbDrop).toBe(73);
    expect(r.params.forkOffset).toBe(50);
    expect(r.params.forkAxleToCrown).toBe(395);
    expect(r.params.frontWheel.bsd).toBe(584);
    expect(r.params.rearWheel.bsd).toBe(584);
    // Derived values recognized but not imported:
    expect(r.noted).toContain('Wheelbase');
    expect(r.noted).toContain('Top Tube Effective');
    expect(r.noted).toContain('Standover');
  });

  it('handles space-separated labels and cm units', () => {
    const text = `stack 57.5 cm
reach 38.3 cm
head tube angle 72 deg`;
    const r = parseBikeInsights(text, base);
    expect(r.params.stack).toBe(575);
    expect(r.params.reach).toBe(383);
    expect(r.params.headTubeAngle).toBe(72);
  });

  it('takes the first column from a comparison grid', () => {
    const text = `Reach	371	383	395
Stack	544	575	600`;
    const r = parseBikeInsights(text, base);
    expect(r.params.reach).toBe(371);
    expect(r.params.stack).toBe(544);
  });

  it('accepts raw JSON', () => {
    const r = parseBikeInsights(
      JSON.stringify({ geometry: { stack: 601, reach: 389, headTubeAngle: 70.5 } }),
      base,
    );
    expect(r.params.stack).toBe(601);
    expect(r.params.reach).toBe(389);
    expect(r.params.headTubeAngle).toBe(70.5);
  });

  it('rejects implausible values and reports unmatched lines', () => {
    const text = `Stack	9999 mm
Mystery Spec	42`;
    const r = parseBikeInsights(text, base);
    expect(r.params.stack).toBe(base.stack);
    expect(r.unmatched.length).toBeGreaterThan(0);
  });

  it('distinguishes head tube length from head tube angle', () => {
    const text = `Head Tube	155\nHead Angle	71`;
    const r = parseBikeInsights(text, base);
    expect(r.params.headTubeLength).toBe(155);
    expect(r.params.headTubeAngle).toBe(71);
  });
});
