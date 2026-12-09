import { describe, expect, it } from 'vitest';
import catalog from '../data/bikecad-dropouts.json';
import { mergeParams } from '../state/store';
import { libraryDropoutParams } from './bikecadDropouts';
import { defaultParams } from './defaults';
import { dropoutShape, plateRegions } from './dropoutShapes';
import { solveFrame } from './solve';
import { evenOddRegions, pathToLoops, pointInPolygon, polygonArea } from './svgPath';
import { dist } from './vec';

describe('svgPath', () => {
  it('flattens lines and cubics into closed loops', () => {
    const [sq] = pathToLoops('M0 0L10 0L10 10L0 10Z');
    expect(sq).toEqual([[0, 0], [10, 0], [10, 10], [0, 10]]);
    // Bezier quarter-circle approximation of r=10 stays on the circle
    const [arc] = pathToLoops('M10 0C10 5.523 5.523 10 0 10L0 0Z', 8);
    for (const [x, y] of arc.slice(1, 8)) expect(Math.hypot(x, y)).toBeCloseTo(10, 1);
  });

  it('handles relative commands', () => {
    const [sq] = pathToLoops('m1 1l10 0v10h-10z');
    expect(sq).toEqual([[1, 1], [11, 1], [11, 11], [1, 11]]);
  });

  it('nests even-odd loops into regions with holes and islands', () => {
    const outer = pathToLoops('M-20 -20L20 -20L20 20L-20 20Z')[0];
    const hole = pathToLoops('M-10 -10L10 -10L10 10L-10 10Z')[0];
    const island = pathToLoops('M-5 -5L5 -5L5 5L-5 5Z')[0];
    const apart = pathToLoops('M30 0L40 0L40 10Z')[0];
    const regions = evenOddRegions([hole, island, outer, apart]);
    expect(regions).toHaveLength(3);
    expect(regions.find((r) => r.outer === outer)?.holes).toEqual([hole]);
    expect(regions.find((r) => r.outer === island)?.holes).toEqual([]);
  });
});

describe('BikeCAD dropout library', () => {
  it('ships all 168 dropouts', () => {
    expect(catalog).toHaveLength(168);
    expect(new Set(catalog.map((e) => e.key)).size).toBe(168);
  });

  it.each(catalog.map((e) => [e.name, e] as const))('%s builds a solid plate around an axle opening', (_, e) => {
    const params = libraryDropoutParams(e, 12);
    for (const side of ['drive', 'nondrive'] as const) {
      const regions = plateRegions(dropoutShape(params, side));
      const solidArea = regions.reduce(
        (a, r) => a + polygonArea(r.outer) - r.holes.reduce((h, l) => h + polygonArea(l), 0),
        0,
      );
      expect(solidArea).toBeGreaterThan(300); // mm², a real plate
      // The axle centre must not be solid metal.
      const solidAtAxle = regions.some(
        (r) => pointInPolygon([0, 0], r.outer) && !r.holes.some((h) => pointInPolygon([0, 0], h)),
      );
      expect(solidAtAxle).toBe(false);
    }
  });
});

describe('library dropouts in the frame', () => {
  const entry = catalog.find((e) => e.key === '126BIKES')!;

  it('rotates stay sockets onto the axle→BB line', () => {
    const p = { ...defaultParams(), dropout: libraryDropoutParams(entry, 12) };
    const s = solveFrame(p);
    const axle = s.points.rearAxle;
    const angle = Math.atan2(-axle.y, -axle.x);
    expect(s.derived.dropoutAngle).toBeCloseTo((angle * 180) / Math.PI, 9);
    // Socket keeps its distance from the axle and sits (nearly) on the CS line
    expect(dist(s.points.csAtDropout, axle)).toBeCloseTo(Math.hypot(...entry.cs!), 9);
    const toBb = Math.atan2(-s.points.csAtDropout.y, -s.points.csAtDropout.x);
    expect(Math.abs(toBb - angle)).toBeLessThan(0.02);
  });

  it('leaves parametric dropouts unrotated', () => {
    expect(solveFrame(defaultParams()).derived.dropoutAngle).toBe(0);
  });

  it('survives a save/load round trip, as does a custom outline', () => {
    const lib = { ...defaultParams(), dropout: libraryDropoutParams(entry, 12) };
    const back = mergeParams(JSON.parse(JSON.stringify(lib)));
    expect(back.dropout).toEqual(lib.dropout);

    const custom = defaultParams();
    custom.dropout = { ...custom.dropout, style: 'custom', customOutline: [[0, 0], [10, 0], [0, 10]] };
    expect(mergeParams(JSON.parse(JSON.stringify(custom))).dropout.customOutline).toEqual([[0, 0], [10, 0], [0, 10]]);
  });

  it('falls back to a default dropout when a library snapshot is missing', () => {
    const broken = { ...defaultParams(), dropout: { style: 'library', axleDiameter: 12 } };
    expect(mergeParams(broken).dropout.style).toBe('flatPlate');
  });
});
