import { useMemo } from 'react';
import { castLinks, type CastLinks } from '../model/cast';
import { computeNumbering, type Numbering } from '../model/numbering';
import { scheduledDay, shotStatus, takeMap, type ShotStatus } from '../model/schedule';
import { rushIndex, type RushIndex } from '../model/rush';
import type { Project, Scene, Shot, TakeEvent } from '../model/types';
import { useProject } from './store';

export interface Derived {
  N: Numbering;
  takes: Map<string, TakeEvent>;
  shots: Map<string, Shot>;
  scenes: Map<string, Scene>;
  status: Map<string, ShotStatus>;
  dayOf: Map<string, string>;
  cast: CastLinks;
  /** Real file names and takes already checked in Dérushage. */
  rush: RushIndex;
}

export function derive(p: Project): Derived {
  const N = computeNumbering(p);
  const rush = rushIndex(p);
  const shots = new Map(p.shots.map((s) => [s.id, s]));
  const status = new Map(p.shots.map((s) => [s.id, shotStatus(s, N, rush.takes)]));
  return {
    N,
    takes: takeMap(p),
    shots,
    scenes: new Map(p.scenes.map((s) => [s.id, s])),
    status,
    dayOf: scheduledDay(p.days),
    cast: castLinks(p),
    rush,
  };
}

export function useDerived(): Derived & { p: Project } {
  const p = useProject();
  const d = useMemo(() => derive(p), [p]);
  return { ...d, p };
}
