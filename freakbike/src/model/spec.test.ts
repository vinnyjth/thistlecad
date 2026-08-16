import { describe, expect, it } from 'vitest';
import { buildSpec, driveRatio } from './spec';
import { emptySketch } from './doc';
import { tallbikeTemplate, TALLBIKE_GEARING } from './templates/tallbike';

const get = (rows: { label: string; value: string }[], label: string): string | undefined =>
  rows.find((r) => r.label === label)?.value;

describe('spec sheet', () => {
  const rows = buildSpec(tallbikeTemplate());

  it('reports the numbers that matter for a tall bike', () => {
    expect(get(rows, 'Wheelbase')).toMatch(/^10\d\d mm$/);
    expect(get(rows, 'BB height')).toMatch(/^9\d\d mm$/);
    expect(get(rows, 'Trail')).toBe('68 mm');
    expect(get(rows, 'Head angle')).toBe('71.0°');
    expect(get(rows, 'Saddle height')).toMatch(/^1[56]\d\d mm$/);
  });

  it('multiplies the two drive stages into one ratio', () => {
    // The jackshaft is what lets a tall bike gear normally: 44:44 then 44:18.
    expect(driveRatio(tallbikeTemplate())).toBeCloseTo(TALLBIKE_GEARING.ratio, 6);
    expect(get(rows, 'Gear ratio')).toBe('2.44');
    expect(Number(get(rows, 'Gear inches'))).toBeGreaterThan(55);
    expect(Number(get(rows, 'Gear inches'))).toBeLessThan(70);
  });

  it('lists the wheel sizes actually used', () => {
    expect(get(rows, 'Wheels')).toBe('559');
  });

  it('omits what the sketch does not determine rather than inventing a zero', () => {
    const bare = buildSpec(emptySketch('bare'));
    expect(get(bare, 'Trail')).toBeUndefined();
    expect(get(bare, 'Wheelbase')).toBeUndefined();
    expect(get(bare, 'Head angle')).toBeUndefined();
    // But the things that are always true still appear.
    expect(get(bare, 'Tubes')).toBe('0');
  });

  it('returns null ratio when there is no drivetrain', () => {
    expect(driveRatio(emptySketch('x'))).toBeNull();
  });

  it('never throws', () => {
    expect(() => buildSpec(emptySketch('x'))).not.toThrow();
  });
});
