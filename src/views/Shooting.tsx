import { useMemo, useState, type DragEvent } from 'react';
import { NowLine, useDayNow, useHereNow } from '../components/now';
import { KeyProps } from '../components/keyprops';
import { keyFields } from '../model/keyfields';
import { DeviceBar } from '../components/devices';
import { Journal, TakeEditor, TakeLine } from '../components/takes';
import { Empty, Gutter, Modal, useColumnWidths, useKey } from '../components/ui';
import { valueText } from '../model/exports';
import { launchTake, moveItem } from '../model/ops';
import { timestampName } from '../model/numbering';
import { PROP_STATUS_LABEL } from '../model/props';
import { dayTiming, dayTitle, fmtMin, isWrapped, STATUS_LABEL } from '../model/schedule';
import type { Rating } from '../model/types';
import { useDerived } from '../store/derived';
import { DurationInput, SHIFT_LABEL } from '../components/scenes';
import { sceneTitle, shotLocation } from '../model/cast';
import { useStore } from '../store/store';

import { ALL_SHOTS as ALL } from '../components/camera';

export function Shooting() {
  const { p, N, shots, status, takes, scenes, cast } = useDerived();
  const update = useStore((s) => s.update);
  const notify = useStore((s) => s.notify);
  const [pane, setPane] = useState<'list' | 'shot' | 'journal'>('shot');
  const [openTake, setOpenTake] = useState<string | null>(null);
  const timed = p.settings.planningMode === 'timed';
  // Pane widths are a preference of this device, shared by all shoots.
  const panes = useColumnWidths('layout:shooting', { list: 280, journal: 340 });

  // Day followed: the saved one, else the first day that still has shots to do.
  const dayId = useMemo(() => {
    const saved = p.settings.currentDayId;
    if (saved === ALL || p.days.some((d) => d.id === saved)) return saved!;
    const firstTodo = p.days.find((d) => d.items.some((i) => i.kind === 'shot' && ['todo', 'started'].includes(status.get(i.shotId)!)));
    return firstTodo?.id ?? (p.days.find((d) => d.items.length)?.id || ALL);
  }, [p.settings.currentDayId, p.days, status]);
  const day = p.days.find((d) => d.id === dayId);

  // Device-level preference: hide shots already in the can or dropped.
  const [hideDone, setHideDone] = useState(() => {
    try {
      return localStorage.getItem('clapclair:shoot-hide-done') === '1';
    } catch {
      return false;
    }
  });
  const toggleHide = (on: boolean) => {
    setHideDone(on);
    try {
      localStorage.setItem('clapclair:shoot-hide-done', on ? '1' : '0');
    } catch {
      /* private mode */
    }
  };
  const planned = useMemo(() => {
    if (!day) return p.shots.filter((s) => !s.skipped).map((s) => ({ shot: s, start: null as number | null, itemId: null as string | null, index: -1 }));
    const tm = dayTiming(day, shots, p.settings.defaultShootMin);
    return tm.items.flatMap((ti, index) =>
      ti.item.kind === 'shot' && shots.get(ti.item.shotId) ? [{ shot: shots.get(ti.item.shotId)!, start: ti.start as number | null, itemId: ti.item.id as string | null, index }] : [],
    );
  }, [day, p.shots, shots, p.settings.defaultShootMin]);
  const tm = useMemo(() => (day ? dayTiming(day, shots, p.settings.defaultShootMin) : null), [day, shots, p.settings.defaultShootMin]);
  const at = useDayNow(day, tm);
  const here = useHereNow(day, at);
  // Drag and drop changes the shooting order of the followed day.
  const [drag, setDrag] = useState<{ from: string; over: number | null } | null>(null);
  const dropAt = (e: DragEvent, index: number) => {
    e.preventDefault();
    if (day && drag) update((d) => moveItem(d, drag.from, day.id, index));
    setDrag(null);
  };

  const isOver = (id: string) => isWrapped(status.get(id)) || status.get(id) === 'skipped';
  const currentId =
    p.settings.currentShotId && shots.has(p.settings.currentShotId)
      ? p.settings.currentShotId
      : (planned.find((x) => !isOver(x.shot.id)) ?? planned[0])?.shot.id;
  // The current shot stays listed even when it is done, so the view never jumps.
  const list = hideDone ? planned.filter((x) => !isOver(x.shot.id) || x.shot.id === currentId) : planned;
  const hidden = planned.length - list.length;
  const shot = currentId ? shots.get(currentId) : undefined;
  const idx = list.findIndex((x) => x.shot.id === currentId);
  const setCurrent = (id: string) => update((d) => void (d.settings.currentShotId = id), { undo: false });
  const takeIds = currentId ? N.shotTakes[currentId] ?? [] : [];
  const last = takeIds[takeIds.length - 1];

  const launch = () => {
    if (!shot) return notify('Choisis d’abord un plan');
    if (!p.devices.some((d) => p.settings.rolling[d.id])) return notify('Aucun appareil ne tourne : active-en un');
    // File names are those announced on the device cards right now.
    const t = Date.now();
    const names = p.devices.filter((d) => p.settings.rolling[d.id]).map((d) => (d.naming === 'timestamp' ? timestampName(d, t) : N.next[d.id].name));
    update((d) => {
      d.settings.currentShotId = shot.id;
      launchTake(d, [shot.id], t);
    });
    notify(`Prise ${takeIds.length + 1} : ${names.join(', ')}`);
  };
  const doneNext = () => {
    if (!shot) return;
    const pIdx = planned.findIndex((x) => x.shot.id === shot.id);
    const after = planned.slice(pIdx + 1).find((x) => !isOver(x.shot.id)) ?? planned.find((x, i) => i !== pIdx && !isOver(x.shot.id));
    update((d) => {
      d.shots.find((s) => s.id === shot.id)!.done = true;
      d.settings.currentShotId = after?.shot.id ?? shot.id;
    });
    notify(`Plan ${shot.label} dans la boîte` + (after ? `, suivant : ${after.shot.label}` : ''));
  };

  useKey((e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'n' || e.key === 'N') {
      e.preventDefault();
      launch();
    } else if (['1', '2', '3'].includes(e.key) && last) {
      const r = (['ng', 'ok', 'tb'] as Rating[])[Number(e.key) - 1];
      update((d) => {
        const t = d.events.find((x) => x.id === last);
        if (t?.k === 'take') t.r = t.r === r ? null : r;
      });
    } else if (e.key === 'd' || e.key === 'D') doneNext();
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && list.length) {
      e.preventDefault();
      const j = Math.max(0, Math.min(list.length - 1, idx + (e.key === 'ArrowDown' ? 1 : -1)));
      setCurrent(list[j].shot.id);
    }
  });

  const roleField = (role: string) => p.fields.find((f) => f.role === role);
  const desc = roleField('description');
  const dial = roleField('dialogue');
  const chips = [shot ? shotLocation(shot, p) : ''].filter(Boolean);
  const keyIds = new Set(keyFields(p).map((f) => f.id));
  const scene = shot?.sceneId ? scenes.get(shot.sceneId) : undefined;
  const castHere = shot ? (cast.byShot.get(shot.id) ?? []).map((id) => p.characters.find((c) => c.id === id)!) : [];
  const others = p.fields.filter((f) => (!f.role || f.role === 'notes' || f.role === 'shotSize') && !keyIds.has(f.id));
  const shotProps = shot ? p.props.filter((x) => x.shotIds.includes(shot.id)) : [];

  return (
    <div className="shooting" data-pane={pane}>
      <DeviceBar />
      <div className="seg only-narrow sub-tabs" role="tablist" aria-label="Panneau">
        <button role="tab" aria-selected={pane === 'list'} className={pane === 'list' ? 'on' : ''} onClick={() => setPane('list')}>
          Plans
        </button>
        <button role="tab" aria-selected={pane === 'shot'} className={pane === 'shot' ? 'on' : ''} onClick={() => setPane('shot')}>
          Plan
        </button>
        <button role="tab" aria-selected={pane === 'journal'} className={pane === 'journal' ? 'on' : ''} onClick={() => setPane('journal')}>
          Journal
        </button>
      </div>
      <div className="shoot-body" style={{ ['--wl' as string]: panes.widths.list + 'px', ['--wr' as string]: panes.widths.journal + 'px' }}>
        <section className="pane shoot-list" aria-label="Plans à tourner">
          <div className="pane-head">
            <select aria-label="Journée suivie" value={dayId} onChange={(e) => update((d) => void ((d.settings.currentDayId = e.target.value), (d.settings.currentShotId = null)), { undo: false })}>
              {p.days.map((d, i) => (
                <option key={d.id} value={d.id}>
                  {dayTitle(d, i)}
                </option>
              ))}
              <option value={ALL}>Tous les plans, ordre du film</option>
            </select>
            <label className="check small-txt">
              <input type="checkbox" checked={hideDone} onChange={(e) => toggleHide(e.target.checked)} /> Masquer ce qui est dans la boîte
              {hideDone && hidden > 0 && <span className="muted"> ({hidden})</span>}
            </label>
          </div>
          {day && list.length > 1 && <p className="note drag-hint">Glisse un plan pour changer l’ordre de tournage.</p>}
          <ol className="slist">
            {!list.length && <li className="muted pad">{day ? 'Aucun plan dans cette journée : place-les dans Planning.' : 'Aucun plan.'}</li>}
            {hideDone && planned.length > 0 && list.length === 1 && isOver(list[0].shot.id) && <li className="muted pad">Tous les plans de cette journée sont dans la boîte.</li>}
            {list.map(({ shot: s, start, itemId, index }, li) => {
              // The line goes in the first listed row not over yet (blocks are not listed).
              const lineHere = at && index >= at.index && (li === 0 || list[li - 1].index < at.index);
              const st = status.get(s.id)!;
              const n = N.shotTakes[s.id]?.length ?? 0;
              const dnd = !!day && !!itemId;
              const endIndex = list.length ? list[list.length - 1].index + 1 : 0;
              return (
                <li
                  key={s.id}
                  className={drag && drag.over === index ? 'drop-before' : ''}
                  draggable={dnd}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', s.label);
                    e.dataTransfer.effectAllowed = 'move';
                    setDrag({ from: itemId!, over: null });
                  }}
                  onDragEnd={() => setDrag(null)}
                  onDragOver={(e) => {
                    if (!drag) return;
                    e.preventDefault();
                    const r = e.currentTarget.getBoundingClientRect();
                    // Lower half of a row: drop after it.
                    const after = e.clientY > r.top + r.height / 2;
                    const next = after ? list[list.findIndex((x) => x.shot.id === s.id) + 1]?.index ?? endIndex : index;
                    if (drag.over !== next) setDrag({ ...drag, over: next });
                  }}
                  onDrop={(e) => drag && dropAt(e, drag.over ?? index)}
                >
                  {lineHere && <NowLine short at={at} frac={index === at.index ? at.frac : 0} />}
                  <button
                    className={`srow st-${st} ${s.id === currentId ? 'cur' : ''}`}
                    aria-current={s.id === currentId ? 'true' : undefined}
                    aria-label={`Plan ${s.label}, ${STATUS_LABEL[st]}`}
                    onClick={() => {
                      setCurrent(s.id);
                      setPane('shot');
                    }}
                  >
                    <span className="srow-l">
                      <span className="pl-n">{s.label}</span>
                      <span className="srow-st">{STATUS_LABEL[st]}</span>
                      {n > 0 && <span className="srow-st">{n} prise{n > 1 ? 's' : ''}</span>}
                    </span>
                    <span className="pl-m">
                      {(timed && start !== null) || keyIds.size > 0 ? (
                        <span className="pl-t">
                          {timed && start !== null ? fmtMin(start) + ' · ' : ''}
                          <KeyProps shot={s} />
                        </span>
                      ) : null}
                      {desc && <span className="pl-x">{valueText(s.values[desc.id])}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
            {at && list.length > 0 && list[list.length - 1].index < at.index && (
              <li className="now-end">
                <NowLine short at={at} />
              </li>
            )}
            {drag && list.length > 0 && (
              <li
                className={`drop-end ${drag.over === list[list.length - 1].index + 1 ? 'on' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  const end = list[list.length - 1].index + 1;
                  if (drag.over !== end) setDrag({ ...drag, over: end });
                }}
                onDrop={(e) => dropAt(e, list[list.length - 1].index + 1)}
              />
            )}
          </ol>
        </section>
        <Gutter side="left" label="Largeur de la liste des plans" width={panes.widths.list} onResize={(w) => panes.set('list', w)} onReset={() => panes.reset('list')} />

        <section className="pane shoot-main" aria-label="Plan en cours">
          {!shot ? (
            <Empty>
              <p>{p.shots.length ? 'Choisis un plan dans la liste.' : 'Importe ta shotlist depuis Découpage pour commencer.'}</p>
            </Empty>
          ) : (
            <div className="shot-view">
              <div className="sh-head">
                <div className="sh-n">{shot.label}</div>
                <div className="sh-m">
                  <span className="row tight">
                    <span className={`status ${status.get(shot.id)}`}>{STATUS_LABEL[status.get(shot.id)!]}</span>
                    {shot.timeShift && <span className={`shift ${shot.timeShift} long`}>{SHIFT_LABEL[shot.timeShift]}</span>}
                  </span>
                  {scene && <div className="sh-scene">{sceneTitle(scene)}</div>}
                  <div className="muted">{chips.join(' · ')}</div>
                  <label className="inline-fld sh-dur">
                    Durée à l’écran
                    <DurationInput
                      key={shot.id}
                      label={`Durée à l’écran du plan ${shot.label}`}
                      value={shot.screenSec}
                      onChange={(v) => update((d) => void (d.shots.find((x) => x.id === shot.id)!.screenSec = v))}
                    />
                    <span className="note">s ou mm:ss</span>
                  </label>
                </div>
              </div>
              {desc && valueText(shot.values[desc.id]) && (
                <div className="txt">
                  <h3>{desc.name}</h3>
                  {valueText(shot.values[desc.id])}
                </div>
              )}
              <KeyProps shot={shot} labelled className="sh-keys" />
              {dial && valueText(shot.values[dial.id]) && (
                <div className="txt">
                  <h3>{dial.name}</h3>
                  {valueText(shot.values[dial.id])}
                </div>
              )}
              {others
                .filter((f) => valueText(shot.values[f.id]))
                .map((f) => (
                  <div className="kv" key={f.id}>
                    <span className="muted">{f.name}</span> {valueText(shot.values[f.id])}
                  </div>
                ))}
              {castHere.length > 0 && (
                <div className="kv">
                  <span className="muted">Personnages</span>{' '}
                  {castHere.map((c) => {
                    const costume = c.costumes.find((k) => scene && k.sceneIds.includes(scene.id));
                    return (
                      <span key={c.id} className="pchip cast">
                        <b>{c.name}</b>
                        {c.actor && ` (${c.actor})`}
                        {costume && <span className="muted"> · {costume.name}</span>}
                      </span>
                    );
                  })}
                </div>
              )}
              {shotProps.length > 0 && (
                <div className="kv">
                  <span className="muted">Accessoires</span>{' '}
                  {shotProps.map((x) => (
                    <span key={x.id} className={`pchip ${x.status}`} title={PROP_STATUS_LABEL[x.status] + (x.storage ? `, rangé : ${x.storage}` : '')}>
                      {x.name}
                    </span>
                  ))}
                </div>
              )}

              <div className="launch">
                <button className="go" onClick={launch}>
                  Lancer une prise <kbd>N</kbd>
                </button>
                <button className="done-btn" onClick={doneNext} disabled={shot.done && idx >= list.length - 1}>
                  Dans la boîte, plan suivant <kbd>D</kbd>
                </button>
              </div>
              {at && tm && planned.some((x) => x.shot.id === shot.id && x.itemId) && (
                <div className="row here-row">
                  <button onClick={() => here(planned.find((x) => x.shot.id === shot.id)!.itemId!, tm)}>On en est là : décaler la suite</button>
                  <span className="note">Le plan {shot.label} commence maintenant.</span>
                </div>
              )}
              <div className="rolls">
                <span className="muted small-txt">Tournent :</span>
                {p.devices.map((d) => {
                  const on = !!p.settings.rolling[d.id];
                  return (
                    <button key={d.id} className={`chip ${on ? 'on' : 'off'}`} aria-pressed={on} onClick={() => update((x) => void (x.settings.rolling[d.id] = !on), { undo: false })}>
                      {d.name}
                    </button>
                  );
                })}
              </div>

              {last && (
                <div className="sect">
                  <h3>Dernière prise</h3>
                  <TakeEditor takeId={last} shotId={shot.id} current />
                </div>
              )}
              {takeIds.length > 1 && (
                <div className="sect">
                  <h3>Prises précédentes</h3>
                  <div className="take-lines">
                    {takeIds
                      .slice(0, -1)
                      .reverse()
                      .map((id) => (
                        <TakeLine key={id} take={takes.get(id)!} shotId={shot.id} onOpen={() => setOpenTake(id)} />
                      ))}
                  </div>
                </div>
              )}
              <p className="kbdhint">Raccourcis : N lance une prise, 1 2 3 notent la dernière en NG, OK, TB, D passe au plan suivant, flèches haut et bas pour changer de plan, Ctrl+Z pour annuler.</p>
            </div>
          )}
        </section>
        <Gutter side="right" label="Largeur du journal" width={panes.widths.journal} onResize={(w) => panes.set('journal', w)} onReset={() => panes.reset('journal')} />

        <section className="pane shoot-journal" aria-label="Journal des prises">
          <div className="pane-head">
            <h2>Journal</h2>
          </div>
          <Journal />
        </section>
      </div>
      {openTake && shot && (
        <Modal title="Prise" wide onClose={() => setOpenTake(null)} actions={<button className="primary" onClick={() => setOpenTake(null)}>Fermer</button>}>
          <TakeEditor takeId={openTake} shotId={shot.id} />
        </Modal>
      )}
    </div>
  );
}
