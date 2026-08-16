import { describe, expect, it } from 'vitest';
import { fitTo, screenToWorld, tolFor, worldToScreen, zoomAbout, MAX_ZOOM, MIN_ZOOM } from './camera';

const cam = { tx: 100, ty: 50, k: 0.5 };

describe('camera', () => {
  it('round-trips world and screen', () => {
    const p = { x: 321.5, y: -87.25 };
    const back = screenToWorld(cam, worldToScreen(cam, p));
    expect(back.x).toBeCloseTo(p.x, 9);
    expect(back.y).toBeCloseTo(p.y, 9);
  });

  it('keeps the pinch centre fixed while zooming', () => {
    // The property that makes pinch feel right: whatever is under your
    // fingers stays under your fingers.
    const focus = { x: 200, y: 300 };
    const before = screenToWorld(cam, focus);
    const zoomed = zoomAbout(cam, focus, 2.4);
    const after = screenToWorld(zoomed, focus);
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
  });

  it('clamps zoom at both ends', () => {
    expect(zoomAbout(cam, { x: 0, y: 0 }, 1e6).k).toBe(MAX_ZOOM);
    expect(zoomAbout(cam, { x: 0, y: 0 }, 1e-6).k).toBe(MIN_ZOOM);
  });

  it('keeps the focus fixed even when the zoom clamps', () => {
    const focus = { x: 150, y: 220 };
    const before = screenToWorld(cam, focus);
    const after = screenToWorld(zoomAbout(cam, focus, 1e6), focus);
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
  });

  it('fits bounds centred in the viewport', () => {
    const b = { minX: -500, minY: -1000, maxX: 700, maxY: 200 };
    const c = fitTo(b, 390, 844, 40);
    const tl = worldToScreen(c, { x: b.minX, y: b.minY });
    const br = worldToScreen(c, { x: b.maxX, y: b.maxY });
    // Inside the viewport, with the padding respected on the tight axis.
    expect(tl.x).toBeGreaterThanOrEqual(39);
    expect(br.x).toBeLessThanOrEqual(351);
    // Centred.
    expect((tl.x + br.x) / 2).toBeCloseTo(195, 6);
    expect((tl.y + br.y) / 2).toBeCloseTo(422, 6);
  });

  it('frames a bike-sized area for an empty sketch, not a point', () => {
    // Fitting a zero-size bounds pins the zoom to MAX_ZOOM, where a
    // fingertip covers about 5mm and the first tube you draw is a few
    // centimetres long. A blank canvas is the commonest starting point, so
    // this is the difference between the tool feeling usable and not.
    const c = fitTo({ minX: 0, minY: 0, maxX: 0, maxY: 0 }, 390, 844);
    expect(Number.isFinite(c.k)).toBe(true);
    expect(Number.isFinite(c.tx)).toBe(true);
    expect(c.k).toBeLessThan(1);
    // Roughly a metre and a half of bike across the screen.
    expect(390 / c.k).toBeGreaterThan(1200);
    expect(390 / c.k).toBeLessThan(2600);
  });

  it('centres the empty frame on the origin', () => {
    const c = fitTo({ minX: 0, minY: 0, maxX: 0, maxY: 0 }, 390, 844);
    const origin = worldToScreen(c, { x: 0, y: 0 });
    expect(origin.x).toBeCloseTo(195, 6);
    expect(origin.y).toBeCloseTo(422, 6);
  });

  it('still fits real bounds normally', () => {
    const c = fitTo({ minX: -800, minY: -900, maxX: 900, maxY: 800 }, 390, 844);
    expect(c.k).toBeLessThanOrEqual(MAX_ZOOM);
    expect(c.k).toBeCloseTo((390 - 96) / 1700, 6);
  });

  it('scales snap tolerance with zoom and clamps it', () => {
    expect(tolFor({ tx: 0, ty: 0, k: 1 })).toBeCloseTo(22);
    expect(tolFor({ tx: 0, ty: 0, k: 0.01 })).toBe(60);
    expect(tolFor({ tx: 0, ty: 0, k: 100 })).toBe(2);
  });
});
