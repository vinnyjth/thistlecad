#!/usr/bin/env node
// Slim the BikeCAD dropout library (github.com/vinnyjth/dropout-library,
// extracted from BikeCAD and used with permission) into the catalog
// ThistleCAD ships: src/data/bikecad-dropouts.json.
//
//   node scripts/build-bikecad-dropouts.mjs <path to dropout-library checkout>

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const libDir = process.argv[2];
if (!libDir) {
  console.error('usage: build-bikecad-dropouts.mjs <dropout-library dir>');
  process.exit(1);
}

const src = JSON.parse(readFileSync(join(libDir, 'dropouts.json'), 'utf8'));
const pt = (p) => (p ? [p.x, p.y] : undefined);
const d = (g) => g?.d;

const dropouts = src.dropouts.map((e) => {
  const g = e.geometry;
  const out = {
    key: e.key,
    name: e.name,
    area: g.area.d,
    areaNondrive: d(g.area_nondrive),
    insert: d(g.insert_area),
    insertNondrive: d(g.insert_area_nondrive),
    bolt: d(g.bolt_area),
    detail: d(g.detail),
    cs: pt(e.stay_ends?.chainstay_end),
    ss: pt(e.stay_ends?.seatstay_end),
    slotAngle: e.slot_angle_deg,
    flags: Object.keys(e.flags).filter((k) => e.flags[k]),
  };
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
});

const here = dirname(fileURLToPath(import.meta.url));
const dest = join(here, '..', 'src', 'data', 'bikecad-dropouts.json');
mkdirSync(dirname(dest), { recursive: true });
writeFileSync(dest, JSON.stringify(dropouts));
console.log(`wrote ${dropouts.length} dropouts → ${dest}`);
