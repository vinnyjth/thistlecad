/**
 * Handlebars, stems and seatposts.
 *
 * Bars: local origin is the CLAMP (bar centre). Because this is a side view,
 * width is carried as data for the fit checks but only rise/reach/sweep are
 * drawn — an ape hanger reads as its rise, which is the whole point of it.
 *
 * Stems: origin at the steerer clamp. Seatposts: origin at the seat-tube top.
 */

import { boundsOfShapes, num, quad, type PartDef, type PartShape } from './types';
import type { Vec2 } from '../model/vec2';

interface BarOpts {
  id: string;
  name: string;
  tags: string[];
  suits: PartDef['suits'];
  width: number;
  rise: { min: number; max: number; def: number };
  reach: number;
  drop: number;
  clamp: string;
}

function makeBar(o: BarOpts): PartDef {
  return {
    id: o.id,
    name: o.name,
    category: 'bar',
    tags: o.tags,
    suits: o.suits,
    naturalSize: { w: Math.max(120, o.reach * 2), h: o.rise.def + o.drop + 60 },
    params: [
      { key: 'rise', label: 'Rise', kind: 'number', min: o.rise.min, max: o.rise.max, step: 5, default: o.rise.def, unit: 'mm' },
      { key: 'reach', label: 'Reach', kind: 'number', min: 0, max: 160, step: 5, default: o.reach, unit: 'mm' },
      { key: 'drop', label: 'Drop', kind: 'number', min: 0, max: 180, step: 5, default: o.drop, unit: 'mm' },
      { key: 'width', label: 'Width', kind: 'number', min: 320, max: 900, step: 10, default: o.width, unit: 'mm' },
      { key: 'dia', label: 'Tube Ø', kind: 'number', min: 18, max: 36, step: 1, default: 24, unit: 'mm' },
    ],
    build: (p) => {
      const rise = num(p, 'rise', o.rise.def);
      const reach = num(p, 'reach', o.reach);
      const drop = num(p, 'drop', o.drop);
      const dia = num(p, 'dia', 24);
      const r = dia / 2;

      const pts: Vec2[] = [{ x: 0, y: 0 }];
      if (rise > 0) {
        // Riser / ape hanger: up and back, then the grip sweeps rearward.
        pts.push(...quad({ x: 0, y: 0 }, { x: 12, y: rise * 0.6 }, { x: -18, y: rise }, 8).slice(1));
        pts.push({ x: -18 - Math.max(0, reach * 0.4), y: rise });
      } else if (drop > 0) {
        // Drop bar: forward to the hoods, then round and down.
        pts.push({ x: reach * 0.7, y: 6 });
        pts.push(...quad({ x: reach * 0.7, y: 6 }, { x: reach + 20, y: -drop * 0.35 }, { x: reach * 0.55, y: -drop }, 8).slice(1));
        pts.push({ x: reach * 0.1, y: -drop });
      } else {
        // Flat / bullhorn: straight forward. A flat bar's length runs
        // sideways, which a side view cannot show, so it is drawn as the
        // short stub you would actually see end-on — but not so short that
        // the grip becomes the entire part.
        pts.push({ x: Math.max(70, reach), y: 4 });
      }

      const grip = pts[pts.length - 1]!;
      const shapes: PartShape[] = [
        { kind: 'taper', pts, radii: pts.map(() => r), fill: 'body' },
        { kind: 'line', a: grip, b: { x: grip.x - 12, y: grip.y }, width: dia + 8, fill: 'dark' },
      ];
      return {
        shapes,
        mounts: [
          { id: 'clamp', p: { x: 0, y: 0 }, dir: 180, accepts: ['barClamp'], key: o.clamp },
          { id: 'grip', p: grip, dir: 0, accepts: ['gripPoint'] },
        ],
        bounds: boundsOfShapes(shapes),
      };
    },
  };
}

export const barDrop = makeBar({
  id: 'bar.drop', name: 'Drop bar', tags: ['road'], suits: ['blank', 'tandem', 'freakbike'],
  width: 420, rise: { min: 0, max: 40, def: 0 }, reach: 80, drop: 128, clamp: '31.8',
});

