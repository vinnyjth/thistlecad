import type { FrameParams } from './types';

/**
 * Import geometry pasted from a BikeInsights bike page (or any similar
 * geometry table / raw JSON). BikeInsights has no public export API, so this
 * parses the copied table text with tolerant field-name matching.
 */

export interface ImportedField {
  label: string; // as seen in the pasted text
  value: number;
  target: string; // human-readable description of what it set
  apply: (p: FrameParams) => FrameParams;
}

export interface ImportResult {
  fields: ImportedField[];
  /** Recognized but intentionally not imported (derived values etc.) */
  noted: string[];
  /** Lines that looked like data but matched nothing */
  unmatched: string[];
  params: FrameParams;
}

type FieldKind = 'mm' | 'deg';

interface FieldDef {
  aliases: string[];
  kind: FieldKind;
  target: string;
  apply: (p: FrameParams, v: number) => FrameParams;
  /** plausible range, used to reject junk numbers */
  min: number;
  max: number;
}

const setWheels = (p: FrameParams, bsd: number): FrameParams => ({
  ...p,
  frontWheel: { ...p.frontWheel, bsd },
  rearWheel: { ...p.rearWheel, bsd },
});

const FIELDS: FieldDef[] = [
  { aliases: ['stack'], kind: 'mm', target: 'Stack', min: 400, max: 800, apply: (p, v) => ({ ...p, stack: v }) },
  { aliases: ['reach'], kind: 'mm', target: 'Reach', min: 250, max: 600, apply: (p, v) => ({ ...p, reach: v }) },
  {
    aliases: ['headtubeangle', 'headangle', 'hta'],
    kind: 'deg', target: 'Head tube angle', min: 55, max: 85,
    apply: (p, v) => ({ ...p, headTubeAngle: v }),
  },
  {
    aliases: ['seattubeangle', 'seatangle', 'effectiveseattubeangle', 'seattubeangleeffective', 'sta'],
    kind: 'deg', target: 'Seat tube angle', min: 60, max: 85,
    apply: (p, v) => ({ ...p, seatTubeAngle: v }),
  },
  {
    aliases: ['headtubelength', 'headtube'],
    kind: 'mm', target: 'Head tube length', min: 60, max: 350,
    apply: (p, v) => ({ ...p, headTubeLength: v }),
  },
  {
    aliases: ['seattubelength', 'seattube', 'seattubecentertotop', 'seattubect', 'seattubecc'],
    kind: 'mm', target: 'Seat tube length', min: 250, max: 700,
    apply: (p, v) => ({ ...p, seatTubeLength: v }),
  },
  {
    aliases: ['chainstaylength', 'chainstay', 'chainstays', 'rearcenter'],
    kind: 'mm', target: 'Chainstay length', min: 300, max: 550,
    apply: (p, v) => ({ ...p, chainstayLength: v }),
  },
  {
    aliases: ['bbdrop', 'bottombracketdrop', 'bracketdrop'],
    kind: 'mm', target: 'BB drop', min: 0, max: 120,
    apply: (p, v) => ({ ...p, bbDrop: v }),
  },
  {
    aliases: ['forkoffset', 'forkrake', 'rake', 'offset'],
    kind: 'mm', target: 'Fork offset', min: 20, max: 80,
    apply: (p, v) => ({ ...p, forkOffset: v }),
  },
  {
    aliases: ['forklength', 'axletocrown', 'forkaxletocrown', 'atc'],
    kind: 'mm', target: 'Fork axle-to-crown', min: 300, max: 650,
    apply: (p, v) => ({ ...p, forkAxleToCrown: v }),
  },
  {
    aliases: ['tirewidth', 'tyrewidth', 'maxtirewidth'],
    kind: 'mm', target: 'Tire width', min: 18, max: 90,
    apply: (p, v) => ({
      ...p,
      frontWheel: { ...p.frontWheel, tireWidth: v },
      rearWheel: { ...p.rearWheel, tireWidth: v },
    }),
  },
];

/** Values BikeInsights lists that ThistleCAD derives — recognized, skipped. */
const DERIVED = [
  'wheelbase', 'frontcenter', 'front-center', 'toptubeeffective', 'effectivetoptube',
  'toptubelength', 'toptube', 'standover', 'standoverheight', 'trail', 'stackreach',
  'stacktoreach', 'bbheight', 'bottombracketheight',
];

