import { useMemo } from 'react';
import { computeNumbering, type Numbering } from '../model/numbering';
import { scheduledDay, shotStatus, takeMap, type ShotStatus } from '../model/schedule';
import type { Project, Shot, TakeEvent } from '../model/types';
import { useProject } from './store';

export interface Derived {
  N: Numbering;
  takes: Map<string, TakeEvent>;
  shots: Map<string, Shot>;
  status: Map<string, ShotStatus>;
  dayOf: Map<string, string>;
}

export function derive(p: Project): Derived {
  const N = computeNumbering(p);
  const shots = new Map(p.shots.map((s) => [s.id, s]));
  const status = new Map(p.shots.map((s) => [s.id, shotStatus(s, N)]));
  return { N, takes: takeMap(p), shots, status, dayOf: scheduledDay(p.days) };
}

export function useDerived(): Derived & { p: Project } {
  const p = useProject();
  const d = useMemo(() => derive(p), [p]);
  return { ...d, p };
}
