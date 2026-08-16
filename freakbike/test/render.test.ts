import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildScene } from '../src/model/scene';
import { tallbikeTemplate } from '../src/model/templates/tallbike';
import { renderScenePng } from './canvaskit';

const OUT = resolve(import.meta.dirname, 'out');

describe('headless rendering', () => {
  it('rasterises the tall bike through real Skia', async () => {
    const scene = buildScene(tallbikeTemplate());
    const png = await renderScenePng(scene, { width: 900 });
    mkdirSync(OUT, { recursive: true });
    writeFileSync(resolve(OUT, 'tallbike.png'), png);

    // PNG magic number, so we know it is a real image and not an error blob.
    expect(png[0]).toBe(0x89);
    expect(String.fromCharCode(png[1]!, png[2]!, png[3]!)).toBe('PNG');
    expect(png.length).toBeGreaterThan(5000);
  }, 30_000);

  it('parses every path the scene emits', async () => {
    // renderScenePng throws on an unparseable path, so reaching the end is
    // the assertion: it proves taperedPath output is valid Skia path data.
    const scene = buildScene(tallbikeTemplate());
    await expect(renderScenePng(scene, { width: 300 })).resolves.toBeDefined();
  }, 30_000);
});
