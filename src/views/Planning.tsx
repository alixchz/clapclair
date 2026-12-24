import { Fragment, useMemo, useState, type DragEvent } from 'react';
import { DraftInput, Empty, Gutter, useColumnWidths, useConfirm, useMultiSelect } from '../components/ui';
import { valueText } from '../model/exports';
import { addBlock, addDay, moveItem, moveItems, removeItem, scheduleShots, unschedule } from '../model/ops';
import { KeyProps } from '../components/keyprops';
import { createContext, useContext } from 'react';
import { compareLabels, dayTiming, dayTitle, fmtDuration, fmtMin, shotMinutes, STATUS_LABEL, unscheduledShots } from '../model/schedule';
import type { Project, ShootDay, Shot } from '../model/types';
import { useDerived } from '../store/derived';
import { ShiftBadge } from '../components/scenes';
import { orderedScenes, sceneTitle, shotLocation } from '../model/cast';
import { useStore } from '../store/store';
import { CallSheetDialog } from '../components/callsheet';
import { NowLine, ShiftNote, useDayNow, useHereNow } from '../components/now';
import { BulkMinutes } from './Breakdown';

const MIME = 'application/x-clapclair';
type DragData = { kind: 'shots'; ids: string[] } | { kind: 'items'; ids: string[] };

/** Selection of planned items, shared by all day cards (shift-click across days). */
const DaySel = createContext<ReturnType<typeof useMultiSelect> | null>(null);

const readDrag = (e: DragEvent): DragData | null => {
  try {
    return JSON.parse(e.dataTransfer.getData(MIME));
  } catch {
    return null;
  }
};

function useFieldHelpers(p: Project) {
  const desc = p.fields.find((f) => f.role === 'description') ?? p.fields.find((f) => f.type === 'longtext');
  const loc = p.fields.find((f) => f.role === 'location');
  return { desc, loc };
}

export function Planning() {
  const { p } = useDerived();
  const update = useStore((s) => s.update);
  const [pane, setPane] = useState<'pool' | 'days'>('pool');
  const timed = p.settings.planningMode === 'timed';
  const panes = useColumnWidths('layout:planning', { pool: 520 });
  const itemIds = useMemo(() => p.days.flatMap((d) => d.items.map((i) => i.id)), [p.days]);
  const daySel = useMultiSelect(itemIds);
  return (
    <DaySel.Provider value={daySel}>
    <div className="planning" data-pane={pane}>
      <div className="toolbar">
        {timed && (
          <label className="inline-fld">
            Temps par défaut d’un plan
            <DraftInput
              className="w-num"
              inputMode="numeric"
              value={String(p.settings.defaultShootMin)}
              onCommit={(v) => update((d) => void (d.settings.defaultShootMin = Math.max(1, Number(v) || 15)))}
            />
            min
          </label>
        )}
        <span className="grow" />
        <div className="seg only-narrow" role="tablist" aria-label="Panneau">
          <button role="tab" aria-selected={pane === 'pool'} className={pane === 'pool' ? 'on' : ''} onClick={() => setPane('pool')}>
            À placer
          </button>
          <button role="tab" aria-selected={pane === 'days'} className={pane === 'days' ? 'on' : ''} onClick={() => setPane('days')}>
            Journées
          </button>
        </div>
        <button onClick={() => update((d) => void addDay(d))}>Ajouter un jour</button>
      </div>
      <div className="planning-body" style={{ ['--wl' as string]: panes.widths.pool + 'px' }}>
        <Pool />
        <Gutter side="left" label="Largeur des plans à placer" width={panes.widths.pool} onResize={(w) => panes.set('pool', w)} onReset={() => panes.reset('pool')} keepMain={360} />
        <Days />
      </div>
    </div>
    </DaySel.Provider>
  );
}

/* ---------- Unscheduled shots ---------- */

