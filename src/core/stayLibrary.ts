import type { StayShape } from './types';

/**
 * Stay presets from real Columbus / Reynolds catalog stock (dimensions per
 * Framebuilder Supply and Reynolds/Firsthand listings). ThistleCAD models
 * round sections, so ovalized ends (e.g. Zona's 19.5×25.5 oval at the BB)
 * are represented by their nominal round OD — noted per preset.
 *
 * Shapes: `startDiameter` = dropout end, `endDiameter` = frame end.
 * Bends are starting points — tune the via points to your build.
 */

export interface StayPreset {
  id: string;
  brand: 'Columbus' | 'Reynolds';
  model: string;
  kind: 'chainstay' | 'seatstay';
  note: string;
  shape: Omit<StayShape, 'via'> & { via: StayShape['via'] };
}

export const STAY_PRESETS: StayPreset[] = [
  // ---- Chainstays ----
  {
    id: 'columbus-zona-cs',
    brand: 'Columbus',
    model: 'Zona CS 22.2 × 0.7',
    kind: 'chainstay',
    note: 'Round/pressed, 420 mm; oval 19.5×25.5 at BB (modeled round)',
    shape: {
      startDiameter: 12.5,
      endDiameter: 22.2,
      wallThickness: 0.7,
      via: [{ t: 0.55, vertical: 0, lateral: 12 }],
    },
  },
  {
    id: 'columbus-life-cs',
    brand: 'Columbus',
    model: 'Life CS 24 × 0.7/0.5',
    kind: 'chainstay',
    note: 'Short-taper butted, 410 mm, thin-wall race stay',
    shape: {
      startDiameter: 12.5,
      endDiameter: 24,
      wallThickness: 0.6,
      via: [{ t: 0.5, vertical: 0, lateral: 12 }],
    },
  },
  {
    id: 'columbus-zona-fat-cs',
    brand: 'Columbus',
    model: 'Zona fatbike CS 24 × 0.9',
    kind: 'chainstay',
    note: '470 mm, big-clearance stay for fat/plus tires',
    shape: {
      startDiameter: 14,
      endDiameter: 24,
      wallThickness: 0.9,
      via: [{ t: 0.55, vertical: 0, lateral: 20 }],
    },
  },
  {
    id: 'reynolds-853-sbend-cs',
    brand: 'Reynolds',
    model: '853 S-bend CS 22.2 × 0.7',
    kind: 'chainstay',
    note: 'Heat-treated, S-bend clears chainring and tire',
    shape: {
      startDiameter: 12.5,
      endDiameter: 22.2,
      wallThickness: 0.7,
      via: [
        { t: 0.32, vertical: -5, lateral: 11 },
        { t: 0.7, vertical: 4, lateral: 9 },
      ],
    },
  },
  {
    id: 'reynolds-725-cs',
    brand: 'Reynolds',
    model: '725 straight-taper CS 22.2 × 0.9',
    kind: 'chainstay',
    note: 'Workhorse chromoly touring stay',
    shape: {
      startDiameter: 13,
      endDiameter: 22.2,
      wallThickness: 0.9,
      via: [{ t: 0.55, vertical: 0, lateral: 10 }],
    },
  },

  // ---- Seatstays ----
  {
    id: 'columbus-zona-ss-16',
    brand: 'Columbus',
    model: 'Zona SS 16 × 0.7',
    kind: 'seatstay',
    note: 'Single taper, 560 mm — classic road',
    shape: {
      startDiameter: 9,
      endDiameter: 16,
      wallThickness: 0.7,
      via: [{ t: 0.5, vertical: 0, lateral: 5 }],
    },
  },
  {
    id: 'columbus-zona-ss-19',
    brand: 'Columbus',
    model: 'Zona SS 19 × 0.6',
    kind: 'seatstay',
    note: 'Single taper, 560 mm — stouter, disc-friendly',
    shape: {
      startDiameter: 10,
      endDiameter: 19,
      wallThickness: 0.6,
      via: [{ t: 0.5, vertical: 0, lateral: 6 }],
    },
  },
  {
    id: 'columbus-zona-cx-ss',
    brand: 'Columbus',
    model: 'Zona CX S-bend SS 16 × 0.7',
    kind: 'seatstay',
    note: 'S-bend for cyclocross mud clearance, 560 mm',
    shape: {
      startDiameter: 9,
      endDiameter: 16,
      wallThickness: 0.7,
      via: [
        { t: 0.35, vertical: 0, lateral: 10 },
        { t: 0.72, vertical: 0, lateral: 7 },
      ],
    },
  },
  {
    id: 'columbus-zona-29-ss',
    brand: 'Columbus',
    model: 'Zona 29er S-bend SS 19 × 0.6',
    kind: 'seatstay',
    note: 'S-bend for 29er tires, 560 mm',
    shape: {
      startDiameter: 10.5,
      endDiameter: 19,
      wallThickness: 0.6,
      via: [
        { t: 0.35, vertical: 0, lateral: 13 },
        { t: 0.72, vertical: 0, lateral: 9 },
      ],
    },
  },
  {
    id: 'reynolds-725-ss-16',
    brand: 'Reynolds',
    model: '725 single-taper SS 16 × 0.7',
    kind: 'seatstay',
    note: '580 mm (GX2650)',
    shape: {
      startDiameter: 9,
      endDiameter: 16,
      wallThickness: 0.7,
      via: [{ t: 0.5, vertical: 0, lateral: 5 }],
    },
  },
  {
    id: 'reynolds-725-ss-dt',
    brand: 'Reynolds',
    model: '725 double-taper SS 14×11 × 0.7',
    kind: 'seatstay',
    note: '575 mm (GX2625) — slender classic stay',
    shape: {
      startDiameter: 11,
      endDiameter: 14,
      wallThickness: 0.7,
      via: [{ t: 0.5, vertical: 0, lateral: 5 }],
    },
  },
  {
    id: 'reynolds-725-ss-db',
    brand: 'Reynolds',
    model: '725 double-bend SS 16 × 0.6',
    kind: 'seatstay',
    note: '570 mm (GX2715) single-taper, double-bend',
    shape: {
      startDiameter: 9.5,
      endDiameter: 16,
      wallThickness: 0.6,
      via: [
        { t: 0.35, vertical: 0, lateral: 9 },
        { t: 0.7, vertical: 0, lateral: 6 },
      ],
    },
  },
];

export function stayPresetsFor(kind: 'chainstay' | 'seatstay'): StayPreset[] {
  return STAY_PRESETS.filter((p) => p.kind === kind);
}
