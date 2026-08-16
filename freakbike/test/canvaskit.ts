/**
 * Headless rasteriser for a Scene, via canvaskit-wasm in plain Node.
 *
 * This is the same Skia that @shopify/react-native-skia wraps, so a Scene that
 * rasterises correctly here is very likely to draw correctly on device. It
 * does NOT exercise the React Native bindings — that still needs a phone — but
 * it does verify the path maths, the draw order, and the silhouette
 * compositing, all on Linux with no simulator.
 *
 * canvaskit-wasm arrives as a hard dependency of @shopify/react-native-skia,
 * so there is nothing extra to install.
 */

import { createRequire } from 'node:module';
import type { DrawCmd, Scene } from '../src/model/scene';

const require_ = createRequire(import.meta.url);

// canvaskit-wasm ships loose CommonJS types; the surface we use is small and
// pinned here rather than pulling in the whole ambient declaration.
interface CK {
  MakeSurface: (w: number, h: number) => CKSurface | null;
  Path: { MakeFromSVGString: (d: string) => CKPath | null };
  Paint: new () => CKPaint;
  parseColorString: (s: string) => Float32Array;
  PaintStyle: { Fill: unknown; Stroke: unknown };
  StrokeCap: { Round: unknown; Butt: unknown };
  StrokeJoin: { Round: unknown };
  ImageFormat: { PNG: unknown };
}
interface CKSurface {
  getCanvas: () => CKCanvas;
  makeImageSnapshot: () => { encodeToBytes: () => Uint8Array | null };
  delete: () => void;
}
interface CKCanvas {
  clear: (c: Float32Array) => void;
  save: () => number;
  saveLayer: (paint?: CKPaint) => number;
  restore: () => void;
  translate: (x: number, y: number) => void;
  scale: (x: number, y: number) => void;
  drawPath: (p: CKPath, paint: CKPaint) => void;
  drawCircle: (x: number, y: number, r: number, paint: CKPaint) => void;
  drawLine: (x1: number, y1: number, x2: number, y2: number, paint: CKPaint) => void;
}
interface CKPaint {
  setColor: (c: Float32Array) => void;
  setAlphaf: (a: number) => void;
  setStyle: (s: unknown) => void;
  setStrokeWidth: (w: number) => void;
  setStrokeCap: (c: unknown) => void;
  setStrokeJoin: (j: unknown) => void;
  setAntiAlias: (b: boolean) => void;
  delete: () => void;
}
interface CKPath {
  delete: () => void;
}

let cached: CK | null = null;

export async function loadCanvasKit(): Promise<CK> {
  if (cached) return cached;
  const init = require_('canvaskit-wasm') as (o?: object) => Promise<CK>;
  cached = await init({
    locateFile: (f: string) => require_.resolve(`canvaskit-wasm/bin/${f}`),
  });
  return cached;
}

export interface RenderOpts {
  width?: number;
  background?: string;
  pad?: number;
  silhouetteOpacity?: number;
}

/** Render a Scene to PNG bytes. */
export async function renderScenePng(scene: Scene, opts: RenderOpts = {}): Promise<Uint8Array> {
  const ck = await loadCanvasKit();
  const pad = opts.pad ?? 60;
  const b = scene.bounds;
  const wMm = Math.max(1, b.maxX - b.minX + pad * 2);
  const hMm = Math.max(1, b.maxY - b.minY + pad * 2);
  const width = opts.width ?? 900;
  const height = Math.max(1, Math.round((width * hMm) / wMm));
  const k = width / wMm;

  const surface = ck.MakeSurface(width, height);
  if (!surface) throw new Error('canvaskit: could not create a raster surface');
  const canvas = surface.getCanvas();
  canvas.clear(ck.parseColorString(opts.background ?? '#12161c'));

  canvas.save();
  canvas.scale(k, k);
  canvas.translate(-(b.minX - pad), -(b.minY - pad));

  const paint = new ck.Paint();
  paint.setAntiAlias(true);

  const draw = (cmds: DrawCmd[]): void => {
    for (const c of cmds) {
      switch (c.t) {
        case 'path': {
          const p = ck.Path.MakeFromSVGString(c.d);
          if (!p) throw new Error(`canvaskit could not parse a path: ${c.d.slice(0, 80)}`);
          paint.setStyle(ck.PaintStyle.Fill);
          paint.setColor(ck.parseColorString(c.fill));
          paint.setAlphaf(c.opacity ?? 1);
          canvas.drawPath(p, paint);
          p.delete();
          break;
        }
        case 'stroke': {
          const p = ck.Path.MakeFromSVGString(c.d);
          if (!p) throw new Error(`canvaskit could not parse a path: ${c.d.slice(0, 80)}`);
          paint.setStyle(ck.PaintStyle.Stroke);
          paint.setStrokeWidth(c.width);
          paint.setStrokeJoin(ck.StrokeJoin.Round);
          paint.setStrokeCap(c.cap === 'round' ? ck.StrokeCap.Round : ck.StrokeCap.Butt);
          paint.setColor(ck.parseColorString(c.color));
          paint.setAlphaf(1);
          canvas.drawPath(p, paint);
          p.delete();
          break;
        }
        case 'circle':
          paint.setStyle(ck.PaintStyle.Fill);
          paint.setColor(ck.parseColorString(c.fill));
          paint.setAlphaf(1);
          canvas.drawCircle(c.cx, c.cy, c.r, paint);
          break;
        case 'ring':
          paint.setStyle(ck.PaintStyle.Stroke);
          paint.setStrokeWidth(c.width);
          paint.setColor(ck.parseColorString(c.color));
          paint.setAlphaf(1);
          canvas.drawCircle(c.cx, c.cy, c.r, paint);
          break;
        case 'line':
          paint.setStyle(ck.PaintStyle.Stroke);
          paint.setStrokeWidth(c.width);
          paint.setStrokeCap(c.cap === 'round' ? ck.StrokeCap.Round : ck.StrokeCap.Butt);
          paint.setColor(ck.parseColorString(c.color));
          paint.setAlphaf(1);
          canvas.drawLine(c.x1, c.y1, c.x2, c.y2, paint);
          break;
      }
    }
  };

  if (scene.silhouette.length) {
    // saveLayer composites the grown shapes offscreen at full opacity and
    // fades the union once, so overlapping tubes do not darken at the joints.
    // This is the same trick the Skia renderer uses via <Group layer>.
    const layerPaint = new ck.Paint();
    layerPaint.setAlphaf(opts.silhouetteOpacity ?? 0.42);
    canvas.saveLayer(layerPaint);
    draw(scene.silhouette);
    canvas.restore();
    layerPaint.delete();
  }
  draw(scene.body);
  draw(scene.overlay);

  canvas.restore();
  paint.delete();

  const bytes = surface.makeImageSnapshot().encodeToBytes();
  surface.delete();
  if (!bytes) throw new Error('canvaskit: PNG encode failed');
  return bytes;
}
