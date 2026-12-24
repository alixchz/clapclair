import { useEffect, useState } from 'react';
import { hereNow } from '../model/ops';
import { dayProgress, fmtDuration, fmtMin, nowInDay, type DayTiming, type Progress } from '../model/schedule';
import type { ShootDay } from '../model/types';
import { useDerived } from '../store/derived';
import { useStore } from '../store/store';

/** Current time, refreshed often enough for a line that moves by the minute. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** Where the clock stands in a day being shot today, or null (other day, or planning without times). */
export function useDayNow(day: ShootDay | undefined, tm: DayTiming | null): (Progress & { now: number }) | null {
  const { p, status } = useDerived();
  const date = useNow();
  if (!day || !tm?.items.length || p.settings.planningMode !== 'timed') return null;
  const now = nowInDay(day, tm, date);
  if (now === null) return null;
  return { now, ...dayProgress(tm, now, (id) => ['done', 'derushed', 'skipped'].includes(status.get(id) ?? '')) };
}

/** A few minutes either way is on time. */
const TOLERANCE = 5;

/** Coloured line marking the current time; `frac` places it inside the row it is drawn in. */
export function NowLine({ at, frac, short }: { at: Progress & { now: number }; frac?: number; short?: boolean }) {
  const cls = at.late > TOLERANCE ? 'late' : at.late < -TOLERANCE ? 'ahead' : '';
  const txt = at.late > TOLERANCE ? `${fmtDuration(at.late)} de retard, fin vers ${fmtMin(at.end)}` : at.late < -TOLERANCE ? `${fmtDuration(-at.late)} d’avance, fin vers ${fmtMin(at.end)}` : 'à l’heure';
  return (
    <div className={`now-line ${cls} ${frac === undefined ? 'between' : ''}`} style={frac === undefined ? undefined : { top: `${Math.round(frac * 100)}%` }} role="note" aria-label={`Maintenant ${fmtMin(at.now)}, ${txt}`}>
      <span>
        <b>{fmtMin(at.now)}</b> {short ? txt.split(',')[0] : txt}
      </span>
    </div>
  );
}

export function useHereNow(day: ShootDay | undefined, at: { now: number } | null) {
  const update = useStore((s) => s.update);
  const notify = useStore((s) => s.notify);
  return (itemId: string, tm: DayTiming) => {
    if (!day || !at) return;
    const ti = tm.items.find((x) => x.item.id === itemId);
    if (!ti) return;
    update((d) => hereNow(d, day.id, itemId, at.now));
    const by = at.now - ti.start;
    notify(by === 0 ? 'Pile à l’heure' : `La suite est ${by > 0 ? 'retardée' : 'avancée'} de ${fmtDuration(Math.abs(by))}`);
  };
}

/** How far the day drifted from the plan, and a way back. */
export function ShiftNote({ day, tm }: { day: ShootDay; tm: DayTiming }) {
  const update = useStore((s) => s.update);
  if (!Object.keys(day.real).some((id) => day.items.some((i) => i.id === id))) return null;
  return (
    <span className="shift-note">
      {tm.shift ? `Horaires recalés : ${tm.shift > 0 ? '+' : '−'}${fmtDuration(Math.abs(tm.shift))}` : 'Horaires recalés'}{' '}
      <button className="ghost small" onClick={() => update((d) => void (d.days.find((x) => x.id === day.id)!.real = {}))}>
        Revenir au plan
      </button>
    </span>
  );
}
