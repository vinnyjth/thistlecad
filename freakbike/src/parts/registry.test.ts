import { describe, expect, it } from 'vitest';
import { allParts, byCategory, getPart, search, suitedTo } from './registry';
import {
  boundsOfShapes,
  defaultParams,
  pitchRadius,
  resolveParams,
  type PartDef,
  type ResolvedParams,
} from './types';
import { chainLinks, chainTangents, wrapAngle } from './drivetrain';
import { WHEEL_SIZES, wheelRadius } from './wheels';

/** Params at the min, default, and max of every numeric spec. */
function corners(def: PartDef): { label: string; params: ResolvedParams }[] {
  const out: { label: string; params: ResolvedParams }[] = [
    { label: 'default', params: defaultParams(def) },
  ];
  for (const spec of def.params) {
    if (spec.kind !== 'number') continue;
    out.push({ label: `${spec.key}=min`, params: { ...defaultParams(def), [spec.key]: spec.min } });
    out.push({ label: `${spec.key}=max`, params: { ...defaultParams(def), [spec.key]: spec.max } });
  }
  for (const spec of def.params) {
    if (spec.kind !== 'choice') continue;
    for (const o of spec.options) {
      out.push({ label: `${spec.key}=${o.value}`, params: { ...defaultParams(def), [spec.key]: o.value } });
    }
  }
  return out;
}

const finite = (n: number): boolean => Number.isFinite(n);

describe.each(allParts().map((d) => [d.id, d] as const))('part %s', (_id, def) => {
  it('has a well-formed spec', () => {
    expect(def.id).toMatch(/^[a-z]+\.[a-zA-Z0-9]+$/);
    expect(def.name.length).toBeGreaterThan(0);
    expect(def.suits.length).toBeGreaterThan(0);
    const keys = def.params.map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const spec of def.params) {
      if (spec.kind === 'number') {
        expect(spec.min).toBeLessThan(spec.max);
        expect(spec.default).toBeGreaterThanOrEqual(spec.min);
        expect(spec.default).toBeLessThanOrEqual(spec.max);
        expect(spec.step).toBeGreaterThan(0);
      }
      if (spec.kind === 'choice') {
        expect(spec.options.some((o) => o.value === spec.default)).toBe(true);
      }
    }
  });

  // This single sweep is what catches "the fork renders as NaN at extreme
  // rake" and every bug like it, across the whole library, on Linux, in ms.
  it.each(corners(def).map((c) => [c.label, c.params] as const))(
    'builds finite geometry at %s',
    (_label, params) => {
      const built = def.build(params);
      expect(built.shapes.length).toBeGreaterThan(0);

      for (const s of built.shapes) {
        switch (s.kind) {
          case 'poly':
            expect(s.pts.length).toBeGreaterThan(1);
            for (const p of s.pts) expect(finite(p.x) && finite(p.y)).toBe(true);
            break;
          case 'taper':
            expect(s.pts.length).toBe(s.radii.length);
            expect(s.pts.length).toBeGreaterThan(1);
            for (const p of s.pts) expect(finite(p.x) && finite(p.y)).toBe(true);
            for (const r of s.radii) {
              expect(finite(r)).toBe(true);
              expect(r).toBeGreaterThan(0);
            }
            break;
          case 'circle':
            expect(finite(s.c.x) && finite(s.c.y) && finite(s.r)).toBe(true);
            expect(s.r).toBeGreaterThan(0);
            break;
          case 'ring':
            expect(finite(s.c.x) && finite(s.c.y) && finite(s.r)).toBe(true);
            expect(s.r).toBeGreaterThan(0);
            expect(s.width).toBeGreaterThan(0);
            break;
          case 'spokes':
            expect(finite(s.c.x) && finite(s.c.y) && finite(s.r)).toBe(true);
            expect(s.count).toBeGreaterThanOrEqual(0);
            break;
          case 'line':
            expect(finite(s.a.x) && finite(s.a.y)).toBe(true);
            expect(finite(s.b.x) && finite(s.b.y)).toBe(true);
            expect(s.width).toBeGreaterThan(0);
            break;
        }
      }
    },
  );

  it.each(corners(def).map((c) => [c.label, c.params] as const))(
    'reports bounds that contain its shapes at %s',
    (_label, params) => {
      const built = def.build(params);
      const actual = boundsOfShapes(built.shapes);
      const EPS = 1e-6;
      expect(built.bounds.minX).toBeLessThanOrEqual(actual.minX + EPS);
      expect(built.bounds.minY).toBeLessThanOrEqual(actual.minY + EPS);
      expect(built.bounds.maxX).toBeGreaterThanOrEqual(actual.maxX - EPS);
      expect(built.bounds.maxY).toBeGreaterThanOrEqual(actual.maxY - EPS);
    },
  );

  it.each(corners(def).map((c) => [c.label, c.params] as const))(
    'places every mount inside its bounds at %s',
    (_label, params) => {
      const built = def.build(params);
      expect(built.mounts.length).toBeGreaterThan(0);
      const ids = built.mounts.map((m) => m.id);
      expect(new Set(ids).size).toBe(ids.length);
      // 1mm of slack: a mount may sit exactly on the silhouette edge.
      const PAD = 1;
      for (const m of built.mounts) {
        expect(finite(m.p.x) && finite(m.p.y)).toBe(true);
        expect(finite(m.dir)).toBe(true);
        expect(m.accepts.length).toBeGreaterThan(0);
        expect(m.p.x).toBeGreaterThanOrEqual(built.bounds.minX - PAD);
        expect(m.p.x).toBeLessThanOrEqual(built.bounds.maxX + PAD);
        expect(m.p.y).toBeGreaterThanOrEqual(built.bounds.minY - PAD);
        expect(m.p.y).toBeLessThanOrEqual(built.bounds.maxY + PAD);
      }
    },
  );

  it('is deterministic', () => {
    const p = defaultParams(def);
    expect(JSON.stringify(def.build(p))).toBe(JSON.stringify(def.build(p)));
  });
});

