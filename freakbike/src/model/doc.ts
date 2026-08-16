/**
 * The Freakbike sketch document.
 *
 * Units are millimetres, X forward, Y up, with the datum node at the origin —
 * the same convention as the sibling ThistleCAD app, so numbers are comparable
 * between the two. The flip to screen space (y down) happens once, in scene.ts.
 *
 * Unlike ThistleCAD there is no solver: the drawing *is* the source of truth,
 * and geometry (wheelbase, trail, BB height) is derived from it rather than
 * fed into it.
 */

import type { Vec2 } from './vec2';

// Branded ids: cheap protection against passing a TubeId where a NodeId goes.
export type NodeId = string & { readonly __brand: 'NodeId' };
export type TubeId = string & { readonly __brand: 'TubeId' };
export type PartId = string & { readonly __brand: 'PartId' };

/** Key into the parts registry, e.g. 'fork.triple30'. Plain string on purpose:
 *  save files carry these, and an unknown one must degrade, never throw. */
export type PartDefId = string;

export const asNodeId = (s: string): NodeId => s as NodeId;
export const asTubeId = (s: string): TubeId => s as TubeId;
export const asPartId = (s: string): PartId => s as PartId;

export type Archetype =
  | 'tallbike'
  | 'longtail'
  | 'frontLoad'
  | 'driftTrike'
  | 'chopper'
  | 'swingbike'
  | 'cruiser'
  | 'tandem'
  | 'recumbent'
  | 'bmx'
  | 'pennyfarthing'
  | 'freakbike'
  | 'blank';

/**
 * A hint used by the parts picker and the checks. Never a requirement — an
 * unlabelled node is fully usable, which is the point of a freeform editor.
 */
export type NodeRole =
  | 'bb'
  | 'jackshaft'
  | 'headTop'
  | 'headBottom'
  | 'crown'
  | 'seatClamp'
  | 'rearAxle'
  | 'frontAxle'
  | 'free';

export interface SketchNode {
  id: NodeId;
  p: Vec2;
  /**
   * Default half-width in mm for tubes ending here. Living on the node rather
   * than the tube is what makes shared joints weld cleanly: both tubes agree
   * on the radius at the joint, so the grown silhouette has no internal step.
   */
  radius: number;
  role?: NodeRole;
  /** Pinned nodes hold still when a connected tube is dragged. */
  pinned?: boolean;
  label?: string;
}

export type TubeCurve = 'straight' | 'smooth';

export interface Tube {
  id: TubeId;
  /** >= 2 node ids. Interior entries are bends, not separate tubes. */
  path: NodeId[];
  /**
   * Per-vertex radius override in mm; null means inherit the node's radius.
   * Length matches `path` when present. This is the taper control — a 60 mm
   * down tube meeting a 25 mm seat tube is exactly the kind of thing this app
   * is for.
   */
  radii?: (number | null)[];
  curve: TubeCurve;
  color: string;
  /** Coarse z bucket: -1 behind wheels, 0 frame, 1 in front. Array index
   *  breaks ties within a bucket. */
  layer: number;
  hidden?: boolean;
  locked?: boolean;
  label?: string;
}

/** Where a part's mount is attached. */
export type BindTarget =
  | { kind: 'node'; id: NodeId }
  | { kind: 'part'; id: PartId; mount: string };

export interface Binding {
  /** MountPoint id on this part's def. */
  mount: string;
  to: BindTarget;
}

export interface PartInstance {
  id: PartId;
  def: PartDefId;
  /**
   * Solved into a rigid transform each time the document changes. Two bound
   * points (or one point plus an axis) fully determine placement; one point
   * fixes position and leaves `rotation` to the user; none leaves the part
   * floating, which the checks report.
   */
  bindings: Binding[];
  /** Placement. Authoritative when unbound; the solved result when bound. */
  p: Vec2;
  /** Degrees CCW in world space. */
  rotation: number;
  scale: number;
  flipX?: boolean;
  /** Validated against the def's ParamSpec[]. e.g. { bsd: 559, tireWidth: 50 } */
  params: Record<string, number | string>;
  color?: string;
  layer: number;
  locked?: boolean;
}

