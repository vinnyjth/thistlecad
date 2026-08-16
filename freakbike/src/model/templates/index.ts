/**
 * Starter templates.
 *
 * A blank canvas is a poor way to begin an alt bike: the interesting part is
 * the deviation from a known shape, not the first twenty tubes. v1 ships the
 * tall bike, plus an empty sketch for anyone who wants to start clean.
 */

import { emptySketch, type Archetype, type Sketch } from '../doc';
import { tallbikeTemplate } from './tallbike';

export interface TemplateDef {
  id: string;
  name: string;
  archetype: Archetype;
  blurb: string;
  build: (id: string, createdAt: number) => Sketch;
}

export const TEMPLATES: TemplateDef[] = [
  {
    id: 'tallbike',
    name: 'Tall bike',
    archetype: 'tallbike',
    blurb: 'Two 26" frames stacked, jackshaft drive, saddle 1.6 m up.',
    build: (id, createdAt) => ({ ...tallbikeTemplate(id, createdAt) }),
  },
  {
    id: 'blank',
    name: 'Blank',
    archetype: 'blank',
    blurb: 'Just a bottom bracket at the origin. Draw from there.',
    build: (id, createdAt) => ({
      ...emptySketch(id, 'Untitled bike'),
      createdAt,
      updatedAt: createdAt,
    }),
  },
];

export const templateById = (id: string): TemplateDef | undefined =>
  TEMPLATES.find((t) => t.id === id);

export { tallbikeTemplate };
