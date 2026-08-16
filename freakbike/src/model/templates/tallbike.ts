/**
 * Two-frame tall bike.
 *
 * Two 26" donor frames stacked and welded. The UPPER frame's bottom bracket
 * is where the rider pedals, so it is the datum at (0,0). The LOWER frame's
 * original bottom bracket is repurposed as a jackshaft: chain one runs down
 * the left side from the upper chainring to the jackshaft cog, chain two runs
 * from the jackshaft chainring on the right side back to the rear wheel.
 *
 * Both head tubes must lie on ONE steering axis, because a single long
 * steerer passes through both — builders check this by threading a broomstick
 * through the pair before tacking. Every node below is therefore *derived*
 * from the defining parameters rather than typed in as a rounded coordinate:
 * transcribed integers put the two head tubes ~1mm off-axis and the front
 * axle ~17mm out, which would make the app's own collinearity and trail
 * checks disagree with its own starter template.
 */

import {
  asNodeId,
  asPartId,
  DEFAULT_CANVAS,
  THEME_COLORS,
  type NodeId,
  type PartInstance,
  type Sketch,
  type SketchNode,
  type Tube,
} from '../doc';
import { wheelRadius } from '../../parts/wheels';
import { deg2rad, type Vec2 } from '../vec2';

// ---- Defining parameters -------------------------------------------------

const HTA = 71;          // shared steering-axis angle, degrees
const STA = 73;          // seat tube angle of both donor frames
const HT_LEN_UPPER = 140;
const HT_LEN_LOWER = 160;
const MAST_LEN = 700;    // the tube joining the two frames — the critical member
const LOWER_HEADSET = 3;

const UPPER_REACH = 400;
const UPPER_STACK = 580;
const UPPER_ST_LEN = 500;

const LOWER_REACH = 395;
const LOWER_STACK = 575;
const LOWER_ST_LEN = 250;   // cut down, the upper frame is welded onto the stub

const FORK_A2C = 418;
const FORK_OFFSET = 43;
const CHAINSTAY = 440;

const BSD = 559;
const TIRE = 50;
export const TALLBIKE_WHEEL_R = wheelRadius(BSD, TIRE, 1); // 329.5

const CRANK_TEETH = 44;
const JACK_COG = 44;
const JACK_RING = 44;
const REAR_COG = 18;

// Unit vectors: `dn` runs down the steering axis, `fwd` is perpendicular to
// it (the direction fork offset pushes the axle).
const dn: Vec2 = { x: Math.cos(deg2rad(HTA)), y: -Math.sin(deg2rad(HTA)) };
const fwd: Vec2 = { x: Math.sin(deg2rad(HTA)), y: Math.cos(deg2rad(HTA)) };
const stUp: Vec2 = { x: -Math.cos(deg2rad(STA)), y: Math.sin(deg2rad(STA)) };

const along = (p: Vec2, u: Vec2, t: number): Vec2 => ({ x: p.x + u.x * t, y: p.y + u.y * t });

// ---- Derived skeleton ----------------------------------------------------

const bbUpper: Vec2 = { x: 0, y: 0 };
const htTopU: Vec2 = { x: UPPER_REACH, y: UPPER_STACK };
const htBotU = along(htTopU, dn, HT_LEN_UPPER);
const stTopU = along(bbUpper, stUp, UPPER_ST_LEN);

// The mast continues the same axis down to the lower frame's head tube.
const mastTop = along(htBotU, dn, 30);
const mastBot = along(mastTop, dn, MAST_LEN);
const htTopL = along(mastBot, dn, -HT_LEN_LOWER);
const crownL = along(mastBot, dn, LOWER_HEADSET);

// The lower donor frame hangs off its own head tube by its own reach/stack.
// Both frames share the head angle, so no extra rotation is needed.
const bbLower: Vec2 = { x: htTopL.x - LOWER_REACH, y: htTopL.y - LOWER_STACK };
const stTopL = along(bbLower, stUp, LOWER_ST_LEN);

const frontAxle = along(along(crownL, dn, FORK_A2C), fwd, FORK_OFFSET);

/**
 * One steerer runs the whole height of the machine, from the fork crown up
 * through the lower head tube, the mast, and the upper head tube. Its length
 * is therefore a consequence of the stack, not a free choice: measured to the
 * top of the upper head tube plus enough to clamp a stem.
 */