/**
 * A persisted coincidence between two nodes.
 *
 * This is deliberately NOT "the coordinates happen to be equal". If snapping
 * only equalised positions, dragging one node later would silently un-weld a
 * joint the user believed was permanent, and the rigidity check would see a
 * disconnected graph. Welds are written on snap and re-solved on every edit.
 */
export interface Weld {
  a: NodeId;
  b: NodeId;
}

/** One end of a chain run: a sprocket mount on some part. */
export interface SprocketRef {
  part: PartId;
  mount: string;
}

/**
 * A chain run between two sprockets.
 *
 * This is a document-level relation rather than a part, because a chain's
 * geometry depends on *two* other parts and a PartDef's build() is pure over
 * its own parameters alone. Keeping it here also gives the checks a real
 * drivetrain topology, which a tall bike genuinely needs: power leaves the
 * upper crank, goes down the left side to a jackshaft, and continues on the
 * right side to the rear wheel. Two links, one shaft.
 */
export interface DriveLink {
  id: string;
  from: SprocketRef;
  to: SprocketRef;
  /** Which side of the bike the run is on. Two chains sharing a jackshaft
   *  must be on opposite sides or they collide. */
  side: 'L' | 'R';
}

export interface CanvasSettings {
  background: string;
  showGround: boolean;
  showGrid: boolean;
  /** Grid pitch in mm. */
  gridMm: number;
}

export interface Sketch {
  schema: 1;
  id: string;
  name: string;
  archetype: Archetype;
  /** Keyed, because lookup-by-id is the hot path during snapping and drag. */
  nodes: Record<string, SketchNode>;
  /** Arrays, because paint order must be explicit and stable. */
  tubes: Tube[];
  parts: PartInstance[];
  welds: Weld[];
  drive: DriveLink[];
  datum: NodeId;
  units: 'mm';
  canvas: CanvasSettings;
  createdAt: number;
  updatedAt: number;
}

export const DEFAULT_CANVAS: CanvasSettings = {
  background: '#12161c',
  showGround: true,
  showGrid: false,
  gridMm: 100,
};

/** Flat-drafting palette. Dark ground, pale frame, one accent. */
export const THEME_COLORS = {
  frame: '#e8e2d4',
  stay: '#b9b2a2',
  fork: '#c8c0ae',
  accent: '#e0603a',
  tire: '#23282f',
  rim: '#9aa2ad',
  outline: '#05070a',
  ground: '#39424e',
  grid: '#1d232b',
} as const;

export function emptySketch(id: string, name = 'Untitled bike'): Sketch {
  const datum = asNodeId('bb');
  return {
    schema: 1,
    id,
    name,
    archetype: 'blank',
    nodes: {
      [datum]: { id: datum, p: { x: 0, y: 0 }, radius: 20, role: 'bb', pinned: true },
    },
    tubes: [],
    parts: [],
    welds: [],
    drive: [],
    datum,
    units: 'mm',
    canvas: { ...DEFAULT_CANVAS },
    createdAt: 0,
    updatedAt: 0,
  };
}

// ---- Small read helpers used all over the model layer ----

export const getNode = (s: Sketch, id: NodeId): SketchNode | undefined => s.nodes[id];

/** Throws only on a corrupt document; callers in hot paths use getNode. */
export function nodeAt(s: Sketch, id: NodeId): SketchNode {
  const n = s.nodes[id];
  if (!n) throw new Error(`Sketch ${s.id} references missing node ${id}`);
  return n;
}

/** The polyline points of a tube, in world mm. */
export const tubePoints = (s: Sketch, t: Tube): Vec2[] => t.path.map((id) => nodeAt(s, id).p);

/** Per-vertex radii for a tube, resolving nulls against the node radius. */
export const tubeRadii = (s: Sketch, t: Tube): number[] =>
  t.path.map((id, i) => t.radii?.[i] ?? nodeAt(s, id).radius);

/** Every node that any tube actually references. */
export function usedNodeIds(s: Sketch): Set<string> {
  const used = new Set<string>();
  for (const t of s.tubes) for (const id of t.path) used.add(id);
  for (const p of s.parts) {
    for (const b of p.bindings) if (b.to.kind === 'node') used.add(b.to.id);
  }
  for (const w of s.welds) {
    used.add(w.a);
    used.add(w.b);
  }
  used.add(s.datum);
  return used;
}
