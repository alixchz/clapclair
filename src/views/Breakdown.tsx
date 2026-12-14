import { useMemo, useState } from 'react';
import { Empty, ResizableTh, useColumnWidths, useConfirm, useMultiSelect, RatingBadge, Modal } from '../components/ui';
import { makeShot } from '../model/factory';
import { valueText } from '../model/exports';
import { deleteShots, scheduleShots } from '../model/ops';
import { dayTitle, shotBest, STATUS_LABEL, type ShotStatus } from '../model/schedule';
import { useDerived } from '../store/derived';
import { useStore } from '../store/store';
import { ShotPanel } from './ShotPanel';

const FILTERS: (ShotStatus | 'all')[] = ['all', 'todo', 'started', 'done', 'skipped'];

export function Breakdown({ onImport }: { onImport: () => void }) {
  const { p, N, takes, status, dayOf } = useDerived();
  const update = useStore((s) => s.update);
  const notify = useStore((s) => s.notify);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<ShotStatus | 'all'>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [cols, setCols] = useState(false);
  const [bulkMin, setBulkMin] = useState(false);
  const { ask, node } = useConfirm();

  const fields = p.fields.filter((f) => !f.hidden);
  const { widths, set } = useColumnWidths(p.id + ':breakdown', {
    label: 70,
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
      return (s.label + ' ' + Object.values(s.values).map(valueText).join(' ')).toLowerCase().includes(needle);
    });
  }, [p.shots, q, filter, status]);
  const visibleIds = useMemo(() => visible.map((s) => s.id), [visible]);
  const ms = useMultiSelect(visibleIds);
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
    <div className={open ? 'split with-panel' : 'split'}>
      <section className="pane main-pane">
        <div className="toolbar">
          <input type="search" className="search" placeholder="Chercher un plan, un personnage, une réplique" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Chercher" />
          <div className="seg" role="group" aria-label="Filtrer par statut">
            {FILTERS.map((f) => (
              <button key={f} className={filter === f ? 'on' : ''} aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f === 'all' ? 'Tous' : STATUS_LABEL[f]} <span className="count">{counts[f] ?? 0}</span>
              </button>
            ))}
          </div>
          <span className="grow" />
          <button onClick={() => setCols(true)}>Colonnes</button>
          <button onClick={onImport}>Importer une shotlist</button>
          <button
            onClick={() =>
              update((d) => {
                const s = makeShot(String(d.shots.length + 1));
                d.shots.push(s);
                setOpen(s.id);
              })
            }
          >
            Ajouter un plan
          </button>
        </div>

        {ms.count > 0 && (
          <div className="bulkbar" role="region" aria-label="Actions sur la sélection">
            <b>{ms.count} sélectionné{ms.count > 1 ? 's' : ''}</b>
            <button onClick={() => bulk((d) => d.shots.forEach((s) => ms.sel.has(s.id) && (s.done = true)), 'Marqués dans la boîte')}>Dans la boîte</button>
            <button onClick={() => bulk((d) => d.shots.forEach((s) => ms.sel.has(s.id) && (s.skipped = !s.skipped)), 'Statut abandonné inversé')}>
              Abandonner / réactiver
            </button>
            <button onClick={() => setBulkMin(true)}>Temps de tournage…</button>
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
                <ResizableTh width={widths.label} onResize={(w) => set('label', w)}>Plan</ResizableTh>
                <ResizableTh width={widths.status} onResize={(w) => set('status', w)}>Statut</ResizableTh>
                <ResizableTh width={widths.takes} onResize={(w) => set('takes', w)}>Prises</ResizableTh>
                <ResizableTh width={widths.min} onResize={(w) => set('min', w)}>Tournage</ResizableTh>
                {fields.map((f) => (
                  <ResizableTh key={f.id} width={widths[f.id] ?? 140} onResize={(w) => set(f.id, w)}>
                    {f.name}
                  </ResizableTh>
                ))}
                <ResizableTh width={widths.day} onResize={(w) => set('day', w)}>Planning</ResizableTh>
              </tr>
            </thead>
            <tbody>
              {visible.map((s) => {
                const st = status.get(s.id)!;
                const nt = N.shotTakes[s.id]?.length ?? 0;
                const day = dayOf.get(s.id);
                const di = day ? dayIndex.get(day)! : -1;
                return (
                  <tr key={s.id} className={`st-${st} ${open === s.id ? 'open' : ''} ${ms.sel.has(s.id) ? 'sel' : ''}`} onClick={() => setOpen(s.id)}>
                    <td className="chk" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={`Sélectionner le plan ${s.label}`}
                        checked={ms.sel.has(s.id)}
                        onChange={() => undefined}
                        onClick={(e) => ms.toggle(s.id, e.shiftKey)}
                      />
                    </td>
                    <td className="lbl">
                      <button className="link" aria-label={`Ouvrir le plan ${s.label}`}>
                        {s.label}
                      </button>
                    </td>
                    <td>
                      <span className={`status ${st}`}>{STATUS_LABEL[st]}</span>
                    </td>
                    <td>{nt > 0 && <RatingBadge rank={shotBest(s.id, N, takes)}>{nt}</RatingBadge>}</td>
                    <td className="num">{s.shootMin ?? <span className="muted">{p.settings.defaultShootMin}</span>} min</td>
                    {fields.map((f) => (
                      <td key={f.id} className={f.type === 'longtext' ? 'long' : ''}>
                        <div className="clamp">{valueText(s.values[f.id])}</div>
                      </td>
                    ))}
                    <td>{day ? dayTitle(p.days[di], di) : <span className="muted">—</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!visible.length && <p className="muted pad">Aucun plan ne correspond.</p>}
        </div>
      </section>
      {open && p.shots.some((s) => s.id === open) && <ShotPanel shotId={open} onClose={() => setOpen(null)} onOpen={setOpen} />}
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