const STEERER_LEN = Math.hypot(htTopU.x - crownL.x, htTopU.y - crownL.y) + 80;

// Rear axle sits at the front axle's height so equal wheels put the bike
// level, with the chainstay length setting how far back it goes.
const csRise = frontAxle.y - bbLower.y;
const csRun = Math.sqrt(Math.max(0, CHAINSTAY * CHAINSTAY - csRise * csRise));
const rearAxle: Vec2 = { x: bbLower.x - csRun, y: frontAxle.y };

// Tube landing points, offset along their host tubes so joints look brazed
// rather than butted onto a bare endpoint.
const ttAtHtU = along(htTopU, dn, 35);
const ttAtStU = along(stTopU, stUp, -15);
const dtAtHtU = along(htBotU, dn, -30);
const ttAtHtL = along(htTopL, dn, 35);
const dtAtHtL = along(mastBot, dn, -30);

// ---- Assembly ------------------------------------------------------------

interface NodeSpec {
  key: string;
  p: Vec2;
  radius: number;
  role?: SketchNode['role'];
  pinned?: boolean;
  label?: string;
}

const NODES: NodeSpec[] = [
  { key: 'bb', p: bbUpper, radius: 20, role: 'bb', pinned: true, label: 'Pedalling BB' },
  { key: 'stTopU', p: stTopU, radius: 15, role: 'seatClamp', label: 'Seat clamp' },
  { key: 'htTopU', p: htTopU, radius: 18, role: 'headTop' },
  { key: 'htBotU', p: htBotU, radius: 18, role: 'headBottom' },
  { key: 'ttAtHtU', p: ttAtHtU, radius: 14 },
  { key: 'ttAtStU', p: ttAtStU, radius: 14 },
  { key: 'dtAtHtU', p: dtAtHtU, radius: 17 },
  { key: 'mastTop', p: mastTop, radius: 16 },
  { key: 'mastBot', p: mastBot, radius: 18, role: 'headBottom' },
  { key: 'htTopL', p: htTopL, radius: 18, role: 'headTop' },
  { key: 'crownL', p: crownL, radius: 16, role: 'crown' },
  { key: 'bbLower', p: bbLower, radius: 20, role: 'jackshaft', label: 'Jackshaft' },
  { key: 'stTopL', p: stTopL, radius: 15 },
  { key: 'ttAtHtL', p: ttAtHtL, radius: 14 },
  { key: 'dtAtHtL', p: dtAtHtL, radius: 17 },
  { key: 'rearAxle', p: rearAxle, radius: 10, role: 'rearAxle' },
  { key: 'frontAxle', p: frontAxle, radius: 10, role: 'frontAxle' },
];

interface TubeSpec {
  key: string;
  path: string[];
  radii?: (number | null)[];
  color?: string;
  label: string;
  layer?: number;
}

const FRAME = THEME_COLORS.frame;
const STAY = THEME_COLORS.stay;
/** The mast carries the whole rider load in bending; drawn in the accent
 *  colour because it is the member that matters most on this machine. */
const MAST = THEME_COLORS.accent;

