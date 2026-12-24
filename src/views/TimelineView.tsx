import { useEffect, useMemo, useRef, useState } from 'react';
import { CameraButton } from '../components/camera';
import { KeyProps } from '../components/keyprops';
import { DurationInput, SHIFT_LABEL } from '../components/scenes';
import { Empty } from '../components/ui';
import { fmtSec, orderedScenes, sceneTitle } from '../model/cast';
import { valueText } from '../model/exports';
import { dayTitle, STATUS_LABEL, type ShotStatus } from '../model/schedule';
import { layoutTimeline, UNKNOWN_SEC } from '../model/timeline';
import { useDerived } from '../store/derived';
import { useStore } from '../store/store';

type Mode = 'status' | 'scene' | 'day';
const PALETTE = ['#4C78C8', '#D9822B', '#3E9E6E', '#B9558C', '#7D6BC9', '#C7A22B', '#3A9BB0', '#C0504D'];
const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800];

export function TimelineView() {
  const { p, status, scenes, cast, dayOf } = useDerived();
  const update = useStore((s) => s.update);
  const [mode, setMode] = useState<Mode>('status');
  const [zoom, setZoom] = useState<number | null>(null);
  const [focusChar, setFocusChar] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1000);
  const tl = useMemo(() => layoutTimeline(p, status), [p, status]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  if (!p.shots.length)
    return (
      <Empty>
        <h2>Frise du film</h2>
        <p>Importe ta shotlist pour voir le film à l’échelle de la durée de chaque plan.</p>
      </Empty>
    );

  const fit = Math.max(2, Math.min(80, (width - 32) / Math.max(1, tl.total)));
  const pxs = zoom ?? fit;
  const step = STEPS.find((s) => s * pxs >= 64) ?? 3600;
  const ticks = Array.from({ length: Math.floor(tl.total / step) + 1 }, (_, i) => i * step);
  const sceneIndex = new Map(orderedScenes(p).map((s, i) => [s.id, i]));
  const dayIndex = new Map(p.days.map((d, i) => [d.id, i]));
  const pct = (s: number) => (tl.total ? Math.round((100 * s) / tl.total) : 0);
  const color = (shotId: string, sceneId: string | null): { cls: string; bg?: string } => {
    if (mode === 'status') return { cls: 'st-' + (status.get(shotId) ?? 'todo') };
    if (mode === 'scene') return sceneId ? { cls: 'pal', bg: PALETTE[sceneIndex.get(sceneId)! % PALETTE.length] } : { cls: 'none' };
    const d = dayOf.get(shotId);
    return d ? { cls: 'pal', bg: PALETTE[dayIndex.get(d)! % PALETTE.length] } : { cls: 'none' };
  };
  const shownStatuses: ShotStatus[] = [...(tl.byStatus.derushed ? (['derushed'] as const) : []), 'done', 'started', 'todo'];
  const sel = selected ? tl.shots.find((x) => x.shot.id === selected) : undefined;
  const selIdx = sel ? tl.shots.indexOf(sel) : -1;
  const desc = p.fields.find((f) => f.role === 'description');

  return (
    <div className="pane main-pane timeline-view">
      <section className="tl-summary" aria-label="Avancement du film">
        <div className="tl-progress" role="img" aria-label={`Dans la boîte ${pct(tl.byStatus.done + tl.byStatus.derushed)} %`}>
          {shownStatuses.map((s) => (
            <span key={s} className={`st-${s}`} style={{ width: `${pct(tl.byStatus[s])}%` }} />
          ))}
        </div>
        <div className="tl-stats">
          <span>
            <b>Durée estimée {fmtSec(tl.total)}</b>
          </span>
          {shownStatuses.map((s) => (
            <span key={s} data-testid={`tl-${s}`}>
              <i className={`sw st-${s}`} /> {STATUS_LABEL[s]} {fmtSec(tl.byStatus[s])} ({pct(tl.byStatus[s])} %)
            </span>
          ))}
          {tl.unknown > 0 && (
            <span className="muted">
              {tl.unknown} plan{tl.unknown > 1 ? 's' : ''} sans durée, compté{tl.unknown > 1 ? 's' : ''} {UNKNOWN_SEC} s (hachurés)
            </span>
          )}
          {tl.skipped > 0 && (
            <span className="muted">
              {tl.skipped} abandonné{tl.skipped > 1 ? 's' : ''}, hors frise
            </span>
          )}
        </div>
      </section>

      <div className="toolbar wrap">
        <div className="seg" role="group" aria-label="Couleurs">
          {(
            [
              ['status', 'Statut'],
              ['scene', 'Scène'],
              ['day', 'Journée'],
            ] as [Mode, string][]
          ).map(([m, l]) => (
            <button key={m} className={mode === m ? 'on' : ''} aria-pressed={mode === m} onClick={() => setMode(m)}>
              {l}
            </button>
          ))}
        </div>
        <label className="inline-fld">
          Zoom
          <input type="range" aria-label="Zoom" min={2} max={80} step={1} value={Math.round(pxs)} onChange={(e) => setZoom(Number(e.target.value))} />
        </label>
        <button onClick={() => setZoom(null)} disabled={zoom === null}>
          Tout voir
        </button>
        {p.characters.length > 0 && (
          <label className="inline-fld">
            Mettre en évidence
            <select aria-label="Mettre en évidence un personnage" value={focusChar} onChange={(e) => setFocusChar(e.target.value)}>
              <option value="">aucun personnage</option>
              {p.characters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.actor ? ` (${c.actor})` : ''}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="tl-scroll" ref={wrap}>
        <div className="tl-canvas" style={{ width: tl.total * pxs + 32 }}>
          <div className="tl-ruler" aria-hidden="true">
            {ticks.map((t) => (
              <span key={t} className="tick" style={{ left: 16 + t * pxs }}>
                {fmtSec(t)}
              </span>
            ))}
          </div>
          <div className="tl-scenes">
            {tl.scenes.map((r, i) => {
              const sc = r.sceneId ? scenes.get(r.sceneId) : undefined;
              const c = mode === 'scene' && r.sceneId ? PALETTE[sceneIndex.get(r.sceneId)! % PALETTE.length] : undefined;
              return (
                <div
                  key={i}
                  className={`tl-scene ${sc ? '' : 'none'}`}
                  style={{ left: 16 + r.start * pxs, width: Math.max(1, (r.end - r.start) * pxs), borderColor: c }}
                  title={sc ? sceneTitle(sc) + (sc.summary ? '\n' + sc.summary : '') : 'Sans scène'}
                >
                  {sc ? `Sc. ${sc.label}${sc.title ? ' ' + sc.title : ''}${r.continued ? ' (suite)' : ''}` : 'Sans scène'}
                </div>
              );
            })}
          </div>
          <div className="tl-shots" role="list" aria-label="Plans du film">
            {tl.shots.map(({ shot: s, start, dur, estimated }) => {
              const { cls, bg } = color(s.id, s.sceneId);
              const dim = focusChar && !(cast.byShot.get(s.id) ?? []).includes(focusChar);
              const w = Math.max(2, dur * pxs - 1);
              return (
                <button
                  key={s.id}
                  role="listitem"
                  className={`tl-shot ${cls} ${estimated ? 'est' : ''} ${s.timeShift ? 'shift-' + s.timeShift : ''} ${dim ? 'dim' : ''} ${selected === s.id ? 'sel' : ''}`}
                  style={{ left: 16 + start * pxs, width: w, backgroundColor: bg }}
                  aria-label={`Plan ${s.label}, ${fmtSec(dur)}${estimated ? ' estimée' : ''}, ${STATUS_LABEL[status.get(s.id)!]}${s.timeShift ? ', ' + SHIFT_LABEL[s.timeShift] : ''}`}
                  onClick={() => setSelected(s.id === selected ? null : s.id)}
                >
                  {w > 22 && <span>{s.label}</span>}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {mode !== 'status' && (
        <div className="tl-legend">
          {mode === 'scene'
            ? orderedScenes(p).map((sc, i) => (
                <span key={sc.id}>
                  <i className="sw" style={{ background: PALETTE[i % PALETTE.length] }} /> Sc. {sc.label}
                  {sc.title ? ' ' + sc.title : ''}
                </span>
              ))
            : p.days.map((d, i) => (
                <span key={d.id}>
                  <i className="sw" style={{ background: PALETTE[i % PALETTE.length] }} /> {dayTitle(d, i)}
                </span>
              ))}
          <span>
            <i className="sw none" /> {mode === 'scene' ? 'sans scène' : 'pas planifié'}
          </span>
        </div>
      )}

      {sel && (
        <section className="tl-detail" aria-label={`Plan ${sel.shot.label} sur la frise`}>
          <div className="row">
            <button onClick={() => setSelected(tl.shots[selIdx - 1]?.shot.id ?? null)} disabled={selIdx <= 0} aria-label="Plan précédent">
              ‹
            </button>
            <b className="tl-detail-n">Plan {sel.shot.label}</b>
            <button onClick={() => setSelected(tl.shots[selIdx + 1]?.shot.id ?? null)} disabled={selIdx >= tl.shots.length - 1} aria-label="Plan suivant">
              ›
            </button>
            <span className={`status ${status.get(sel.shot.id)}`}>{STATUS_LABEL[status.get(sel.shot.id)!]}</span>
            <span className="muted">
              {fmtSec(sel.start)} → {fmtSec(sel.start + sel.dur)}
              {sel.shot.sceneId && ` · ${sceneTitle(scenes.get(sel.shot.sceneId))}`}
            </span>
            <span className="grow" />
            <label className="inline-fld">
              Durée
 <DurationInput key={sel.shot.id} label="Durée du plan sélectionné" value={sel.shot.screenSec} onChange={(v) => update((d) => void (d.shots.find((x) => x.id === sel.shot.id)!.screenSec = v))} />
            </label>
            <CameraButton shotId={sel.shot.id} label={sel.shot.label} />
            <label className="check">
              <input type="checkbox" checked={sel.shot.done} onChange={(e) => update((d) => void (d.shots.find((x) => x.id === sel.shot.id)!.done = e.target.checked))} /> Dans la boîte
            </label>
          </div>
          {desc && valueText(sel.shot.values[desc.id]) && <p>{valueText(sel.shot.values[desc.id])}</p>}
          <KeyProps shot={sel.shot} labelled />
          {(cast.byShot.get(sel.shot.id)?.length ?? 0) > 0 && (
            <p className="muted small-txt">
              {cast.byShot
                .get(sel.shot.id)!
                .map((id) => p.characters.find((c) => c.id === id)!.name)
                .join(', ')}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
