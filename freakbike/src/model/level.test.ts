import { describe, expect, it } from 'vitest';
import { levelContacts, levelPoint, type GroundContact } from './level';

const c = (ref: string, x: number, y: number, r: number): GroundContact => ({
  ref,
  c: { x, y },
  r,
});

describe('levelContacts', () => {
  it('leaves a level, matched pair alone', () => {
    const res = levelContacts([c('rear', -400, 0, 330), c('front', 600, 0, 330)]);
    expect(res.attitudeDeg).toBeCloseTo(0, 9);
    expect(res.groundY).toBeCloseTo(-330);
    expect(res.gaps[0]).toBeCloseTo(0);
    expect(res.gaps[1]).toBeCloseTo(0);
  });

  it('puts both tires on one ground line when the wheels differ', () => {
    // This is the case the parametric app already handled and the reason it
    // was worth copying: alt bikes mismatch wheels as a matter of course.
    const res = levelContacts([c('rear', -400, 0, 200), c('front', 600, 0, 660)]);
    const rear = res.levelled[0]!;
    const front = res.levelled[1]!;
    expect(rear.c.y - rear.r).toBeCloseTo(res.groundY, 9);
    expect(front.c.y - front.r).toBeCloseTo(res.groundY, 9);
    // Big wheel at the front means the frame sits nose-up.
    expect(res.attitudeDeg).toBeGreaterThan(0);
  });

  it('rotates rigidly — distances between contacts are preserved', () => {
    const before = levelContacts([c('a', -400, 0, 200), c('b', 600, 0, 660)]);
    const a = before.levelled[0]!.c;
    const b = before.levelled[1]!.c;
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(1000, 9);
  });

  it('reproduces the drift-trike attitude from the wheel radii alone', () => {
    // 26" front (r 333.5) and PVC-sleeved go-kart rears (r 136.5), 1210mm
    // apart: asin(197/1210) = 9.36deg nose-up.
    const res = levelContacts([c('rear', -605, 0, 136.5), c('front', 605, 0, 333.5)]);
    expect(res.attitudeDeg).toBeCloseTo(9.36, 1);
  });

  it('reports a float rather than lying when a contact cannot reach', () => {
    // Three wheels, the middle one small and tucked up: it must show a gap,
    // not drag the ground line down.
    const res = levelContacts([
      c('rear', -500, 0, 300),
      c('mid', 0, 200, 100),
      c('front', 500, 0, 300),
    ]);
    expect(res.supports.sort()).toEqual(['front', 'rear']);
    expect(res.gaps[1]!).toBeGreaterThan(0);
  });

  it('picks the pair the machine actually rests on, not just any pair', () => {
    // A trike: two ground wheels plus a third contact low at the back.
    const res = levelContacts([
      c('rearL', -600, 0, 200),
      c('front', 600, 0, 200),
      c('tail', -900, 0, 200),
    ]);
    // All three are collinear and equal-radius, so all three touch.
    expect(res.gaps.every((g) => Math.abs(g) < 1e-6)).toBe(true);
    expect(res.attitudeDeg).toBeCloseTo(0, 9);
  });

  it('handles zero and one contact without throwing', () => {
    expect(levelContacts([]).groundY).toBe(0);
    const one = levelContacts([c('only', 10, 40, 300)]);
    expect(one.attitudeDeg).toBe(0);
    expect(one.groundY).toBeCloseTo(-260);
  });

  it('levelPoint applies the same rotation as the contacts got', () => {
    const res = levelContacts([c('rear', -400, 0, 200), c('front', 600, 0, 660)]);
    const moved = levelPoint({ x: -400, y: 0 }, res.theta);
    expect(moved.x).toBeCloseTo(res.levelled[0]!.c.x, 9);
    expect(moved.y).toBeCloseTo(res.levelled[0]!.c.y, 9);
  });

  it('keeps the datum fixed — rotation is about the origin', () => {
    const res = levelContacts([c('rear', -400, 0, 200), c('front', 600, 0, 660)]);
    const origin = levelPoint({ x: 0, y: 0 }, res.theta);
    expect(origin.x).toBeCloseTo(0, 12);
    expect(origin.y).toBeCloseTo(0, 12);
  });
});