const WHEEL_SIZES: { match: RegExp; bsd: number }[] = [
  { match: /\b700c?\b|\b29(er|"|in)?\b|\b622\b/i, bsd: 622 },
  { match: /\b650b\b|\b27\.5\b|\b584\b/i, bsd: 584 },
  { match: /\b26("|in)?\b|\b559\b/i, bsd: 559 },
];

const normalize = (s: string): string => s.toLowerCase().replace(/[^a-z]/g, '');

/** First numeric value in a string, honoring cm→mm and stripping units. */
function firstNumber(s: string): { value: number; isCm: boolean } | null {
  const m = s.match(/(-?\d+(?:[.,]\d+)?)\s*(cm|mm|°|deg)?/i);
  if (!m) return null;
  const raw = parseFloat(m[1].replace(',', '.'));
  if (!Number.isFinite(raw)) return null;
  return { value: raw, isCm: (m[2] ?? '').toLowerCase() === 'cm' };
}

function tryMatchLine(label: string, valueText: string): { def: FieldDef; value: number } | null {
  const key = normalize(label);
  if (!key) return null;
  // Longest-alias-first so 'headtubelength' beats 'headtube' etc.
  const defs = FIELDS.flatMap((def) => def.aliases.map((a) => ({ a, def }))).sort(
    (x, y) => y.a.length - x.a.length,
  );
  for (const { a, def } of defs) {
    if (key === a || key.startsWith(a)) {
      const num = firstNumber(valueText);
      if (!num) return null;
      let v = num.value;
      if (def.kind === 'mm' && num.isCm) v *= 10;
      // A unitless small number for a large-mm field is probably cm.
      if (def.kind === 'mm' && !num.isCm && v < def.min && v * 10 >= def.min && v * 10 <= def.max) {
        v *= 10;
      }
      if (v < def.min || v > def.max) return null;
      return { def, value: v };
    }
  }
  return null;
}

export function parseBikeInsights(text: string, base: FrameParams): ImportResult {
  const fields: ImportedField[] = [];
  const noted: string[] = [];
  const unmatched: string[] = [];
  const seen = new Set<string>();

  // Raw JSON paste? Flatten to "key value" lines and fall through.
  let body = text.trim();
  if (body.startsWith('{') || body.startsWith('[')) {
    try {
      const flat: string[] = [];
      const walk = (obj: unknown, key: string): void => {
        if (typeof obj === 'number' || typeof obj === 'string') {
          if (key) flat.push(`${key}\t${obj}`);
        } else if (obj && typeof obj === 'object') {
          for (const [k, v] of Object.entries(obj)) walk(v, k); // leaf keys only
        }
      };
      walk(JSON.parse(body), '');
      body = flat.join('\n');
    } catch {
      // not JSON after all — parse as text
    }
  }

  let name: string | null = null;
  let wheelBsd: number | null = null;
  let lineIndex = -1;

  for (const rawLine of body.split(/\n+/)) {
    const line = rawLine.trim();
    if (!line) continue;
    lineIndex++;

    // Split label from value: prefer tab/multi-space, else split before the
    // first digit.
    let label: string;
    let valueText: string;
    const tabSplit = line.split(/\t+| {2,}/).filter(Boolean);
    if (tabSplit.length >= 2) {
      label = tabSplit[0];
      valueText = tabSplit.slice(1).join(' ');
    } else {
      const m = line.match(/^([^\d-]+)(.*)$/);
      if (!m || !m[2]) {
        // No number on this line — first such line is probably the bike name.
        if (!name && /[a-z]/i.test(line) && line.length < 80) name = line;
        continue;
      }
      label = m[1];
      valueText = m[2];
    }

    const key = normalize(label);
    if (!key) continue;

    if (key.includes('wheelsize') || key === 'wheels' || key.includes('wheeldiameter')) {
      for (const w of WHEEL_SIZES) {
        if (w.match.test(valueText)) {
          wheelBsd = w.bsd;
          break;
        }
      }
      continue;
    }

    if (DERIVED.some((d) => key === normalize(d) || key.startsWith(normalize(d)))) {
      noted.push(label.trim());
      continue;
    }

    const match = tryMatchLine(label, valueText);
    if (match) {
      if (seen.has(match.def.target)) continue; // first column wins on comparison grids
      seen.add(match.def.target);
      fields.push({
        label: label.trim(),
        value: match.value,
        target: match.def.target,
        apply: (p) => match.def.apply(p, match.value),
      });
    } else if (lineIndex === 0 && /[a-z]/i.test(line) && line.length < 80) {
      name = line; // header line — probably the bike name
    } else {
      unmatched.push(line.length > 60 ? `${line.slice(0, 60)}…` : line);
    }
  }

  let params = base;
  for (const f of fields) params = f.apply(params);
  if (wheelBsd !== null) {
    params = setWheels(params, wheelBsd);
    fields.push({
      label: 'Wheel size',
      value: wheelBsd,
      target: `Wheel BSD → ${wheelBsd}`,
      apply: (p) => setWheels(p, wheelBsd),
    });
  }
  if (name) params = { ...params, name };

  return { fields, noted, unmatched, params };
}
