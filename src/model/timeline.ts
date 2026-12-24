import type { ShotStatus } from './schedule';
import type { Project, Shot } from './types';

/** Duration given on the timeline to shots whose screen time is unknown. */
export const UNKNOWN_SEC = 3;

export interface TimelineShot {
  shot: Shot;
  start: number;
  dur: number;
  /** True when the duration is a placeholder (screenSec unknown). */
  estimated: boolean;
}

export interface TimelineScene {
  sceneId: string | null;
  start: number;
  end: number;
  /** A scene can appear in several runs if its shots are not contiguous. */
  continued: boolean;
}

export interface Timeline {
  shots: TimelineShot[];
  scenes: TimelineScene[];
  total: number;
  /** Seconds per status. */
  byStatus: Record<ShotStatus, number>;
  unknown: number;
  skipped: number;
}

/** The film laid end to end in fiction order. Dropped shots are left out. */
export function layoutTimeline(p: Pick<Project, 'shots'>, status: Map<string, ShotStatus>, unknownSec = UNKNOWN_SEC): Timeline {
  const out: Timeline = { shots: [], scenes: [], total: 0, byStatus: { todo: 0, started: 0, done: 0, derushed: 0, skipped: 0 }, unknown: 0, skipped: 0 };
  const seen = new Set<string | null>();
  let t = 0;
  for (const s of p.shots) {
    if (s.skipped) {
      out.skipped++;
      continue;
    }
    const estimated = s.screenSec == null;
    const dur = estimated ? unknownSec : Math.max(0, s.screenSec!);
    if (estimated) out.unknown++;
    out.shots.push({ shot: s, start: t, dur, estimated });
    out.byStatus[status.get(s.id) ?? 'todo'] += dur;
    const last = out.scenes[out.scenes.length - 1];
    if (last && last.sceneId === s.sceneId) last.end = t + dur;
    else {
      out.scenes.push({ sceneId: s.sceneId, start: t, end: t + dur, continued: seen.has(s.sceneId) });
      seen.add(s.sceneId);
    }
    t += dur;
  }
  out.total = t;
  return out;
}