function Pool() {
  const { p, status } = useDerived();
  const update = useStore((s) => s.update);
  const notify = useStore((s) => s.notify);
  const { desc, loc } = useFieldHelpers(p);
  const [q, setQ] = useState('');
  const [sortBy, setSortBy] = useState<string>('fiction');
  const [groupBy, setGroupBy] = useState<string>(loc?.id ?? (p.scenes.length ? '__scene' : ''));
  const { scenes } = useDerived();
  const sceneOrder = useMemo(() => new Map(orderedScenes(p).map((s, i) => [s.id, i])), [p]);
  const [target, setTarget] = useState<string>('');
  const [bulkMin, setBulkMin] = useState(false);
  const [over, setOver] = useState(false);
  const daySel = useContext(DaySel);
  const timed = p.settings.planningMode === 'timed';

  const pool = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let list = unscheduledShots(p).filter((s) => !needle || (s.label + ' ' + Object.values(s.values).map(valueText).join(' ')).toLowerCase().includes(needle));
    const order = new Map(p.shots.map((s, i) => [s.id, i]));
    const key = (s: Shot): string | number =>
      sortBy === 'fiction'
        ? order.get(s.id)!
        : sortBy === 'min'
          ? shotMinutes(s, p.settings.defaultShootMin)
          : sortBy === 'label'
            ? s.label
            : sortBy === '__scene'
              ? (s.sceneId ? sceneOrder.get(s.sceneId) ?? 1e6 : 1e6)
              : sortBy === '__loc'
                ? shotLocation(s, p)
                : valueText(s.values[sortBy]);
    list = [...list].sort((a, b) => {
      const ka = key(a);
      const kb = key(b);
      if (typeof ka === 'number' && typeof kb === 'number') return ka - kb || order.get(a.id)! - order.get(b.id)!;
      return compareLabels(String(ka), String(kb)) || order.get(a.id)! - order.get(b.id)!;
    });
    return list;
  }, [p, q, sortBy, sceneOrder]);

  const groups = useMemo(() => {
    if (!groupBy) return [{ key: '', label: '', shots: pool }];
    const m = new Map<string, Shot[]>();
    const keyOf = (s: Shot) => (groupBy === '__scene' ? s.sceneId ?? '' : groupBy === '__loc' ? shotLocation(s, p) : valueText(s.values[groupBy]) || '');
    for (const s of pool) {
      const k = keyOf(s);
      (m.get(k) ?? m.set(k, []).get(k)!).push(s);
    }
    const cmp =
      groupBy === '__scene'
        ? (a: string, b: string) => (sceneOrder.get(a) ?? 1e6) - (sceneOrder.get(b) ?? 1e6)
        : (a: string, b: string) => (a === '' ? 1 : b === '' ? -1 : compareLabels(a, b));
    return [...m.entries()]
      .sort(([a], [b]) => cmp(a, b))
      .map(([key, shots]) => ({ key, label: groupBy === '__scene' ? (key ? sceneTitle(scenes.get(key)) : '') : key, shots }));
  }, [pool, groupBy, p, sceneOrder, scenes]);

  const ordered = useMemo(() => groups.flatMap((g) => g.shots.map((s) => s.id)), [groups]);
  const ms = useMultiSelect(ordered);
  const dayId = target || p.days[0]?.id || '';
  const groupName = groupBy === '__scene' ? 'scène' : groupBy === '__loc' ? 'lieu' : p.fields.find((f) => f.id === groupBy)?.name.toLowerCase() ?? 'valeur';
  const selMinutes = ms.ordered.reduce((a, id) => a + shotMinutes(p.shots.find((s) => s.id === id), p.settings.defaultShootMin), 0);

  const place = (ids: string[]) => {
    if (!dayId) return;
    update((d) => scheduleShots(d, dayId, ids));
    ms.clear();
    const i = p.days.findIndex((d) => d.id === dayId);
    notify(`${ids.length} plan${ids.length > 1 ? 's' : ''} placé${ids.length > 1 ? 's' : ''} : ${dayTitle(p.days[i], i)}`);
  };

  return (
    <section
      className={`pane pool ${over ? 'drop-over' : ''}`}
      aria-label="Plans à placer"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(MIME)) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const d = readDrag(e);
        if (d?.kind === 'items') {
          update((x) => d.ids.forEach((id) => removeItem(x, id)));
          daySel?.clear();
        }
      }}
    >
      <div className="pane-head">
        <h2>
          À placer <span className="count">{unscheduledShots(p).length}</span>
        </h2>
      </div>
      <div className="toolbar wrap">
        <input type="search" className="search" placeholder="Chercher" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Chercher dans les plans à placer" />
        <label className="inline-fld">
          Trier par
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
            <option value="fiction">ordre du film</option>
            <option value="label">numéro</option>
            {p.scenes.length > 0 && <option value="__scene">scène</option>}
            <option value="__loc">lieu (du plan ou de sa scène)</option>
            {timed && <option value="min">temps de tournage</option>}
            {p.fields.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
        <label className="inline-fld">
          Regrouper par
          <select value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
            <option value="">aucun</option>
            {p.scenes.length > 0 && <option value="__scene">scène</option>}
            <option value="__loc">lieu (du plan ou de sa scène)</option>
            {p.fields
              // Action and dialogue differ for every shot: grouping by them makes no sense.
              .filter((f) => f.role !== 'description' && f.role !== 'dialogue')
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
          </select>
        </label>
      </div>

      <div className="bulkbar sticky" aria-label="Placer la sélection">
        {ms.count ? (
          <b>
            {ms.count} sélectionné{ms.count > 1 ? 's' : ''}
            {timed && `, ${fmtDuration(selMinutes)}`}
          </b>
        ) : (
          <span className="muted">Coche des plans (Maj+clic pour une plage), puis place-les.</span>
        )}
        <span className="grow" />
        <select aria-label="Journée de destination" value={dayId} onChange={(e) => setTarget(e.target.value)}>
          {p.days.map((d, i) => (
            <option key={d.id} value={d.id}>
              {dayTitle(d, i)}
            </option>
          ))}
        </select>
        <button className="primary" disabled={!ms.count} onClick={() => place(ms.ordered)}>
          Placer
        </button>
        {timed && (
          <button disabled={!ms.count} onClick={() => setBulkMin(true)}>
            Durée…
          </button>
        )}
      </div>

      <div className="pool-list">
        {!pool.length && <p className="muted pad">{unscheduledShots(p).length ? 'Aucun plan ne correspond.' : 'Tous les plans sont placés.'}</p>}
        {groups.map((g) => {
          const ids = g.shots.map((s) => s.id);
          const all = ids.every((id) => ms.sel.has(id));
          return (
            <Fragment key={g.key}>
              {groupBy && (
                <div className="group-head">
                  <label className="check">
                    <input type="checkbox" checked={all} onChange={() => ms.setMany(ids, !all)} aria-label={`Sélectionner le groupe ${g.label || 'sans valeur'}`} />
                    <b>{g.label || `Sans ${groupName}`}</b>
                  </label>
                  <span className="muted">
                    {g.shots.length} plan{g.shots.length > 1 ? 's' : ''}
                    {timed && `, ${fmtDuration(g.shots.reduce((a, s) => a + shotMinutes(s, p.settings.defaultShootMin), 0))}`}
                  </span>
                </div>
              )}
              {g.shots.map((s) => (
                <div
                  key={s.id}
                  className={`pool-row st-${status.get(s.id)} ${ms.sel.has(s.id) ? 'sel' : ''}`}
                  title={STATUS_LABEL[status.get(s.id)!]}
                  draggable
                  onDragStart={(e) => {
                    const ids = ms.sel.has(s.id) ? ms.ordered : [s.id];
                    e.dataTransfer.setData(MIME, JSON.stringify({ kind: 'shots', ids } satisfies DragData));
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onClick={(e) => ms.toggle(s.id, e.shiftKey)}
                >
                  <input type="checkbox" aria-label={`Sélectionner le plan ${s.label}`} checked={ms.sel.has(s.id)} readOnly tabIndex={-1} />
                  <span className="pl-n">
                    {s.label}
                    <ShiftBadge shift={s.timeShift} />
                  </span>
                  <span className="pl-m">
                    <span className="pl-t">
                      {[groupBy !== '__scene' && s.sceneId ? 'sc. ' + (scenes.get(s.sceneId)?.label ?? '?') : '', groupBy !== loc?.id && groupBy !== '__loc' ? shotLocation(s, p) : '']
                        .filter(Boolean)
                        .join(' · ')}
                      {groupBy !== '__scene' && (s.sceneId || shotLocation(s, p)) ? ' · ' : ''}
                      <KeyProps shot={s} />
                    </span>
                    {desc && <span className="pl-x">{valueText(s.values[desc.id])}</span>}
                  </span>
                  {timed && <span className="pl-min">{shotMinutes(s, p.settings.defaultShootMin)}′</span>}
                </div>
              ))}
            </Fragment>
          );
        })}
      </div>
      {bulkMin && (
        <BulkMinutes
          count={ms.count}
          onClose={() => setBulkMin(false)}
          onApply={(v) => update((d) => d.shots.forEach((s) => ms.sel.has(s.id) && (s.shootMin = v)))}
        />
      )}
    </section>
  );
}

/* ---------- Shooting days ---------- */

function Days() {
  const { p } = useDerived();
  if (!p.days.length)
    return (
      <section className="pane days">
        <Empty>
          <p>Ajoute une journée de tournage pour commencer à placer les plans.</p>
        </Empty>
      </section>
    );
  return (
    <section className="pane days" aria-label="Journées de tournage">
      <DaySelectionBar />
      {p.days.map((d, i) => (
        <DayCard key={d.id} day={d} index={i} />
      ))}
    </section>
  );
}

function DaySelectionBar() {
  const { p } = useDerived();
  const update = useStore((s) => s.update);
  const sel = useContext(DaySel)!;
  if (!sel.count) return <p className="note">Coche des éléments (Maj+clic pour une plage) pour les déplacer ensemble en les glissant.</p>;
  return (
    <div className="bulkbar day-bulk" aria-label="Éléments sélectionnés">
      <b>
        {sel.count} sélectionné{sel.count > 1 ? 's' : ''}
      </b>
      <span className="muted small-txt">glisse-en un pour tous les déplacer, ou :</span>
      <select
        aria-label="Déplacer la sélection vers"
        value=""
        onChange={(e) => {
          const id = e.target.value;
          if (!id) return;
          update((x) => moveItems(x, sel.ordered, id, Infinity));
          sel.clear();
        }}
      >
        <option value="">Déplacer à la fin de…</option>
        {p.days.map((d, i) => (
          <option key={d.id} value={d.id}>
            {dayTitle(d, i)}
          </option>
        ))}
      </select>
      <button
        onClick={() => {
          update((x) => sel.ordered.forEach((id) => removeItem(x, id)));
          sel.clear();
        }}
      >
        Retirer du planning
      </button>
      <button className="ghost" onClick={sel.clear}>
        Désélectionner
      </button>
    </div>
  );
}

function DayCard({ day, index }: { day: ShootDay; index: number }) {
  const { p, shots, status } = useDerived();
  const sel = useContext(DaySel)!;
  const update = useStore((s) => s.update);
  const { ask, node } = useConfirm();
  const { desc } = useFieldHelpers(p);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const timed = p.settings.planningMode === 'timed';
  const tm = dayTiming(day, shots, p.settings.defaultShootMin);
  const edit = (fn: (d: ShootDay) => void) => update((x) => fn(x.days.find((d) => d.id === day.id)!));
  const at = useDayNow(day, tm);
  const here = useHereNow(day, at);
  const [sheet, setSheet] = useState(false);
  const nShots = day.items.filter((i) => i.kind === 'shot').length;

  const onDrop = (e: DragEvent, at: number) => {
    e.preventDefault();
    e.stopPropagation();
    setDropAt(null);
    const d = readDrag(e);
    if (!d) return;
    if (d.kind === 'shots') update((x) => scheduleShots(x, day.id, d.ids, at));
    else update((x) => moveItems(x, d.ids, day.id, at));
  };
  const over = (e: DragEvent, at: number) => {
    if (!e.dataTransfer.types.includes(MIME)) return;
    e.preventDefault();
    e.stopPropagation();
    setDropAt(at);
  };

  return (
    <article className="day" aria-label={dayTitle(day, index)}>
      <div className="day-head">
        <div className="day-fields">
          <DraftInput className="day-label" aria-label="Nom de la journée" value={day.label} placeholder={`Jour ${index + 1}`} onCommit={(v) => edit((d) => (d.label = v))} />
          <input type="date" aria-label="Date" value={day.date} onChange={(e) => edit((d) => (d.date = e.target.value))} />
          {timed && (
            <>
              <input type="time" aria-label="Début de journée" value={day.start} onChange={(e) => edit((d) => (d.start = e.target.value || '09:00'))} />
              <span className="muted">à</span>
              <input type="time" aria-label="Fin prévue" value={day.end} onChange={(e) => edit((d) => (d.end = e.target.value || '19:00'))} />
            </>
          )}
        </div>
        <div className="day-sum">
          <span>
            {nShots} plan{nShots > 1 ? 's' : ''}
            {timed && day.items.length > 0 && <>, {fmtDuration(tm.total)}, fin vers {fmtMin(tm.end)}</>}
          </span>
          {timed && <ShiftNote day={day} tm={tm} />}
          {timed && tm.overflow > 0 && <span className="warn">dépasse de {fmtDuration(tm.overflow)}</span>}
        </div>
      </div>
      <ol
        className={`day-items ${dropAt === day.items.length ? 'drop-end' : ''}`}
        onDragOver={(e) => over(e, day.items.length)}
        onDragLeave={() => setDropAt(null)}
        onDrop={(e) => onDrop(e, day.items.length)}
      >
        {!day.items.length && <li className="day-empty muted">Glisse des plans ici, ou sélectionne-les à gauche puis « Placer ».</li>}
        {tm.items.map((ti, i) => {
          const it = ti.item;
          const s = it.kind === 'shot' ? shots.get(it.shotId) : undefined;
          const st = s ? status.get(s.id) : undefined;
          return (
            <li
              key={it.id}
              className={`day-item ${it.kind} ${st ? 'st-' + st : ''} ${dropAt === i ? 'drop-before' : ''} ${sel.sel.has(it.id) ? 'sel' : ''}`}
              title={st ? STATUS_LABEL[st] : undefined}
              draggable
              onDragStart={(e) => {
                const ids = sel.sel.has(it.id) ? sel.ordered : [it.id];
                e.dataTransfer.setData(MIME, JSON.stringify({ kind: 'items', ids } satisfies DragData));
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => over(e, i)}
              onDrop={(e) => onDrop(e, i)}
            >
              {at?.index === i && <NowLine at={at} frac={at.frac} />}
              <input
                type="checkbox"
                aria-label={it.kind === 'shot' ? `Sélectionner le plan ${s?.label} au planning` : `Sélectionner le bloc ${it.label}`}
                checked={sel.sel.has(it.id)}
                onChange={() => undefined}
                onClick={(e) => sel.toggle(it.id, e.shiftKey)}
              />
              <span className="grip" aria-hidden="true">
                ⠿
              </span>
              <span className="when">{timed ? fmtMin(ti.start) : i + 1 + '.'}</span>
              {it.kind === 'shot' ? (
                <>
                  <span className="pl-n">
                    {s?.label ?? '?'}
                    <ShiftBadge shift={s?.timeShift} />
                  </span>
                  <span className="pl-m">
                    {s && <KeyProps shot={s} className="pl-t" />}
                    <span className="pl-x">{s && desc ? valueText(s.values[desc.id]) : ''}</span>
                  </span>
                  {timed && (
                    <DraftInput
                      className="w-num"
                      aria-label={`Temps de tournage du plan ${s?.label}`}
                      inputMode="numeric"
                      value={String(ti.minutes)}
                      onCommit={(v) => update((x) => void (x.shots.find((y) => y.id === it.shotId)!.shootMin = Math.max(0, Number(v) || 0)))}
                    />
                  )}
                </>
              ) : (
                <>
                  <DraftInput className="block-label" aria-label="Nom du bloc" value={it.label} onCommit={(v) => edit((d) => void ((d.items.find((x) => x.id === it.id) as typeof it).label = v))} />
                  <DraftInput
                    className="w-num"
                    aria-label="Durée du bloc"
                    inputMode="numeric"
                    value={String(it.minutes)}
                    onCommit={(v) => edit((d) => void ((d.items.find((x) => x.id === it.id) as typeof it).minutes = Math.max(0, Number(v) || 0)))}
                  />
                </>
              )}
              <span className="item-acts">
                {at && (
                  <button
                    className={`here ${at.current === it.id ? 'cur' : ''}`}
                    title="Cet élément commence maintenant : la suite se décale"
                    aria-label={`On en est là : ${it.kind === 'shot' ? 'plan ' + s?.label : it.label}`}
                    onClick={() => here(it.id, tm)}
                  >
                    On en est là
                  </button>
                )}
                {p.days.length > 1 && (
                  <select
                    className="icon-select"
                    aria-label="Déplacer vers une autre journée"
                    value=""
                    onChange={(e) => e.target.value && update((x) => moveItem(x, it.id, e.target.value, Infinity))}
                  >
                    <option value="">⇄</option>
                    {p.days.map((d, j) =>
                      d.id === day.id ? null : (
                        <option key={d.id} value={d.id}>
                          {dayTitle(d, j)}
                        </option>
                      ),
                    )}
                  </select>
                )}
                <button className="icon" aria-label={it.kind === 'shot' ? 'Retirer du planning' : 'Supprimer le bloc'} onClick={() => update((x) => removeItem(x, it.id))}>
                  ✕
                </button>
              </span>
            </li>
          );
        })}
        {at && at.index === tm.items.length && (
          <li className="now-end">
            <NowLine at={at} />
          </li>
        )}
      </ol>
      <div className="day-foot">
        <select
          aria-label="Ajouter un bloc"
          value=""
          onChange={(e) => {
            const [label, min] = e.target.value.split('|');
            if (label) update((x) => addBlock(x, day.id, label, Number(min)));
          }}
        >
          <option value="">Ajouter un bloc…</option>
          <option value="Installation|30">Installation, 30 min</option>
          <option value="Pause|15">Pause, 15 min</option>
          <option value="Repas|60">Repas, 1 h</option>
          <option value="Déplacement|30">Déplacement, 30 min</option>
          <option value="Maquillage / costumes|45">Maquillage / costumes, 45 min</option>
        </select>
        <span className="grow" />
        {day.items.length > 0 && <button onClick={() => setSheet(true)}>Feuille de service</button>}
        {nShots > 0 && <button onClick={() => update((x) => unschedule(x, day.items.flatMap((i) => (i.kind === 'shot' ? [i.shotId] : []))))}>Vider</button>}
        <button
          className="danger"
          onClick={() =>
            ask(`Supprimer « ${dayTitle(day, index)} » ?`, <p>Ses plans retournent dans « À placer ».</p>, () => update((x) => void (x.days = x.days.filter((d) => d.id !== day.id))), 'Supprimer', true)
          }
        >
          Supprimer le jour
        </button>
      </div>
      {node}
      {sheet && <CallSheetDialog day={day} onClose={() => setSheet(false)} />}
    </article>
  );
}
