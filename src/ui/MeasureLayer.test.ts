import { describe, expect, it } from 'vitest';
import { angleDeg, formatLength } from './MeasureLayer';

describe('angleDeg', () => {
  it('measures a right angle', () => {
    expect(angleDeg({ x: 10, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 10 })).toBeCloseTo(90);
  });

  it('measures the head-tube-style angle against the ground', () => {
    // Arm along the ground, vertex at origin, arm up-back at 72.5° from horizontal.
    const hta = 72.5;
    const arm = {
      x: -Math.cos((hta * Math.PI) / 180) * 100,
      y: -Math.sin((hta * Math.PI) / 180) * 100, // screen-down y
    };
    expect(angleDeg({ x: -100, y: 0 }, { x: 0, y: 0 }, arm)).toBeCloseTo(hta, 5);
  });

  it('is symmetric and clamps degenerate input', () => {
    expect(angleDeg({ x: 5, y: 5 }, { x: 0, y: 0 }, { x: 5, y: 5 })).toBeCloseTo(0);
    expect(angleDeg({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBe(0);
    expect(angleDeg({ x: -3, y: 0 }, { x: 0, y: 0 }, { x: 3, y: 0 })).toBeCloseTo(180);
  });
});

describe('formatLength', () => {
  it('formats mm and inches', () => {
    expect(formatLength(415, 'mm')).toBe('415.0 mm');
    expect(formatLength(25.4, 'in')).toBe('1.00″');
  });
});
