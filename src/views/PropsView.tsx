import { useMemo, useState } from 'react';
import { DraftInput, Empty, Modal, ResizableTh, useColumnWidths, useConfirm, useMultiSelect } from '../components/ui';
import { makeProp } from '../model/factory';
import { extractProps, mergeProps, mustReturn, PROP_SOURCES, PROP_STATUS, PROP_STATUS_LABEL } from '../model/props';
import { compareLabels, dayTitle } from '../model/schedule';
import type { Prop, PropKind, PropStatus } from '../model/types';
import { useDerived } from '../store/derived';
import { useStore } from '../store/store';

const KINDS: PropKind[] = ['accessoire', 'costume', 'décor', 'maquillage', 'matériel', 'autre'];
type Filter = PropStatus | 'all' | 'return';

export function PropsView() {
  const { p, shots } = useDerived();
  const update = useStore((s) => s.update);
  const notify = useStore((s) => s.notify);
  const { ask, node } = useConfirm();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [owner, setOwner] = useState('');
  const [dayId, setDayId] = useState('');
  const [merge, setMerge] = useState(false);
  const hasPropField = p.fields.some((f) => f.role === 'props');
  const crewId = 'crew-' + p.id;
  const { widths, set } = useColumnWidths(p.id + ':props', { name: 220, kind: 110, status: 140, owner: 120, source: 110, lender: 120, storage: 130, shots: 120, notes: 220 });

  const dayShots = useMemo(() => {
    const d = p.days.find((x) => x.id === dayId);
    return d ? new Set(d.items.flatMap((i) => (i.kind === 'shot' ? [i.shotId] : []))) : null;
  }, [p.days, dayId]);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return p.props.filter((x) => {
      if (filter === 'return' ? !(mustReturn(x) && x.status !== 'returned') : filter !== 'all' && x.status !== filter) return false;
      if (owner && x.owner !== owner) return false;
      if (dayShots && !x.shotIds.some((id) => dayShots.has(id))) return false;
      return !needle || [x.name, x.owner, x.lender, x.storage, x.notes, ...x.aliases].join(' ').toLowerCase().includes(needle);
    });
  }, [p.props, q, filter, owner, dayShots]);
  const ids = useMemo(() => visible.map((x) => x.id), [visible]);
  const ms = useMultiSelect(ids);
  const owners = [...new Set([...p.crew, ...p.props.map((x) => x.owner).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'fr'));
  const edit = (id: string, fn: (x: Prop) => void) => update((d) => fn(d.props.find((x) => x.id === id)!));
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: p.props.length, return: p.props.filter((x) => mustReturn(x) && x.status !== 'returned').length };
    for (const x of p.props) c[x.status] = (c[x.status] ?? 0) + 1;
    return c;
  }, [p.props]);

  const extract = () => {
    const r = extractProps(p);
    update((d) => void (d.props = r.props));
    notify(r.added || r.linked ? `${r.added} objet${r.added > 1 ? 's' : ''} ajouté${r.added > 1 ? 's' : ''}, ${r.linked} lien${r.linked > 1 ? 's' : ''} vers des plans` : 'Rien de nouveau dans la shotlist');
  };

  if (!p.props.length)
    return (
      <Empty>
        <h2>Accessoires et matériel</h2>
        {hasPropField ? (
          <p>Récupère la liste depuis la colonne accessoires de ta shotlist, puis nettoie-la : renomme, fusionne les doublons, attribue qui s’en occupe.</p>
        ) : (
          <p>Aucune propriété n’a le rôle « Accessoires ». Indique-le dans Réglages, ou ajoute les objets à la main.</p>
        )}
        <div className="row center">
          {hasPropField && (
            <button className="primary" onClick={extract}>
              Extraire des plans
            </button>
          )}
          <button onClick={() => update((d) => void d.props.push(makeProp('Nouvel objet')))}>Ajouter un objet</button>
        </div>
      </Empty>
    );

  const FILTERS: { id: Filter; label: string }[] = [{ id: 'all', label: 'Tous' }, ...PROP_STATUS, { id: 'return', label: 'À rendre' }];

  return (
    <div className="pane main-pane">
      <div className="toolbar wrap">
        <input type="search" className="search" placeholder="Chercher un objet" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Chercher un objet" />
        <div className="seg" role="group" aria-label="Filtrer par statut">
          {FILTERS.map((f) => (
            <button key={f.id} className={filter === f.id ? 'on' : ''} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
              {f.label} <span className="count">{counts[f.id] ?? 0}</span>
            </button>
          ))}
        </div>
        <select aria-label="Filtrer par responsable" value={owner} onChange={(e) => setOwner(e.target.value)}>
          <option value="">Tout le monde</option>
          {owners.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
        <select aria-label="Objets nécessaires pour une journée" value={dayId} onChange={(e) => setDayId(e.target.value)}>
          <option value="">Toutes les journées</option>
          {p.days.map((d, i) => (
            <option key={d.id} value={d.id}>
              Nécessaires : {dayTitle(d, i)}
            </option>
          ))}
        </select>
        <span className="grow" />
        {hasPropField && <button onClick={extract}>Extraire des plans</button>}
        <button
          onClick={() => {
            update((d) => void d.props.unshift(makeProp('Nouvel objet')));
            setFilter('all');
          }}
        >
          Ajouter un objet
        </button>
      </div>

      {ms.count > 0 && (
        <div className="bulkbar" aria-label="Actions sur la sélection">
          <b>{ms.count} sélectionné{ms.count > 1 ? 's' : ''}</b>
          {ms.count > 1 && <button onClick={() => setMerge(true)}>Fusionner</button>}
          <select
            aria-label="Changer le statut"
            value=""
            onChange={(e) => {
              const v = e.target.value as PropStatus;
              if (v) update((d) => d.props.forEach((x) => ms.sel.has(x.id) && (x.status = v)));
            }}
          >
            <option value="">Statut…</option>
            {PROP_STATUS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Attribuer à"
            value=""
            onChange={(e) => {
              const v = e.target.value;
              if (v) update((d) => d.props.forEach((x) => ms.sel.has(x.id) && (x.owner = v === '-' ? '' : v)));
            }}
          >
            <option value="">Qui s’en occupe…</option>
            {owners.map((o) => (
              <option key={o}>{o}</option>
            ))}
            <option value="-">personne</option>
          </select>
          <button
            className="danger"
            onClick={() =>
              ask(`Supprimer ${ms.count} objet${ms.count > 1 ? 's' : ''} ?`, <p>Une prochaine extraction les recréera s’ils figurent encore dans la shotlist.</p>, () => {
                update((d) => void (d.props = d.props.filter((x) => !ms.sel.has(x.id))));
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

      <datalist id={crewId}>
        {owners.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>

      <div className="table-wrap">
        <table className="grid props-grid">
          <thead>
            <tr>
              <th className="chk">
                <input type="checkbox" aria-label="Tout sélectionner" checked={visible.length > 0 && visible.every((x) => ms.sel.has(x.id))} onChange={(e) => ms.setMany(ids, e.target.checked)} />
              </th>
              <ResizableTh width={widths.name} onResize={(w) => set('name', w)}>Objet</ResizableTh>
              <ResizableTh width={widths.kind} onResize={(w) => set('kind', w)}>Catégorie</ResizableTh>
              <ResizableTh width={widths.status} onResize={(w) => set('status', w)}>Statut</ResizableTh>
              <ResizableTh width={widths.owner} onResize={(w) => set('owner', w)}>Qui s’en occupe</ResizableTh>
              <ResizableTh width={widths.source} onResize={(w) => set('source', w)}>Provenance</ResizableTh>
              <ResizableTh width={widths.lender} onResize={(w) => set('lender', w)}>Prêté par</ResizableTh>
              <ResizableTh width={widths.storage} onResize={(w) => set('storage', w)}>Rangement</ResizableTh>
              <ResizableTh width={widths.shots} onResize={(w) => set('shots', w)}>Plans</ResizableTh>
              <ResizableTh width={widths.notes} onResize={(w) => set('notes', w)}>Notes</ResizableTh>
            </tr>
          </thead>
          <tbody>
            {visible.map((x) => {
              const labels = x.shotIds.map((id) => shots.get(id)?.label).filter((l): l is string => !!l).sort(compareLabels);
              return (
                <tr key={x.id} className={ms.sel.has(x.id) ? 'sel' : ''}>
                  <td className="chk">
                    <input type="checkbox" aria-label={`Sélectionner ${x.name}`} checked={ms.sel.has(x.id)} onChange={() => undefined} onClick={(e) => ms.toggle(x.id, e.shiftKey)} />
                  </td>
                  <td>
                    <DraftInput className="cell-input strong" aria-label="Nom de l’objet" value={x.name} onCommit={(v) => edit(x.id, (y) => (y.name = v.trim() || y.name))} />
                  </td>
                  <td>
                    <select className="cell-input" aria-label="Catégorie" value={x.kind} onChange={(e) => edit(x.id, (y) => (y.kind = e.target.value as PropKind))}>
                      {KINDS.map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select className={`cell-input pstatus ${x.status}`} aria-label={`Statut de ${x.name}`} value={x.status} onChange={(e) => edit(x.id, (y) => (y.status = e.target.value as PropStatus))}>
                      {PROP_STATUS.map((s) => (
                        <option key={s.id} value={s.id} disabled={s.id === 'returned' && !mustReturn(x) && x.status !== 'returned'}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <DraftInput className="cell-input" list={crewId} aria-label="Qui s’en occupe" value={x.owner} onCommit={(v) => edit(x.id, (y) => (y.owner = v.trim()))} />
                  </td>
                  <td>
                    <select className="cell-input" aria-label="Provenance" value={x.source} onChange={(e) => edit(x.id, (y) => (y.source = e.target.value as Prop['source']))}>
                      {PROP_SOURCES.map((s) => (
                        <option key={s} value={s}>
                          {s || '—'}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <DraftInput className="cell-input" aria-label="Prêté par" disabled={!mustReturn(x)} placeholder={mustReturn(x) ? 'qui ?' : ''} value={x.lender} onCommit={(v) => edit(x.id, (y) => (y.lender = v))} />
                  </td>
                  <td>
                    <DraftInput className="cell-input" aria-label="Rangement" value={x.storage} onCommit={(v) => edit(x.id, (y) => (y.storage = v))} />
                  </td>
                  <td title={labels.join(', ')}>
                    <div className="clamp">{labels.length ? labels.join(', ') : <span className="muted">—</span>}</div>
                  </td>
                  <td>
                    <DraftInput className="cell-input" aria-label="Notes" value={x.notes} onCommit={(v) => edit(x.id, (y) => (y.notes = v))} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!visible.length && <p className="muted pad">Aucun objet ne correspond.</p>}
      </div>
      {merge && (
        <MergeDialog
          names={ms.ordered.map((id) => p.props.find((x) => x.id === id)!.name)}
          onClose={() => setMerge(false)}
          onMerge={(name) => {
            update((d) => void (d.props = mergeProps(d.props, ms.ordered, name)));
            ms.clear();
            notify('Objets fusionnés');
          }}
        />
      )}
      {node}
      <p className="note pad">Statuts : {PROP_STATUS.map((s) => PROP_STATUS_LABEL[s.id]).join(', ')}. « Rendu » concerne les prêts et locations.</p>
    </div>
  );
}

function MergeDialog({ names, onClose, onMerge }: { names: string[]; onClose: () => void; onMerge: (name: string) => void }) {
  const [name, setName] = useState(names[0]);
  return (
    <Modal
      title={`Fusionner ${names.length} objets`}
      onClose={onClose}
      actions={
        <>
          <button onClick={onClose}>Annuler</button>
          <button
            className="primary"
            onClick={() => {
              onMerge(name);
              onClose();
            }}
          >
            Fusionner
          </button>
        </>
      }
    >
      <p className="note">{names.join(', ')}</p>
      <label className="fld">
        Nom de l’objet fusionné
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="row">
        {names.map((n) => (
          <button key={n} className="chip" onClick={() => setName(n)}>
            {n}
          </button>
        ))}
      </div>
    </Modal>
  );
}
