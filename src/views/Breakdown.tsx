import { Fragment, useMemo, useState } from 'react';
import { CameraButton } from '../components/camera';
import { DurationInput, ScenesDialog, ShiftBadge } from '../components/scenes';
import { Empty, Gutter, ResizableTh, useColumnWidths, useConfirm, useMultiSelect, RatingBadge, Modal } from '../components/ui';
import { fmtSec, orderedScenes, sceneStats, sceneTitle } from '../model/cast';
import { makeScene, makeShot } from '../model/factory';
import { valueText } from '../model/exports';
import { assignScene, deleteShots, insertShotAfter, scheduleShots } from '../model/ops';
import type { TimeShift } from '../model/types';
import { dayTitle, shotBest, STATUS_LABEL, type ShotStatus } from '../model/schedule';
import { useDerived } from '../store/derived';
import { useStore } from '../store/store';
import { ShotPanel } from './ShotPanel';

const FILTERS: (ShotStatus | 'all')[] = ['all', 'todo', 'started', 'done', 'derushed', 'skipped'];

export function Breakdown({ onImport }: { onImport: () => void }) {
  const { p, N, takes, status, dayOf, scenes } = useDerived();
  const update = useStore((s) => s.update);
  const notify = useStore((s) => s.notify);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<ShotStatus | 'all'>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [cols, setCols] = useState(false);
  const [bulkMin, setBulkMin] = useState(false);
  const [scenesOpen, setScenesOpen] = useState<string | true | null>(null);
  const [byScene, setByScene] = useState(true);
  const { ask, node } = useConfirm();
  const panes = useColumnWidths('layout:breakdown', { panel: 420 });
  const stats = useMemo(() => sceneStats(p, status), [p, status]);
  const hasScenes = p.scenes.length > 0;

  const fields = p.fields.filter((f) => !f.hidden);
  const { widths, set } = useColumnWidths(p.id + ':breakdown', {
    scene: 64,
    label: 80,
    sec: 74,
    status: 120,
    takes: 76,
    min: 80,
    day: 140,
    ...Object.fromEntries(fields.map((f) => [f.id, f.type === 'longtext' ? 320 : f.type === 'list' ? 170 : 130])),
  });

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return p.shots.filter((s) => {
      if (filter !== 'all' && status.get(s.id) !== filter) return false;
      if (!needle) return true;
      const sc = s.sceneId ? scenes.get(s.sceneId) : undefined;
      return (s.label + ' ' + Object.values(s.values).map(valueText).join(' ') + ' ' + (sc ? sceneTitle(sc) : '')).toLowerCase().includes(needle);
    });
  }, [p.shots, q, filter, status, scenes]);
  const visibleIds = useMemo(() => visible.map((s) => s.id), [visible]);
  const ms = useMultiSelect(visibleIds);
  const timed = p.settings.planningMode === 'timed';
  const anchorId = open ?? ms.ordered[ms.ordered.length - 1];
  const anchor = anchorId ? p.shots.find((s) => s.id === anchorId) : undefined;
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: p.shots.length };
    for (const s of status.values()) c[s] = (c[s] ?? 0) + 1;
    return c;
  }, [p.shots.length, status]);
  const dayIndex = new Map(p.days.map((d, i) => [d.id, i]));

  if (!p.shots.length)
    return (
      <Empty>
        <h2>Pas encore de plans</h2>
        <p>Importe ta shotlist depuis un tableur : tu choisis à quelle propriété correspond chaque colonne.</p>
        <div className="row center">
          <button className="primary" onClick={onImport}>
            Importer une shotlist
          </button>
          <button
            onClick={() =>
              update((d) => {
                const s = makeShot('1');
                d.shots.push(s);
                setOpen(s.id);
              })
            }
          >
            Ajouter un plan à la main
          </button>
        </div>
      </Empty>
    );

  const bulk = (fn: Parameters<typeof update>[0], msg: string) => {
    update(fn);
    notify(msg);
  };

  return (
    <div className={open ? 'split with-panel' : 'split'} style={{ ['--wr' as string]: panes.widths.panel + 'px' }}>
      <section className="pane main-pane">
        <div className="toolbar">
          <input type="search" className="search" placeholder="Chercher un plan, un personnage, une réplique" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Chercher" />
          <div className="seg" role="group" aria-label="Filtrer par statut">
            {FILTERS.filter((f) => f !== 'derushed' || counts.derushed || filter === f).map((f) => (
              <button key={f} className={filter === f ? 'on' : ''} aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f === 'all' ? 'Tous' : STATUS_LABEL[f]} <span className="count">{counts[f] ?? 0}</span>
              </button>
            ))}
          </div>
          <span className="grow" />
          {hasScenes && (
            <label className="check">
              <input type="checkbox" checked={byScene} onChange={(e) => setByScene(e.target.checked)} /> Par scène
            </label>
          )}
          <button onClick={() => setScenesOpen(true)}>Scènes</button>
          <button onClick={() => setCols(true)}>Colonnes</button>
          <button onClick={onImport}>Importer une shotlist</button>
          <button
            onClick={() => {
              // After the shot open in the panel, else the last ticked one, else at the end.
              const after = open ?? ms.ordered[ms.ordered.length - 1] ?? null;
              update((d) => setOpen(insertShotAfter(d, after).id));
            }}
          >
            {anchor ? `Ajouter un plan après le ${anchor.label}` : 'Ajouter un plan'}
          </button>
        </div>

        {ms.count > 0 && (
          <div className="bulkbar" role="region" aria-label="Actions sur la sélection">
            <b>{ms.count} sélectionné{ms.count > 1 ? 's' : ''}</b>
            <button onClick={() => bulk((d) => d.shots.forEach((s) => ms.sel.has(s.id) && (s.done = true)), 'Marqués dans la boîte')}>Dans la boîte</button>
            <button onClick={() => bulk((d) => d.shots.forEach((s) => ms.sel.has(s.id) && (s.skipped = !s.skipped)), 'Statut abandonné inversé')}>
              Abandonner / réactiver
            </button>
            {timed && <button onClick={() => setBulkMin(true)}>Temps de tournage…</button>}
            <select
              aria-label="Scène de la sélection"
              value=""
              onChange={(e) => {
                const v = e.target.value;
                if (!v) return;
                if (v === '__new') {
                  const sc = makeScene(String(p.scenes.length + 1));
                  bulk((d) => {
                    d.scenes.push(sc);
                    assignScene(d, ms.ordered, sc.id);
                  }, `Scène ${sc.label} créée`);
                  setScenesOpen(sc.id);
                } else bulk((d) => assignScene(d, ms.ordered, v === '__none' ? null : v), v === '__none' ? 'Retirés de leur scène' : 'Scène mise à jour');
              }}
            >
              <option value="">Scène…</option>
              <option value="__new">Nouvelle scène avec la sélection</option>
              {orderedScenes(p).map((sc) => (
                <option key={sc.id} value={sc.id}>
                  Mettre dans la scène {sc.label}
                  {sc.title ? ` : ${sc.title}` : ''}
                </option>
              ))}
              <option value="__none">Retirer de la scène</option>
            </select>
            <select
              aria-label="Temporalité de la sélection"
              value=""
              onChange={(e) => {
                const v = e.target.value as TimeShift | 'none';
                if (!e.target.value) return;
                bulk((d) => d.shots.forEach((s) => ms.sel.has(s.id) && (s.timeShift = v === 'none' ? '' : v)), 'Temporalité mise à jour');
              }}
            >
              <option value="">Temporalité…</option>
              <option value="flashback">Flash-back</option>
              <option value="flashforward">Flash-forward</option>
              <option value="none">Temps de la scène</option>
            </select>
            <select
              aria-label="Ajouter au planning"
              value=""
              onChange={(e) => {
                const dayId = e.target.value;
                if (!dayId) return;
                bulk((d) => scheduleShots(d, dayId, ms.ordered), 'Ajoutés au planning');
              }}
            >
              <option value="">Ajouter au planning…</option>
              {p.days.map((d, i) => (
                <option key={d.id} value={d.id}>
                  {dayTitle(d, i)}
                </option>
              ))}
            </select>
            <button
              className="danger"
              onClick={() =>
                ask(`Supprimer ${ms.count} plan${ms.count > 1 ? 's' : ''} ?`, <p>Les plans sont retirés du découpage, du planning et des accessoires. Les prises restent dans le journal.</p>, () => {
                  update((d) => deleteShots(d, [...ms.sel]));
                  ms.clear();
                }, 'Supprimer', true)
              }
            >
              Supprimer
            </button>
            <button className="ghost" onClick={ms.clear}>
              Désélectionner
            </button>
          </div>
        )}

        <div className="table-wrap">
          <table className="grid">
            <thead>
              <tr>
                <th className="chk">
                  <input
                    type="checkbox"
                    aria-label="Tout sélectionner"
                    checked={visible.length > 0 && visible.every((s) => ms.sel.has(s.id))}
                    onChange={(e) => ms.setMany(visibleIds, e.target.checked)}
                  />
                </th>
                {(!byScene || !hasScenes) && (
                  <ResizableTh width={widths.scene} onResize={(w) => set('scene', w)}>
                    Scène
                  </ResizableTh>
                )}
                <ResizableTh width={widths.label} onResize={(w) => set('label', w)}>Plan</ResizableTh>
                <th className="roll-col" aria-label="Roll" />
                <ResizableTh width={widths.status} onResize={(w) => set('status', w)}>Statut</ResizableTh>
                <ResizableTh width={widths.sec} onResize={(w) => set('sec', w)}>Durée (s)</ResizableTh>
                <ResizableTh width={widths.takes} onResize={(w) => set('takes', w)}>Prises</ResizableTh>
                {timed && (
                  <ResizableTh width={widths.min} onResize={(w) => set('min', w)}>
                    Tournage
                  </ResizableTh>
                )}
                {fields.map((f) => (
                  <ResizableTh key={f.id} width={widths[f.id] ?? 140} onResize={(w) => set(f.id, w)}>
                    {f.name}
                  </ResizableTh>
                ))}
                <ResizableTh width={widths.day} onResize={(w) => set('day', w)}>Planning</ResizableTh>
              </tr>
            </thead>
            <tbody>
              {visible.map((s, i) => {
                const st = status.get(s.id)!;
                const nt = N.shotTakes[s.id]?.length ?? 0;
                const day = dayOf.get(s.id);
                const di = day ? dayIndex.get(day)! : -1;
                const sc = s.sceneId ? scenes.get(s.sceneId) : undefined;
                const newScene = byScene && hasScenes && (i === 0 || visible[i - 1].sceneId !== s.sceneId);
                const ss = stats.get(s.sceneId);
                return (
                  <Fragment key={s.id}>
                    {newScene && (
                      <tr className="scene-head">
                        <td colSpan={9 + fields.length}>
                          <div className="scene-head-in">
                            <b>{sceneTitle(sc)}</b>
                            {ss && (
                              <span className="muted">
                                {ss.shots} plan{ss.shots > 1 ? 's' : ''}, {fmtSec(ss.seconds)}
                                {ss.unknownSec ? ` (+${ss.unknownSec} sans durée)` : ''}, {ss.byStatus.done + ss.byStatus.derushed}/{ss.shots - ss.byStatus.skipped} dans la boîte
                              </span>
                            )}
                            {sc?.summary && <span className="muted scene-sum">{sc.summary}</span>}
                            {sc && (
                              <button className="small" onClick={() => setScenesOpen(sc.id)} aria-label={`Modifier la scène ${sc.label}`}>
                                Modifier
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  <tr className={`st-${st} ${open === s.id ? 'open' : ''} ${ms.sel.has(s.id) ? 'sel' : ''}`} onClick={() => setOpen(s.id)}>
                    <td className="chk" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={`Sélectionner le plan ${s.label}`}
                        checked={ms.sel.has(s.id)}
                        onChange={() => undefined}
                        onClick={(e) => ms.toggle(s.id, e.shiftKey)}
                      />
                    </td>
                    {(!byScene || !hasScenes) && <td className="sc-lbl">{sc?.label ?? <span className="muted">—</span>}</td>}
                    <td className="lbl">
                      <button className="link" aria-label={`Ouvrir le plan ${s.label}`}>
                        {s.label}
                      </button>
                      <ShiftBadge shift={s.timeShift} />
                    </td>
                    <td className="roll-col">
                      <CameraButton shotId={s.id} label={s.label} />
                    </td>
                    <td>
                      <span className={`status ${st}`}>{STATUS_LABEL[st]}</span>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <DurationInput
                        className="cell-input num"
                        label={`Durée du plan ${s.label}`}
                        value={s.screenSec}
                        onChange={(v) => update((d) => void (d.shots.find((x) => x.id === s.id)!.screenSec = v))}
                      />
                    </td>
                    <td>{nt > 0 && <RatingBadge rank={shotBest(s.id, N, takes)}>{nt}</RatingBadge>}</td>
                    {timed && <td className="num">{s.shootMin ?? <span className="muted">{p.settings.defaultShootMin}</span>} min</td>}
                    {fields.map((f) => (
                      <td key={f.id} className={f.type === 'longtext' ? 'long' : ''}>
                        <div className="clamp">{valueText(s.values[f.id])}</div>
                      </td>
                    ))}
                    <td>{day ? dayTitle(p.days[di], di) : <span className="muted">—</span>}</td>
                  </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          {!visible.length && <p className="muted pad">Aucun plan ne correspond.</p>}
        </div>
      </section>
      {open && p.shots.some((s) => s.id === open) && (
        <>
          <Gutter side="right" label="Largeur de la fiche du plan" width={panes.widths.panel} onResize={(w) => panes.set('panel', w)} onReset={() => panes.reset('panel')} min={300} keepMain={360} />
          <ShotPanel shotId={open} onClose={() => setOpen(null)} onOpen={setOpen} />
        </>
      )}
      {cols && (
        <Modal title="Colonnes affichées" onClose={() => setCols(false)} actions={<button onClick={() => setCols(false)}>Fermer</button>}>
          <p className="note">Les propriétés masquées restent visibles et modifiables dans la fiche du plan. Glisse le bord d’un en-tête pour changer la largeur d’une colonne.</p>
          <div className="checks">
            {p.fields.map((f) => (
              <label key={f.id} className="check">
                <input type="checkbox" checked={!f.hidden} onChange={(e) => update((d) => void (d.fields.find((x) => x.id === f.id)!.hidden = !e.target.checked), { undo: false })} />
                {f.name}
              </label>
            ))}
          </div>
        </Modal>
      )}
      {scenesOpen && <ScenesDialog focus={scenesOpen === true ? undefined : scenesOpen} onClose={() => setScenesOpen(null)} />}
      {bulkMin && <BulkMinutes count={ms.count} onClose={() => setBulkMin(false)} onApply={(v) => bulk((d) => d.shots.forEach((s) => ms.sel.has(s.id) && (s.shootMin = v)), 'Temps de tournage mis à jour')} />}
      {node}
    </div>
  );
}

export function BulkMinutes({ count, onClose, onApply }: { count: number; onClose: () => void; onApply: (v: number | null) => void }) {
  const [v, setV] = useState('');
  const apply = (val: number | null) => {
    onApply(val);
    onClose();
  };
  return (
    <Modal
      title="Temps de tournage estimé"
      onClose={onClose}
      actions={
        <>
          <button onClick={() => apply(null)}>Revenir à la valeur par défaut</button>
          <button className="primary" onClick={() => apply(Math.max(0, Number(v) || 0))} disabled={v.trim() === ''}>
            Appliquer
          </button>
        </>
      }
    >
      <p>
        Temps pour installer et tourner {count > 1 ? `chacun des ${count} plans sélectionnés` : 'ce plan'}, en minutes :
      </p>
      <input
        className="big"
        autoFocus
        inputMode="numeric"
        aria-label="Minutes"
        value={v}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && v.trim() && apply(Math.max(0, Number(v) || 0))}
      />
      <div className="row">
        {[5, 10, 15, 20, 30, 45, 60].map((m) => (
          <button key={m} className="chip" onClick={() => apply(m)}>
            {m} min
          </button>
        ))}
      </div>
    </Modal>
  );
}
