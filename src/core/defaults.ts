import { defaultDropout } from './dropouts';
import type { FrameParams } from './types';

export const DEFAULT_COLORS: FrameParams['colors'] = {
  headTube: '#c8472b',
  topTube: '#c8472b',
  downTube: '#c8472b',
  seatTube: '#c8472b',
  chainstay: '#2b2b2e',
  seatstay: '#2b2b2e',
  fork: '#2b2b2e',
  background: '#f4f1ea',
};

/** Endurance road, ~size 56 */
export function defaultParams(): FrameParams {
  return {
    name: 'Untitled frame',
    stack: 575,
    reach: 385,
    headTubeAngle: 72.5,
    seatTubeAngle: 73.5,
    headTubeLength: 165,
    seatTubeLength: 540,
    chainstayLength: 415,
    bbDrop: 72,
    forkAxleToCrown: 375,
    forkOffset: 47,
    lowerHeadsetStack: 3,
    frontWheel: { bsd: 622, tireWidth: 30 },
    rearWheel: { bsd: 622, tireWidth: 30 },
    rearSpacing: 142,
    dropout: defaultDropout('flatPlate'),
    headTube: { diameter: 44, wallThickness: 1.2 },
    topTube: { diameter: 28.6, wallThickness: 0.8, htOffset: 40, stOffset: 15 },
    downTube: { diameter: 34.9, wallThickness: 0.9, htOffset: 30, bbOffsetX: 0, bbOffsetY: 0 },
    seatTube: { diameter: 28.6, wallThickness: 0.9 },
    bbShell: { diameter: 40, width: 68 },
    chainstay: {
      startDiameter: 16,
      endDiameter: 22.2,
      wallThickness: 0.9,
      bbLateralOffset: 30,
      // Slight outboard bow around the tire, dipping past the chainring.
      via: [{ t: 0.55, vertical: 0, lateral: 12 }],
    },
    seatstay: {
      startDiameter: 12,
      endDiameter: 16,
      wallThickness: 0.8,
      stOffset: 20,
      stLateralOffset: 12,
      via: [{ t: 0.5, vertical: 0, lateral: 6 }],
    },
    colors: { ...DEFAULT_COLORS },
  };
}

export interface Preset {
  id: string;
  label: string;
  note: string;
  params: () => FrameParams;
}

export const PRESETS: Preset[] = [
  {
    id: 'road-56',
    label: 'Road 56',
    note: 'Endurance road, 700×30',
    params: defaultParams,
  },
  {
    id: 'gravel-56',
    label: 'Gravel 56',
    note: 'All-road / gravel, 700×45',
    params: () => ({
      ...defaultParams(),
      name: 'Gravel 56',
      stack: 590,
      reach: 380,
      headTubeAngle: 71.5,
      seatTubeAngle: 73.5,
      headTubeLength: 170,
      chainstayLength: 430,
      bbDrop: 76,
      forkAxleToCrown: 395,
      forkOffset: 50,
      frontWheel: { bsd: 622, tireWidth: 45 },
      rearWheel: { bsd: 622, tireWidth: 45 },
    }),
  },
  {
    id: 'mtb-m',
    label: 'MTB Hardtail M',
    note: '29er trail hardtail',
    params: () => {
      const p = defaultParams();
      return {
        ...p,
        name: 'Hardtail M',
        stack: 625,
        reach: 455,
        headTubeAngle: 65.5,
        seatTubeAngle: 76,
        headTubeLength: 110,
        seatTubeLength: 420,
        chainstayLength: 435,
        bbDrop: 60,
        forkAxleToCrown: 551, // 140mm-travel sus fork at sag-free length
        forkOffset: 44,
        frontWheel: { bsd: 622, tireWidth: 60 },
        rearWheel: { bsd: 622, tireWidth: 60 },
        rearSpacing: 148,
        headTube: { diameter: 49, wallThickness: 1.4 },
        topTube: { ...p.topTube, diameter: 31.8, htOffset: 35, stOffset: 5 },
        downTube: { ...p.downTube, diameter: 38.1 },
        seatTube: { diameter: 31.8, wallThickness: 0.9 },
        bbShell: { diameter: 40, width: 73 },
        chainstay: {
          startDiameter: 19,
          endDiameter: 25.4,
          wallThickness: 0.9,
          bbLateralOffset: 32,
          via: [{ t: 0.55, vertical: 0, lateral: 16 }],
        },
        seatstay: {
          startDiameter: 14,
          endDiameter: 19,
          wallThickness: 0.9,
          stOffset: 15,
          stLateralOffset: 14,
          via: [{ t: 0.5, vertical: 0, lateral: 8 }],
        },
      };
    },
  },
  {
    id: 'track',
    label: 'Track',
    note: 'Steep and tight, 700×25',
    params: () => ({
      ...defaultParams(),
      name: 'Track',
      stack: 545,
      reach: 395,
      headTubeAngle: 75,
      seatTubeAngle: 75,
      headTubeLength: 130,
      chainstayLength: 385,
      bbDrop: 50,
      forkAxleToCrown: 368,
      forkOffset: 32,
      frontWheel: { bsd: 622, tireWidth: 25 },
      rearWheel: { bsd: 622, tireWidth: 25 },
      rearSpacing: 120,
      dropout: defaultDropout('track'),
    }),
  },
];

export const WHEEL_SIZES: { label: string; bsd: number }[] = [
  { label: '700c / 29"', bsd: 622 },
  { label: '650b / 27.5"', bsd: 584 },
  { label: '26"', bsd: 559 },
  { label: '24"', bsd: 507 },
  { label: '20" (406)', bsd: 406 },
];
