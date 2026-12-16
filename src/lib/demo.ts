import { extractCharacters } from '../model/cast';
import { makeCostume, makeDevice, makeProject } from '../model/factory';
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
  // Scenes come from the "Séquence" column; give them a heading.
  const sc = (l: string) => p.scenes.find((x) => x.label === l)!;
  Object.assign(sc('1'), { title: 'Le retour', intExt: 'INT', location: 'Cuisine', time: 'Jour' });
  Object.assign(sc('2'), { title: 'L’apéritif', intExt: 'INT', location: 'Salon', time: 'Soir' });
  Object.assign(sc('3'), { title: 'Les clés', intExt: 'INT', location: 'Cuisine', time: 'Nuit' });
  p.shots.find((s) => s.label === '4.b')!.timeShift = 'flashback';
  p.characters = extractCharacters(p).characters;
  const lea = p.characters.find((c) => c.name === 'Léa')!;
  const tom = p.characters.find((c) => c.name === 'Tom')!;
  lea.actor = 'Camille R.';
  tom.actor = 'Hugo B.';
  lea.costumes.push(makeCostume('Manteau rouge', { sceneIds: [sc('1').id, sc('2').id], status: 'found' }));
  tom.costumes.push(makeCostume('Chemise blanche', { sceneIds: [sc('1').id, sc('2').id] }));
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
