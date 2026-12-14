import { makeDevice, makeProject } from '../model/factory';
import { applyImport, guessMapping } from '../model/importer';
import { addBlock, addDay, scheduleShots } from '../model/ops';
import { extractProps } from '../model/props';
import type { Project } from '../model/types';
import { shotListSheet } from './demo-data';

/** A small made-up project to discover the app. */
export function demoProject(): Project {
  const sheet = shotListSheet();
  const base = makeProject('Exemple : Les clés');
  const { project: p } = applyImport(base, sheet, 0, guessMapping(sheet, 0, []));
  const son = makeDevice('Son', { prefix: 'ZOOM', ext: '.WAV' });
  p.devices.push(son);
  p.settings.rolling[son.id] = true;
  p.crew = ['Alix', 'Sam', 'Noé'];
  p.props = extractProps(p).props;
  const today = new Date();
  today.setDate(today.getDate() + 7);
  const d1 = p.days[0];
  d1.date = today.toISOString().slice(0, 10);
  d1.label = 'Cuisine';
  const d2 = addDay(p, { label: 'Salon' });
  const byLabel = (l: string) => p.shots.find((s) => s.label === l)!.id;
  scheduleShots(p, d1.id, [byLabel('1'), byLabel('5'), byLabel('2')]);
  addBlock(p, d1.id, 'Changement de décor', 30);
  scheduleShots(p, d2.id, [byLabel('3'), byLabel('4.a')]);
  return p;
}