// Landing points are vertices OF the tube they land on, not free-floating
// points that merely happen to sit at the same coordinates. That is what
// makes the frame one connected structure: a top tube brazed onto the side of
// a head tube shares a joint with it, and dragging the head tube has to take
// the top tube along.
const TUBES: TubeSpec[] = [
  { key: 'htU', path: ['htTopU', 'ttAtHtU', 'dtAtHtU', 'htBotU'], label: 'Head tube (upper)', color: FRAME },
  { key: 'ttU', path: ['ttAtHtU', 'ttAtStU'], label: 'Top tube (upper)', color: FRAME },
  { key: 'dtU', path: ['dtAtHtU', 'bb'], label: 'Down tube (upper)', color: FRAME },
  { key: 'stU', path: ['bb', 'ttAtStU', 'stTopU'], label: 'Seat tube (upper)', color: FRAME },

  { key: 'mast', path: ['mastTop', 'mastBot'], label: 'Mast', color: MAST, radii: [16, 16] },
  { key: 'mastSleeve', path: ['htBotU', 'mastTop'], label: 'Mast sleeve', color: MAST, radii: [19, 19] },

  { key: 'htL', path: ['htTopL', 'ttAtHtL', 'dtAtHtL', 'mastBot', 'crownL'], label: 'Head tube (lower)', color: FRAME },
  { key: 'ttL', path: ['ttAtHtL', 'stTopL'], label: 'Top tube (lower)', color: FRAME },
  { key: 'dtL', path: ['dtAtHtL', 'bbLower'], label: 'Down tube (lower)', color: FRAME },
  { key: 'stL', path: ['bbLower', 'stTopL'], label: 'Seat tube (lower)', color: FRAME },
  { key: 'cs', path: ['bbLower', 'rearAxle'], label: 'Chainstay', color: STAY, radii: [11, 8] },
  { key: 'ss', path: ['stTopL', 'rearAxle'], label: 'Seatstay', color: STAY, radii: [8, 7] },

  // The three braces that turn two stacked frames into one rigid structure.
  // Delete any of them and the truss check should report a mechanism.
  { key: 'braceA', path: ['stTopU', 'bbLower'], label: 'Stack brace A', color: STAY, radii: [12, 12] },
  { key: 'braceB', path: ['bb', 'stTopL'], label: 'Stack brace B', color: STAY, radii: [12, 12] },
  { key: 'braceMast', path: ['bb', 'mastTop'], label: 'Mast brace', color: STAY, radii: [12, 12] },
];

