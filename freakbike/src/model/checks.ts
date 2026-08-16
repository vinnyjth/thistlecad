/**
 * Plausibility feedback.
 *
 * Nothing here ever blocks anything. The whole point of the app is drawing
 * machines that a solver would refuse to produce, so every finding is advice
 * with a number attached, and each check declares how its severity shifts by
 * archetype. Warning someone that their tall bike's bottom bracket is a metre
 * off the ground is worse than saying nothing at all.
 *
 * Anchors are world-space points so the canvas can put a callout on the thing
 * being complained about.
 */

import { chainLinks, wrapAngle } from '../parts/drivetrain';
import { getPart } from '../parts/registry';
import type { Archetype, Sketch } from './doc';
import { levelContacts, levelPoint, type LevelResult } from './level';
import { solvePlacements, type Placements } from './placement';
import { analyseRigidity, suggestBrace } from './rigidity';
import { groundContacts } from './scene';
import { closestOnSegment, rad2deg, type Vec2 } from './vec2';
import { tubePoints, tubeRadii } from './doc';

export type Severity = 'info' | 'warn' | 'error';

export interface Finding {
  id: string;
  severity: Severity;
  title: string;
  message: string;
  value?: number;
  unit?: string;
  anchors?: Vec2[];
}

export interface CheckContext {
  /** Rider inseam in mm, for the fit checks. */
  inseam: number;
}

export const DEFAULT_CONTEXT: CheckContext = { inseam: 800 };

const fmt = (n: number, d = 0): string => n.toFixed(d);

/** Lower a severity for archetypes where the "problem" is the entire point. */
function relax(sev: Severity, archetype: Archetype, when: Archetype[]): Severity {
  if (!when.includes(archetype)) return sev;
  return sev === 'error' ? 'info' : sev === 'warn' ? 'info' : sev;
}

export interface Geometry {
  level: LevelResult;
  placements: Placements;
  groundY: number;
  bbHeight: number;
  wheelbase: number | null;
  trail: number | null;
  wheelFlop: number | null;
  headAngleDeg: number | null;
  frontAxle: Vec2 | null;
  rearAxle: Vec2 | null;
  /** Levelled node positions, keyed by node id. */
  nodes: Record<string, Vec2>;
}

/**
 * Everything the checks and the spec readout both need, computed once.
 *
 * All positions are LEVELLED — the sketch rotated so its wheels rest on a
 * ground line. Measuring before levelling is the classic way to report a
 * confidently wrong bottom-bracket height on any bike with mismatched wheels,
 * which in this app is most of them.
 */
export function deriveGeometry(s: Sketch): Geometry {
  const placements = solvePlacements(s);
  const contacts = groundContacts(s, placements);
  const level = levelContacts(contacts);
  const theta = level.theta;

  const nodes: Record<string, Vec2> = {};
  for (const [id, n] of Object.entries(s.nodes)) nodes[id] = levelPoint(n.p, theta);

  const wheels = contacts.map((c) => ({ ref: c.ref, c: levelPoint(c.c, theta), r: c.r }));
  const sorted = [...wheels].sort((a, b) => a.c.x - b.c.x);
  const rearAxle = sorted.length >= 2 ? sorted[0]!.c : null;
  const frontAxle = sorted.length >= 2 ? sorted[sorted.length - 1]!.c : null;
  const frontR = sorted.length >= 2 ? sorted[sorted.length - 1]!.r : 0;

  // The steering axis, from whichever pair of nodes is labelled as a head
  // tube. Falls back to null rather than guessing: a sketch with no head tube
  // has no meaningful trail, and inventing one would be worse than silence.
  const headTop = findRole(s, nodes, 'headTop');
  const headBottom = findRole(s, nodes, 'headBottom');

  let trail: number | null = null;
  let wheelFlop: number | null = null;
  let headAngleDeg: number | null = null;
  if (headTop && headBottom && frontAxle) {
    const dx = headBottom.x - headTop.x;
    const dy = headBottom.y - headTop.y;
    if (Math.abs(dy) > 1e-6) {
      const hta = Math.atan2(-dy, dx);
      headAngleDeg = rad2deg(hta);
      // Where the steering axis crosses the ground, ahead of the contact
      // patch. Computed geometrically rather than from a fork-offset
      // parameter, because in a freeform sketch there may not be one.
      const xs = headTop.x + (headTop.y - level.groundY) * (dx / -dy);
      trail = xs - frontAxle.x;
      wheelFlop = trail * Math.sin(hta) * Math.cos(hta);
    }
  }
  void frontR;

  const bbHeight = -level.groundY; // the datum is the BB, at the origin

  return {
    level,
    placements,
    groundY: level.groundY,
    bbHeight,
    wheelbase: frontAxle && rearAxle ? frontAxle.x - rearAxle.x : null,
    trail,
    wheelFlop,
    headAngleDeg,
    frontAxle,
    rearAxle,
    nodes,
  };
}