export const barRiser = makeBar({
  id: 'bar.riser', name: 'Riser bar', tags: ['mtb', 'general'], suits: ['tallbike', 'longtail', 'freakbike', 'blank'],
  width: 760, rise: { min: 0, max: 80, def: 25 }, reach: 0, drop: 0, clamp: '31.8',
});

export const barFlat = makeBar({
  id: 'bar.flat', name: 'Flat bar', tags: ['mtb', 'general'], suits: ['blank', 'longtail', 'freakbike'],
  width: 720, rise: { min: 0, max: 40, def: 0 }, reach: 0, drop: 0, clamp: '31.8',
});

export const barBullhorn = makeBar({
  id: 'bar.bullhorn', name: 'Bullhorn', tags: ['track', 'city'], suits: ['blank', 'freakbike'],
  width: 400, rise: { min: 0, max: 30, def: 0 }, reach: 105, drop: 0, clamp: '31.8',
});

export const barBmx = makeBar({
  id: 'bar.bmx', name: 'BMX cross bar', tags: ['bmx'], suits: ['bmx', 'swingbike', 'driftTrike', 'freakbike'],
  width: 735, rise: { min: 150, max: 280, def: 216 }, reach: 0, drop: 0, clamp: '22.2',
});

export const barApe = makeBar({
  id: 'bar.ape', name: 'Ape hanger', tags: ['chopper', 'cruiser', 'tall'], suits: ['chopper', 'cruiser', 'freakbike'],
  width: 570, rise: { min: 250, max: 700, def: 508 }, reach: 60, drop: 0, clamp: '25.4',
});

export const barPorteur = makeBar({
  id: 'bar.porteur', name: 'Porteur / cargo bar', tags: ['cargo', 'city'], suits: ['frontLoad', 'longtail', 'cruiser'],
  width: 560, rise: { min: 0, max: 60, def: 15 }, reach: 75, drop: 0, clamp: '25.4',
});

export const barNorthRoad = makeBar({
  id: 'bar.northroad', name: 'North Road (swept)', tags: ['cruiser', 'city', 'vintage'], suits: ['cruiser', 'longtail', 'freakbike'],
  width: 580, rise: { min: 20, max: 120, def: 55 }, reach: 40, drop: 0, clamp: '25.4',
});

// ---- Stems ---------------------------------------------------------------

export const stemThreadless: PartDef = {
  id: 'stem.threadless',
  name: 'Threadless stem',
  category: 'stem',
  tags: ['stem'],
  suits: ['blank', 'tallbike', 'longtail', 'bmx', 'freakbike'],
  naturalSize: { w: 110, h: 60 },
  params: [
    { key: 'extension', label: 'Extension', kind: 'number', min: 30, max: 160, step: 5, default: 90, unit: 'mm' },
    { key: 'angle', label: 'Angle', kind: 'number', min: -25, max: 45, step: 1, default: 6, unit: 'deg' },
    { key: 'clampDia', label: 'Bar clamp', kind: 'choice', default: '31.8', options: [
      { value: '22.2', label: '22.2' }, { value: '25.4', label: '25.4' },
      { value: '31.8', label: '31.8' }, { value: '35.0', label: '35.0' },
    ] },
  ],
  build: (p) => {
    const ext = num(p, 'extension', 90);
    const ang = (num(p, 'angle', 6) * Math.PI) / 180;
    const tip: Vec2 = { x: Math.cos(ang) * ext, y: Math.sin(ang) * ext };
    const shapes: PartShape[] = [
      { kind: 'taper', pts: [{ x: 0, y: 0 }, tip], radii: [20, 15], fill: 'body' },
      { kind: 'line', a: { x: -6, y: -22 }, b: { x: -6, y: 22 }, width: 34, fill: 'dark' },
    ];
    return {
      shapes,
      mounts: [
        // Rigid: a stem is clamped to the steerer and must follow the
        // steering axis, unlike the bar clamp at its other end.
        { id: 'steerer', p: { x: 0, y: 0 }, dir: -90, accepts: ['steererTop'], key: '1-1/8', rigid: true },
        { id: 'bar', p: tip, dir: 0, accepts: ['barClamp'], key: String(p['clampDia'] ?? '31.8') },
      ],
      bounds: boundsOfShapes(shapes),
    };
  },
};