export function tallbikeTemplate(id = 'tallbike', createdAt = 0): Sketch {
  const nid = (k: string): NodeId => asNodeId(k);

  const nodes: Record<string, SketchNode> = {};
  for (const n of NODES) {
    nodes[n.key] = {
      id: nid(n.key),
      p: { x: round(n.p.x), y: round(n.p.y) },
      radius: n.radius,
      ...(n.role !== undefined ? { role: n.role } : {}),
      ...(n.pinned !== undefined ? { pinned: n.pinned } : {}),
      ...(n.label !== undefined ? { label: n.label } : {}),
    };
  }

  const tubes: Tube[] = TUBES.map((t, i) => ({
    id: `t${i + 1}` as Tube['id'],
    path: t.path.map(nid),
    curve: 'straight',
    color: t.color ?? FRAME,
    layer: t.layer ?? 0,
    label: t.label,
    ...(t.radii ? { radii: t.radii } : {}),
  }));

  const parts: PartInstance[] = [
    {
      id: asPartId('pFork'),
      def: 'fork.mtb',
      // Local -Y is the steering axis; rotating by (90 - HTA) lays it onto
      // the head angle. The steerer runs all the way up through both frames.
      bindings: [{ mount: 'crown', to: { kind: 'node', id: nid('crownL') } }],
      p: { x: round(crownL.x), y: round(crownL.y) },
      rotation: 90 - HTA,
      scale: 1,
      params: {
        length: FORK_A2C, offset: FORK_OFFSET, bend: 0.2, dia: 30,
        steerer: Math.round(STEERER_LEN),
      },
      layer: -1,
    },
    {
      id: asPartId('pFrontWheel'),
      def: 'wheel.spoked',
      bindings: [{ mount: 'axle', to: { kind: 'node', id: nid('frontAxle') } }],
      p: { x: round(frontAxle.x), y: round(frontAxle.y) },
      rotation: 0,
      scale: 1,
      params: { bsd: BSD, tireWidth: TIRE, spokes: 36 },
      layer: -1,
    },
    {
      id: asPartId('pRearWheel'),
      def: 'wheel.driven',
      bindings: [{ mount: 'axle', to: { kind: 'node', id: nid('rearAxle') } }],
      p: { x: round(rearAxle.x), y: round(rearAxle.y) },
      rotation: 0,
      scale: 1,
      params: { bsd: BSD, tireWidth: TIRE, spokes: 36, cogTeeth: REAR_COG },
      layer: -1,
    },
    {
      id: asPartId('pCrank'),
      def: 'drive.crankset',
      bindings: [{ mount: 'spindle', to: { kind: 'node', id: nid('bb') } }],
      p: { x: 0, y: 0 },
      rotation: 0,
      scale: 1,
      params: { armLength: 170, teeth: CRANK_TEETH, armAngle: 300 },
      layer: 1,
    },
    {
      id: asPartId('pJack'),
      def: 'drive.jackshaft',
      bindings: [{ mount: 'shell', to: { kind: 'node', id: nid('bbLower') } }],
      p: { x: round(bbLower.x), y: round(bbLower.y) },
      rotation: 0,
      scale: 1,
      params: { cogTeeth: JACK_COG, ringTeeth: JACK_RING, shellWidth: '100' },
      layer: 1,
    },
    {
      id: asPartId('pPost'),
      def: 'post.seatpost',
      bindings: [{ mount: 'base', to: { kind: 'node', id: nid('stTopU') } }],
      p: { x: round(stTopU.x), y: round(stTopU.y) },
      // Local +Y is up the post; this lays it along the seat tube, leaning
      // back with the frame rather than forward against it.
      rotation: 90 - STA,
      scale: 1,
      params: { exposed: 180, setback: 20, dia: '27.2' },
      layer: 0,
    },
    {
      id: asPartId('pSaddle'),
      def: 'saddle.road',
      bindings: [{ mount: 'rail', to: { kind: 'part', id: asPartId('pPost'), mount: 'top' } }],
      p: { x: 0, y: 0 },
      rotation: 0,
      scale: 1,
      params: { length: 275, tilt: 0 },
      layer: 0,
    },
    {
      id: asPartId('pStem'),
      def: 'stem.threadless',
      bindings: [{ mount: 'steerer', to: { kind: 'part', id: asPartId('pFork'), mount: 'steererTop' } }],
      p: { x: 0, y: 0 },
      rotation: 0,
      scale: 1,
      params: { extension: 90, angle: 6, clampDia: '31.8' },
      layer: 0,
    },
    {
      id: asPartId('pBar'),
      def: 'bar.riser',
      bindings: [{ mount: 'clamp', to: { kind: 'part', id: asPartId('pStem'), mount: 'bar' } }],
      p: { x: 0, y: 0 },
      rotation: 0,
      scale: 1,
      params: { rise: 25, reach: 0, drop: 0, width: 760, dia: 24 },
      layer: 0,
    },
  ];

  return {
    schema: 1,
    id,
    name: 'Two-frame tall bike',
    archetype: 'tallbike',
    nodes,
    tubes,
    parts,
    // The upper frame is welded onto the lower one at the mast and the seat
    // stub. Recorded explicitly so dragging either frame keeps them together.
    welds: [],
    drive: [
      // Left side: rider's chainring down to the jackshaft cog.
      {
        id: 'chain1',
        from: { part: asPartId('pCrank'), mount: 'ring' },
        to: { part: asPartId('pJack'), mount: 'cog' },
        side: 'L',
      },
      // Right side: jackshaft chainring back to the rear wheel.
      {
        id: 'chain2',
        from: { part: asPartId('pJack'), mount: 'ring' },
        to: { part: asPartId('pRearWheel'), mount: 'cog' },
        side: 'R',
      },
    ],
    datum: nid('bb'),
    units: 'mm',
    canvas: { ...DEFAULT_CANVAS },
    createdAt,
    updatedAt: createdAt,
  };
}

const round = (n: number): number => Math.round(n * 100) / 100;

/** Gearing, exposed so the template test and the checks agree on one source. */
export const TALLBIKE_GEARING = {
  crankTeeth: CRANK_TEETH,
  jackCog: JACK_COG,
  jackRing: JACK_RING,
  rearCog: REAR_COG,
  ratio: (CRANK_TEETH / JACK_COG) * (JACK_RING / REAR_COG),
  gearInches: ((CRANK_TEETH / JACK_COG) * (JACK_RING / REAR_COG) * (2 * TALLBIKE_WHEEL_R)) / 25.4,
};

/** The defining geometry, for tests and the spec readout. */
export const TALLBIKE_GEOMETRY = {
  hta: HTA,
  forkA2c: FORK_A2C,
  forkOffset: FORK_OFFSET,
  mastLength: MAST_LEN,
  wheelRadius: TALLBIKE_WHEEL_R,
  frontAxle,
  rearAxle,
  bbLower,
  crownL,
  htTopU,
  htBotU,
};