/** Something a person would recognise, rather than an internal node id. */
const ROLE_NAME: Partial<Record<NonNullable<Sketch['nodes'][string]['role']>, string>> = {
  bb: 'the bottom bracket',
  jackshaft: 'the jackshaft',
  headTop: 'the top of the head tube',
  headBottom: 'the bottom of the head tube',
  crown: 'the fork crown',
  seatClamp: 'the seat clamp',
  rearAxle: 'the rear axle',
  frontAxle: 'the front axle',
};

function nodeName(s: Sketch, id: string): string {
  const n = s.nodes[id];
  if (!n) return 'that joint';
  if (n.label) return n.label.toLowerCase();
  if (n.role && ROLE_NAME[n.role]) return ROLE_NAME[n.role]!;
  return 'that joint';
}

function findRole(s: Sketch, levelled: Record<string, Vec2>, role: string): Vec2 | null {
  for (const [id, n] of Object.entries(s.nodes)) {
    if (n.role === role) return levelled[id]!;
  }
  return null;
}

// ---- The checks ----------------------------------------------------------

export function runChecks(s: Sketch, ctx: CheckContext = DEFAULT_CONTEXT): Finding[] {
  const g = deriveGeometry(s);
  const out: Finding[] = [];
  const arch = s.archetype;

  checkGround(g, out);
  checkTrail(g, out, arch);
  checkBbAndPedals(s, g, out, arch);
  checkSeat(s, g, out, ctx, arch);
  checkClearance(s, g, out);
  checkStructure(s, out, arch);
  checkDrivetrain(s, g, out);
  checkAssembly(s, g, out);

  const rank: Record<Severity, number> = { error: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

function checkGround(g: Geometry, out: Finding[]): void {
  const contacts = g.level.levelled;
  if (contacts.length === 0) {
    out.push({
      id: 'ground.none',
      severity: 'warn',
      title: 'Nothing touches the ground',
      message: 'Add at least two wheels so the bike can stand up and be measured.',
    });
    return;
  }
  if (contacts.length === 1) {
    out.push({
      id: 'ground.one',
      severity: 'warn',
      title: 'Only one wheel',
      message: 'One ground contact cannot hold the bike level; every height below is a guess.',
    });
    return;
  }
  g.level.gaps.forEach((gap, i) => {
    const c = contacts[i]!;
    if (gap > 3) {
      out.push({
        id: `ground.float.${c.ref}`,
        severity: 'warn',
        title: 'A wheel floats above the ground',
        message: `This wheel hangs ${fmt(gap)} mm clear. With these wheel sizes and positions the bike cannot rest on both.`,
        value: gap,
        unit: 'mm',
        anchors: [c.c],
      });
    }
  });
  if (Math.abs(g.level.attitudeDeg) > 12) {
    out.push({
      id: 'ground.attitude',
      severity: 'info',
      title: `Sits ${fmt(Math.abs(g.level.attitudeDeg), 1)}° nose-${g.level.attitudeDeg > 0 ? 'up' : 'down'}`,
      message: 'That comes from the wheels being different sizes. Expected on a penny-farthing or a drift trike — worth a look otherwise.',
      value: g.level.attitudeDeg,
      unit: 'deg',
    });
  }
}

function checkTrail(g: Geometry, out: Finding[], arch: Archetype): void {
  if (g.trail === null) {
    out.push({
      id: 'trail.unknown',
      severity: 'info',
      title: 'No steering axis',
      message: 'Label two nodes as the head tube top and bottom and the app can work out trail — the best single signal of whether a bike will ride.',
    });
    return;
  }
  const t = g.trail;
  const anchors = g.frontAxle ? [g.frontAxle] : undefined;
  const push = (severity: Severity, title: string, message: string): void => {
    out.push({ id: 'trail', severity, title, message, value: t, unit: 'mm', ...(anchors ? { anchors } : {}) });
  };

  if (t < -5) {
    push('error', `Negative trail (${fmt(t)} mm)`,
      'The front wheel steers away from a lean instead of into it, so the bike will not self-correct. A handful of designs do work this way — the Python lowracer among them — but they are expert-only.');
  } else if (t < 15) {
    push('warn', `Almost no trail (${fmt(t)} mm)`,
      'No self-centering. Twitchy at any speed and impossible to ride no-handed.');
  } else if (t < 35) {
    push('warn', `Very low trail (${fmt(t)} mm)`,
      'Extremely quick steering. Fine for trials at walking pace, nervous above it.');
  } else if (t <= 70) {
    push('info', `Neutral trail (${fmt(t)} mm)`, 'Road bikes land at 55–63 mm. This will steer predictably.');
  } else if (t <= 110) {
    push('info', `Stable trail (${fmt(t)} mm)`, 'Cargo and tall-bike territory: slow, planted steering.');
  } else if (t <= 180) {
    push('warn', `Very high trail (${fmt(t)} mm)`,
      'Heavy, slow steering that resists turning and is hard to hold on line at low speed. More fork offset or a steeper head angle would bring it down.');
  } else {
    push('error', `Extreme trail (${fmt(t)} mm)`,
      'The bars will feel locked in place. Rake the triple trees forward or steepen the head angle.');
  }

  if (g.wheelFlop !== null) {
    const f = Math.abs(g.wheelFlop);
    if (f > 60) {
      out.push({
        id: 'trail.flop', severity: relax('error', arch, ['chopper']),
        title: `Severe wheel flop (${fmt(f)} mm)`,
        message: 'The front end will slam to full lock under its own weight whenever you stop.',
        value: f, unit: 'mm',
      });
    } else if (f > 35) {
      out.push({
        id: 'trail.flop', severity: relax('warn', arch, ['chopper', 'cruiser']),
        title: `High wheel flop (${fmt(f)} mm)`,
        message: 'Road bikes sit at 15–20 mm. The bars will want to fall to full lock at a standstill, so setting off takes a fight.',
        value: f, unit: 'mm',
      });
    }
  }

  if (g.headAngleDeg !== null && g.headAngleDeg < 42) {
    out.push({
      id: 'trail.rake', severity: 'info',
      title: `Head angle ${fmt(g.headAngleDeg)}°`,
      message: 'Very laid back. Check the front wheel still clears the down tube at full lock.',
      value: g.headAngleDeg, unit: 'deg',
    });
  }
}

function checkBbAndPedals(s: Sketch, g: Geometry, out: Finding[], arch: Archetype): void {
  const crank = s.parts.find((p) => getPart(p.def)?.category === 'crank');
  const armLength = crank ? Number(crank.params['armLength'] ?? 170) : 170;
  const clearance = g.bbHeight - armLength;

  if (g.level.levelled.length >= 2) {
    if (clearance < 0) {
      out.push({
        id: 'bb.pedalStrike', severity: 'error',
        title: 'The pedals hit the ground',
        message: `At the bottom of the stroke the pedal is ${fmt(-clearance)} mm below ground level.`,
        value: clearance, unit: 'mm',
      });
    } else if (clearance < 25) {
      out.push({
        id: 'bb.pedalStrike', severity: 'warn',
        title: `Only ${fmt(clearance)} mm of pedal clearance`,
        message: 'You will strike a pedal on every bump and every corner.',
        value: clearance, unit: 'mm',
      });
    }

    if (g.bbHeight > 450) {
      out.push({
        id: 'bb.height',
        severity: relax('warn', arch, ['tallbike', 'pennyfarthing', 'freakbike']),
        title: `Bottom bracket ${fmt(g.bbHeight)} mm up`,
        message: arch === 'tallbike' || arch === 'pennyfarthing'
          ? 'You will need a curb, a pole or a running mount to get on. That is the archetype, not a fault.'
          : 'That is very high for this kind of bike — check the seat height follows it.',
        value: g.bbHeight, unit: 'mm',
      });
    }
  }
}

function checkSeat(
  s: Sketch,
  g: Geometry,
  out: Finding[],
  ctx: CheckContext,
  arch: Archetype,
): void {
  const saddle = s.parts.find((p) => getPart(p.def)?.category === 'saddle');
  if (!saddle) {
    out.push({
      id: 'seat.missing', severity: 'info',
      title: 'No saddle', message: 'Add one and the app can check your leg extension.',
    });
    return;
  }
  const sit = g.placements[saddle.id]?.mounts['sit']?.p;
  if (!sit) return;
  const levelledSit = levelPoint(sit, g.level.theta);

  // Distance from the BB (the origin) to the sit point.
  const legReach = Math.hypot(levelledSit.x, levelledSit.y);
  const target = ctx.inseam * 0.883;
  if (legReach < target * 0.94) {
    out.push({
      id: 'seat.low', severity: 'warn',
      title: 'Saddle is low',
      message: `${fmt(legReach)} mm from the bottom bracket against a target of ${fmt(target)} mm for an ${ctx.inseam} mm inseam. You will be cramped and your knees will complain.`,
      value: legReach, unit: 'mm', anchors: [levelledSit],
    });
  } else if (legReach > target * 1.06) {
    out.push({
      id: 'seat.high', severity: 'warn',
      title: 'Saddle is high',
      message: `${fmt(legReach)} mm from the bottom bracket against a target of ${fmt(target)} mm. You will rock your hips to reach the pedals.`,
      value: legReach, unit: 'mm', anchors: [levelledSit],
    });
  }

  const above = levelledSit.y - g.groundY;
  if (above > 1200) {
    out.push({
      id: 'seat.mountHeight',
      severity: relax('warn', arch, ['tallbike', 'pennyfarthing', 'freakbike']),
      title: `Saddle ${fmt(above)} mm off the ground`,
      message: 'Getting on and off is its own problem at this height — plan a mounting step or a pole.',
      value: above, unit: 'mm', anchors: [levelledSit],
    });
  }

  // Seatpost insertion: posts snap and seat tubes split.
  const post = s.parts.find((p) => getPart(p.def)?.category === 'seatpost');
  if (post) {
    const dia = Number(post.params['dia'] ?? 27.2);
    const exposed = Number(post.params['exposed'] ?? 180);
    const minInsert = Math.max(100, 2.5 * dia);
    // A 350mm post with `exposed` sticking out leaves the rest inside.
    const inside = 350 - exposed;
    if (inside < minInsert) {
      out.push({
        id: 'seat.insertion', severity: 'error',
        title: 'Not enough seatpost in the frame',
        message: `Roughly ${fmt(inside)} mm inserted against a ${fmt(minInsert)} mm minimum for a ${dia} mm post. This is how posts snap and seat tubes split.`,
        value: inside, unit: 'mm',
      });
    }
  }
}

function checkClearance(s: Sketch, g: Geometry, out: Finding[]): void {
  // Every wheel against every tube. N is small; a direct sweep is fine.
  for (const part of s.parts) {
    const pl = g.placements[part.id];
    if (!pl || pl.groundRadius === undefined) continue;
    const hub = pl.mounts['axle']?.p;
    if (!hub) continue;
    const r = pl.groundRadius;

    // The node this wheel is mounted on. Stays and fork blades run to the
    // hub by definition, so a segment that ends there is not fouling the
    // tire — measuring it would report every chainstay on every bike as
    // passing straight through the wheel.
    const hubNode = part.bindings.find((b) => b.mount === 'axle' && b.to.kind === 'node');
    const hubNodeId = hubNode?.to.kind === 'node' ? hubNode.to.id : null;

    for (const tube of s.tubes) {
      if (tube.hidden) continue;
      const pts = tubePoints(s, tube);
      const radii = tubeRadii(s, tube);
      let worst = Infinity;
      let at: Vec2 | null = null;
      for (let i = 0; i < pts.length - 1; i++) {
        // A bowed stay is still checked along its middle segments; only the
        // segment actually landing on the axle is exempt.
        if (hubNodeId && (tube.path[i] === hubNodeId || tube.path[i + 1] === hubNodeId)) continue;
        const seg = closestOnSegment(hub, pts[i]!, pts[i + 1]!);
        const tubeR = (radii[i]! + radii[i + 1]!) / 2;
        const gap = seg.d - r - tubeR;
        if (gap < worst) {
          worst = gap;
          at = seg.p;
        }
      }
      if (!at || worst === Infinity) continue;
      if (worst < 0) {
        out.push({
          id: `clearance.${part.id}.${tube.id}`, severity: 'error',
          title: `Tire passes through the ${tube.label ?? 'tube'}`,
          message: `They overlap by ${fmt(-worst)} mm.`,
          value: worst, unit: 'mm', anchors: [at],
        });
      } else if (worst < 6) {
        out.push({
          id: `clearance.${part.id}.${tube.id}`, severity: 'warn',
          title: `Only ${fmt(worst)} mm to the ${tube.label ?? 'tube'}`,
          message: 'Mud and a slightly out-of-true wheel will rub here.',
          value: worst, unit: 'mm', anchors: [at],
        });
      }
    }
  }
}

function checkStructure(s: Sketch, out: Finding[], arch: Archetype): void {
  const r = analyseRigidity(s);
  if (r.members.length === 0 && r.allMembers.length === 0) return;

  if (r.components > 1) {
    out.push({
      id: 'structure.disconnected', severity: 'error',
      title: `The frame is in ${r.components} separate pieces`,
      message: 'Nothing joins them. Weld the joints or add a tube between them.',
      value: r.components,
    });
  }

  if (r.mechanisms > 0) {
    // Deliberately soft by default. A bicycle front triangle is really a
    // quadrilateral of head, top, down and seat tubes, so every normal frame
    // scores at least one here and stands up fine because the joints are
    // welded rather than pinned. It is worth saying on a tall bike, where a
    // slack bay between two stacked frames is the thing that folds.
    const severity: Severity =
      arch === 'tallbike' || arch === 'longtail' || arch === 'frontLoad' ? 'warn' : 'info';
    const brace = suggestBrace(s);
    const where = brace
      ? ` A tube between ${nodeName(s, brace.a)} and ${nodeName(s, brace.b)} would take one out.`
      : '';
    out.push({
      id: 'structure.mechanisms', severity,
      title: `${r.mechanisms} un-triangulated ${r.mechanisms === 1 ? 'bay' : 'bays'}`,
      message: `Those bays are four-sided, so they are held by the stiffness of the welds rather than by triangulation. Normal for a diamond frame; on a load-carrying stack it is where the flex goes.${where}`,
      value: r.mechanisms,
    });
  }
}

function checkDrivetrain(s: Sketch, g: Geometry, out: Finding[]): void {
  for (const link of s.drive) {
    const from = g.placements[link.from.part];
    const to = g.placements[link.to.part];
    const ra = from?.build?.mounts.find((m) => m.id === link.from.mount)?.radius;
    const rb = to?.build?.mounts.find((m) => m.id === link.to.mount)?.radius;
    const pa = from?.mounts[link.from.mount]?.p;
    const pb = to?.mounts[link.to.mount]?.p;
    if (!pa || !pb || ra === undefined || rb === undefined) continue;

    const d = Math.hypot(pb.x - pa.x, pb.y - pa.y);
    if (d < ra + rb + 25) {
      out.push({
        id: `drive.${link.id}.tooClose`, severity: 'error',
        title: 'Sprockets are too close together',
        message: `Only ${fmt(d)} mm between centres — the chain has no room to leave one before it reaches the other.`,
        value: d, unit: 'mm', anchors: [pa, pb],
      });
      continue;
    }

    const wrap = wrapAngle(ra, rb, d);
    if (wrap > 0 && rad2deg(wrap) < 120) {
      out.push({
        id: `drive.${link.id}.wrap`, severity: 'warn',
        title: `Only ${fmt(rad2deg(wrap))}° of chain wrap`,
        message: 'Too few teeth engaged on the small sprocket. Under load the chain will skip.',
        value: rad2deg(wrap), unit: 'deg', anchors: [pb],
      });
    }

    const t1 = teethFromRadius(ra);
    const t2 = teethFromRadius(rb);
    out.push({
      id: `drive.${link.id}.length`, severity: 'info',
      title: `Chain: ${chainLinks(t1, t2, d)} links`,
      message: `${t1}T to ${t2}T over ${fmt(d)} mm of centre distance.`,
      value: chainLinks(t1, t2, d),
    });

    if (d > 700 && s.drive.length === 1) {
      out.push({
        id: `drive.${link.id}.span`, severity: 'warn',
        title: `${fmt(d)} mm chain run with no intermediate shaft`,
        message: 'A run this long will slap and derail. A jackshaft in the middle fixes it.',
        value: d, unit: 'mm',
      });
    }
  }
}

const teethFromRadius = (r: number): number => Math.max(1, Math.round((2 * Math.PI * r) / 12.7));

function checkAssembly(s: Sketch, g: Geometry, out: Finding[]): void {
  const unknown = s.parts.filter((p) => !getPart(p.def));
  if (unknown.length > 0) {
    out.push({
      id: 'assembly.unknownParts', severity: 'warn',
      title: `${unknown.length} unrecognised ${unknown.length === 1 ? 'part' : 'parts'}`,
      message: 'They came from a newer version of the parts library. Their settings are preserved, but they cannot be drawn.',
      value: unknown.length,
    });
  }

  const floating = s.parts.filter((p) => getPart(p.def) && p.bindings.length === 0);
  if (floating.length > 0) {
    out.push({
      id: 'assembly.floating', severity: 'info',
      title: `${floating.length} ${floating.length === 1 ? 'part is' : 'parts are'} not mounted`,
      message: 'They will not follow the frame when you move it. Drag them onto a joint to attach them.',
      value: floating.length,
      anchors: floating.map((p) => g.placements[p.id]?.origin).filter((v): v is Vec2 => !!v),
    });
  }

  // A banana seat with nothing under its back end is a real failure mode.
  for (const part of s.parts) {
    const def = getPart(part.def);
    if (def?.category !== 'saddle') continue;
    const hasStrut = g.placements[part.id]?.build?.mounts.some((m) => m.id === 'strut');
    if (!hasStrut) continue;
    if (!part.bindings.some((b) => b.mount === 'strut')) {
      out.push({
        id: `assembly.strut.${part.id}`, severity: 'warn',
        title: 'The back of the seat is unsupported',
        message: 'A banana seat needs a sissy bar or a strut under its tail, or it folds down under you.',
        anchors: [g.placements[part.id]!.mounts['strut']!.p],
      });
    }
  }
}