describe('resolveParams', () => {
  const def = getPart('wheel.spoked')!;

  it('fills in missing keys from the defaults', () => {
    expect(resolveParams(def, {})).toEqual(defaultParams(def));
  });

  it('clamps a number outside the spec range', () => {
    expect(resolveParams(def, { tireWidth: 9999 })['tireWidth']).toBe(130);
    expect(resolveParams(def, { tireWidth: -5 })['tireWidth']).toBe(18);
  });

  it('repairs a value of the wrong type rather than trusting it', () => {
    // A save file from an older library version is not to be trusted.
    expect(resolveParams(def, { tireWidth: 'wide' as unknown as number })['tireWidth']).toBe(50);
  });

  it('coerces a numeric string, which is what JSON round-trips can produce', () => {
    expect(resolveParams(def, { tireWidth: '42' as unknown as number })['tireWidth']).toBe(42);
  });

  it('falls back to the default for an unknown choice', () => {
    const stem = getPart('stem.threadless')!;
    expect(resolveParams(stem, { clampDia: 'banana' })['clampDia']).toBe('31.8');
  });

  it('drops keys the def does not declare', () => {
    expect(resolveParams(def, { legacyKey: 7 })).not.toHaveProperty('legacyKey');
  });
});

describe('registry lookups', () => {
  it('returns undefined for an unknown id rather than throwing', () => {
    // A sketch saved against a future library must still open.
    expect(getPart('fork.doesNotExist')).toBeUndefined();
    expect(() => getPart('')).not.toThrow();
  });

  it('has unique ids', () => {
    const ids = allParts().map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('sorts archetype-suited parts first without losing any', () => {
    const all = byCategory('fork');
    const sorted = suitedTo('chopper', 'fork');
    expect(sorted).toHaveLength(all.length);
    const firstUnsuited = sorted.findIndex((d) => !d.suits.includes('chopper'));
    const lastSuited = sorted.map((d) => d.suits.includes('chopper')).lastIndexOf(true);
    expect(firstUnsuited === -1 || firstUnsuited > lastSuited).toBe(true);
  });

  it('searches name, id and tags', () => {
    expect(search('ape').map((d) => d.id)).toContain('bar.ape');
    expect(search('chopper').length).toBeGreaterThan(1);
    expect(search('').length).toBe(allParts().length);
    expect(search('zzzz')).toHaveLength(0);
  });

  it('covers every category the picker offers', () => {
    for (const c of ['wheel', 'fork', 'saddle', 'bar', 'crank'] as const) {
      expect(byCategory(c).length).toBeGreaterThan(0);
    }
  });
});

describe('wheel sizing', () => {
  it('matches the sibling app: radius = bsd/2 + tireWidth', () => {
    // ThistleCAD solve.ts:12. Keeping these equal means a 700x30 is the same
    // size in both apps.
    expect(wheelRadius(622, 30, 1)).toBe(341);
  });

  it('shrinks a fat tire rather than overstating it', () => {
    // bsd/2 + width would give 379.5 for a 26x4.0; real is around 370.
    const fat = WHEEL_SIZES.find((w) => w.label === '26" fat')!;
    expect(wheelRadius(559, 100, fat.heightRatio)).toBeCloseTo(364.5);
    expect(wheelRadius(559, 100, fat.heightRatio)).toBeLessThan(559 / 2 + 100);
  });

  it('has coherent tire ranges', () => {
    for (const w of WHEEL_SIZES) {
      expect(w.minTire).toBeLessThanOrEqual(w.tire);
      expect(w.tire).toBeLessThanOrEqual(w.maxTire);
      expect(w.bsd).toBeGreaterThan(100);
    }
  });

  it('reports a ground radius for every wheel part', () => {
    for (const def of byCategory('wheel')) {
      const built = def.build(defaultParams(def));
      expect(built.groundRadius).toBeGreaterThan(0);
      // The ground mount sits exactly one radius below the hub.
      const ground = built.mounts.find((m) => m.id === 'ground')!;
      expect(ground.p.y).toBeCloseTo(-built.groundRadius!);
    }
  });
});

describe('chain maths', () => {
  it('matches the standard workshop answer', () => {
    // 44T/18T at 415mm centres is a textbook single-speed case: 98 links.
    expect(chainLinks(44, 18, 415)).toBe(98);
  });

  it('always returns an even number of links', () => {
    for (const d of [200, 415, 660, 707, 900]) {
      expect(chainLinks(44, 18, d) % 2).toBe(0);
    }
  });

  it('gives full wrap for equal sprockets', () => {
    expect(wrapAngle(50, 50, 400)).toBeCloseTo(Math.PI);
  });

  it('loses wrap as the ratio grows', () => {
    const even = wrapAngle(50, 50, 300);
    const lop = wrapAngle(90, 20, 300);
    expect(lop).toBeLessThan(even);
  });

  it('computes tangents that touch both pitch circles', () => {
    const c1 = { x: 0, y: 0 };
    const c2 = { x: 400, y: 0 };
    const r1 = pitchRadius(44);
    const r2 = pitchRadius(18);
    const t = chainTangents(c1, r1, c2, r2)!;
    expect(t).not.toBeNull();
    for (const [a, b] of [t.a, t.b]) {
      expect(Math.hypot(a.x - c1.x, a.y - c1.y)).toBeCloseTo(r1, 6);
      expect(Math.hypot(b.x - c2.x, b.y - c2.y)).toBeCloseTo(r2, 6);
    }
  });

  it('returns null when one sprocket swallows the other', () => {
    expect(chainTangents({ x: 0, y: 0 }, 200, { x: 10, y: 0 }, 20)).toBeNull();
  });
});