// ---- Seatposts -----------------------------------------------------------

export const seatpost: PartDef = {
  id: 'post.seatpost',
  name: 'Seatpost',
  category: 'seatpost',
  tags: ['post'],
  suits: ['blank', 'tallbike', 'longtail', 'cruiser', 'chopper', 'tandem', 'freakbike'],
  naturalSize: { w: 40, h: 350 },
  params: [
    { key: 'exposed', label: 'Exposed length', kind: 'number', min: 20, max: 400, step: 5, default: 180, unit: 'mm' },
    { key: 'setback', label: 'Setback', kind: 'number', min: 0, max: 40, step: 5, default: 20, unit: 'mm' },
    { key: 'dia', label: 'Diameter', kind: 'choice', default: '27.2', options: [
      { value: '25.4', label: '25.4' }, { value: '26.8', label: '26.8' },
      { value: '27.2', label: '27.2' }, { value: '30.9', label: '30.9' },
      { value: '31.6', label: '31.6' }, { value: '34.9', label: '34.9' },
    ] },
  ],
  build: (p) => {
    const exposed = num(p, 'exposed', 180);
    const setback = num(p, 'setback', 20);
    const dia = Number(p['dia'] ?? 27.2);
    const top: Vec2 = { x: -setback, y: exposed };
    const shapes: PartShape[] = [
      { kind: 'taper', pts: [{ x: 0, y: 0 }, { x: 0, y: exposed * 0.8 }, top], radii: [dia / 2, dia / 2, dia / 2 - 1], fill: 'body' },
    ];
    return {
      shapes,
      mounts: [
        { id: 'base', p: { x: 0, y: 0 }, dir: -90, accepts: ['seatTubeTop'], key: String(dia) },
        { id: 'top', p: top, dir: 90, accepts: ['seatpostTop', 'saddleRails'] },
      ],
      bounds: boundsOfShapes(shapes),
    };
  },
};

/** A sissy bar: the thing that holds up the back of a banana seat. */
export const sissyBar: PartDef = {
  id: 'accessory.sissybar',
  name: 'Sissy bar',
  category: 'accessory',
  tags: ['chopper', 'cruiser'],
  suits: ['chopper', 'cruiser', 'freakbike'],
  naturalSize: { w: 80, h: 700 },
  params: [
    { key: 'height', label: 'Height', kind: 'number', min: 200, max: 1200, step: 10, default: 620, unit: 'mm' },
    { key: 'lean', label: 'Lean back', kind: 'number', min: -10, max: 40, step: 1, default: 12, unit: 'deg' },
    { key: 'dia', label: 'Tube Ø', kind: 'number', min: 12, max: 32, step: 1, default: 19, unit: 'mm' },
  ],
  build: (p) => {
    const h = num(p, 'height', 620);
    const lean = (num(p, 'lean', 12) * Math.PI) / 180;
    const dia = num(p, 'dia', 19);
    const top: Vec2 = { x: -Math.sin(lean) * h, y: Math.cos(lean) * h };
    const shapes: PartShape[] = [
      { kind: 'taper', pts: [{ x: 0, y: 0 }, top], radii: [dia / 2, dia / 2], fill: 'body' },
      { kind: 'ring', c: top, r: 34, width: dia, fill: 'body' },
    ];
    return {
      shapes,
      mounts: [
        { id: 'base', p: { x: 0, y: 0 }, dir: -90, accepts: ['dropoutRear', 'seatTubeTop'] },
        { id: 'strut', p: { x: top.x * 0.55, y: top.y * 0.55 }, dir: 90, accepts: ['saddleStrut'] },
      ],
      bounds: boundsOfShapes(shapes),
    };
  },
};

export const BAR_PARTS: PartDef[] = [
  barDrop, barRiser, barFlat, barBullhorn, barBmx, barApe, barPorteur, barNorthRoad,
];
export const FITTING_PARTS: PartDef[] = [stemThreadless, seatpost, sissyBar];
