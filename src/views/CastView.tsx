import { useMemo, useState } from 'react';
import { PersonSheetDialog } from '../components/callsheet';
import { DraftInput, DraftText, Empty, Modal, useConfirm } from '../components/ui';
import { actorSchedule, extractCharacters, fmtSec, mergeCharacters, orderedScenes } from '../model/cast';
import { makeCharacter, makeCostume } from '../model/factory';
import { PROP_STATUS } from '../model/props';
import { compareLabels, dayTitle, fmtMin } from '../model/schedule';
import type { Character, Costume, PropStatus } from '../model/types';
import { useDerived } from '../store/derived';
import { useStore } from '../store/store';

export function CastView() {
  const { p, cast } = useDerived();
  const update = useStore((s) => s.update);
  const notify = useStore((s) => s.notify);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [merge, setMerge] = useState(false);
  const [sheet, setSheet] = useState<string | null>(null);
  const { ask, node } = useConfirm();
  const sched = useMemo(() => actorSchedule(p, cast), [p, cast]);
  const hasField = p.fields.some((f) => f.role === 'characters');

  const extract = () => {
    const r = extractCharacters(p);
    update((d) => void (d.characters = r.characters));
    notify(r.added ? `${r.added} personnage${r.added > 1 ? 's' : ''} ajouté${r.added > 1 ? 's' : ''}` : 'Rien de nouveau dans la shotlist');
  };

  if (!p.characters.length)
    return (
      <Empty>
        <h2>Personnages et comédiens</h2>
        <p>
          {hasField
            ? 'Récupère les personnages depuis la colonne personnages de ta shotlist, puis indique qui les joue, leurs costumes, et vois les journées de tournage de chacun.'
            : 'Aucune propriété n’a le rôle « Personnages ». Indique-le dans Réglages, ou ajoute les personnages à la main.'}
        </p>
        <div className="row center">
          {hasField && (
            <button className="primary" onClick={extract}>
              Extraire de la shotlist
            </button>
          )}
          <button onClick={() => update((d) => void d.characters.push(makeCharacter('Nouveau personnage')))}>Ajouter un personnage</button>
        </div>
      </Empty>
    );

  const needle = q.trim().toLowerCase();
  const visible = p.characters.filter((c) => !needle || [c.name, c.actor, ...c.aliases].join(' ').toLowerCase().includes(needle));
  const toggle = (id: string) =>
    setSel((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  const ordered = p.characters.filter((c) => sel.has(c.id)).map((c) => c.id);
  const timed = p.settings.planningMode === 'timed';

  return (
    <div className="pane main-pane cast">
      <div className="toolbar wrap">
        <input type="search" className="search" placeholder="Chercher un personnage ou un comédien" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Chercher un personnage" />
        <span className="grow" />
        {sel.size > 0 && (
          <>
            <b>
              {sel.size} sélectionné{sel.size > 1 ? 's' : ''}
            </b>
            {sel.size > 1 && <button onClick={() => setMerge(true)}>Fusionner</button>}
            <button className="ghost" onClick={() => setSel(new Set())}>
              Désélectionner
            </button>
          </>
        )}
        {hasField && (
          <button onClick={extract}>
            Extraire de la shotlist{cast.unknown.length ? ` (${cast.unknown.length} nouveau${cast.unknown.length > 1 ? 'x' : ''})` : ''}
          </button>
        )}
        <button onClick={() => update((d) => void d.characters.unshift(makeCharacter('Nouveau personnage')))}>Ajouter un personnage</button>
      </div>

      <section className="cast-plan" aria-label="Planning des comédiens">
        <h2 className="sect-title pad-x">Planning des comédiens</h2>
        <div className="table-wrap flat">
          <table className="grid matrix">
            <thead>
              <tr>
                <th>Personnage</th>
                <th>Joué par</th>
                {p.days.map((d, i) => (
                  <th key={d.id}>{dayTitle(d, i)}</th>
                ))}
                <th>Non planifiés</th>
              </tr>
            </thead>
            <tbody>
              {p.characters.map((c) => {
                const days = sched.get(c.id) ?? [];
                const planned = new Set(days.flatMap((a) => a.shotIds));
                const rest = (cast.byChar.get(c.id) ?? []).filter((id) => !planned.has(id) && !p.shots.find((s) => s.id === id)?.skipped).length;
                return (
                  <tr key={c.id}>
                    <td className="strong">{c.name}</td>
                    <td>{c.actor || <span className="muted">—</span>}</td>
                    {p.days.map((d) => {
                      const a = days.find((x) => x.dayId === d.id);
                      return (
                        <td key={d.id} className={a ? 'on-day' : 'muted'}>
                          {a ? (
                            <>
                              {timed && a.start !== null ? `${fmtMin(a.start)}–${fmtMin(a.end!)}` : '✓'}
                              <span className="muted small-txt">
                                {' '}
                                {a.shotIds.length} plan{a.shotIds.length > 1 ? 's' : ''}
                              </span>
                            </>
                          ) : (
                            '—'
                          )}
                        </td>
                      );
                    })}
                    <td>{rest || <span className="muted">0</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <div className="cards">
        {visible.map((c) => (
          <CharacterCard
            key={c.id}
            c={c}
            selected={sel.has(c.id)}
            onToggle={() => toggle(c.id)}
            onDelete={() =>
              ask(`Supprimer ${c.name} ?`, <p>Le personnage, son comédien et ses costumes sont effacés. Une prochaine extraction le recréera s’il figure encore dans la shotlist.</p>, () => {
                update((d) => void (d.characters = d.characters.filter((x) => x.id !== c.id)));
              }, 'Supprimer', true)
            }
            days={sched.get(c.id) ?? []}
            onSheet={() => setSheet(c.id)}
          />
        ))}
      </div>
      {sheet && <PersonSheetDialog characterId={sheet} onClose={() => setSheet(null)} />}
      {merge && (
        <MergeCast
          names={ordered.map((id) => p.characters.find((c) => c.id === id)!.name)}
          onClose={() => setMerge(false)}
          onMerge={(name) => {
            update((d) => void (d.characters = mergeCharacters(d.characters, ordered, name)));
            setSel(new Set());
            notify('Personnages fusionnés');
          }}
        />
      )}
      {node}
    </div>
  );
}

function CharacterCard({ c, selected, onToggle, onDelete, onSheet, days }: { c: Character; selected: boolean; onToggle: () => void; onDelete: () => void; onSheet: () => void; days: ReturnType<typeof actorSchedule> extends Map<string, infer V> ? V : never }) {
  const { p, cast, shots } = useDerived();
  const update = useStore((s) => s.update);
  const edit = (fn: (x: Character) => void) => update((d) => fn(d.characters.find((x) => x.id === c.id)!));
  const editCostume = (id: string, fn: (k: Costume) => void) => edit((x) => fn(x.costumes.find((k) => k.id === id)!));
  const shotIds = cast.byChar.get(c.id) ?? [];
  const sceneIds = [...new Set(shotIds.map((id) => shots.get(id)?.sceneId).filter((x): x is string => !!x))];
  const allScenes = orderedScenes(p);
  const seconds = shotIds.reduce((a, id) => a + (shots.get(id)?.screenSec ?? 0), 0);
  const timed = p.settings.planningMode === 'timed';
  const planned = new Set(days.flatMap((a) => a.shotIds));
  const unplanned = shotIds.filter((id) => !planned.has(id) && !shots.get(id)?.skipped);

  return (
    <article className={`card char ${selected ? 'sel' : ''}`} aria-label={`Personnage ${c.name}`}>
      <div className="char-head">
        <input type="checkbox" aria-label={`Sélectionner ${c.name}`} checked={selected} onChange={onToggle} />
        <DraftInput className="char-name" aria-label="Nom du personnage" value={c.name} onCommit={(v) => edit((x) => (x.name = v.trim() || x.name))} />
        <button className="icon danger" aria-label={`Supprimer ${c.name}`} onClick={onDelete}>
          ✕
        </button>
      </div>
      <p className="muted small-txt">
        {shotIds.length} plan{shotIds.length > 1 ? 's' : ''}, {sceneIds.length} scène{sceneIds.length > 1 ? 's' : ''}
        {seconds ? `, ${fmtSec(seconds)} à l’écran` : ''}
        {shotIds.length > 0 && ` · plans ${shotIds.map((id) => shots.get(id)?.label).join(', ')}`}
      </p>
      <div className="grid2">
        <label className="fld">
          Joué par
          <DraftInput aria-label={`Comédien de ${c.name}`} value={c.actor} placeholder="Nom du comédien" onCommit={(v) => edit((x) => (x.actor = v.trim()))} />
        </label>
        <label className="fld">
          Contact
          <DraftInput aria-label={`Contact de ${c.name}`} value={c.contact} placeholder="Téléphone, mail" onCommit={(v) => edit((x) => (x.contact = v.trim()))} />
        </label>
      </div>
      <label className="fld">
        Aussi écrit dans la shotlist
        <DraftInput
          aria-label={`Autres noms de ${c.name}`}
          value={c.aliases.filter((a) => a !== c.name).join(', ')}
          placeholder="P1, la voisine…"
          onCommit={(v) => edit((x) => (x.aliases = v.split(',').map((a) => a.trim()).filter(Boolean)))}
        />
      </label>

      <div className="sub">
        <h3>Costumes</h3>
        {c.costumes.map((k) => (
          <div className="costume" key={k.id} aria-label={`Costume ${k.name}`}>
            <div className="row tight">
              <DraftInput className="grow" aria-label="Nom du costume" value={k.name} onCommit={(v) => editCostume(k.id, (x) => (x.name = v.trim() || x.name))} />
              <select className={`pstatus ${k.status}`} aria-label={`Statut du costume ${k.name}`} value={k.status} onChange={(e) => editCostume(k.id, (x) => (x.status = e.target.value as PropStatus))}>
                {PROP_STATUS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
              <button className="icon danger" aria-label={`Supprimer le costume ${k.name}`} onClick={() => edit((x) => (x.costumes = x.costumes.filter((y) => y.id !== k.id)))}>
                ✕
              </button>
            </div>
            <div className="row tight wrap">
              <span className="muted small-txt">Scènes :</span>
              {allScenes
                .filter((sc) => sceneIds.includes(sc.id) || k.sceneIds.includes(sc.id))
                .map((sc) => {
                  const on = k.sceneIds.includes(sc.id);
                  return (
                    <button
                      key={sc.id}
                      className={`chip small ${on ? 'on' : ''}`}
                      aria-pressed={on}
                      title={sc.title}
                      onClick={() => editCostume(k.id, (x) => (x.sceneIds = on ? x.sceneIds.filter((y) => y !== sc.id) : [...x.sceneIds, sc.id]))}
                    >
                      {sc.label}
                    </button>
                  );
                })}
              {!allScenes.length && <span className="muted small-txt">crée des scènes dans Découpage</span>}
            </div>
          </div>
        ))}
        <button className="small" onClick={() => edit((x) => void x.costumes.push(makeCostume(`Costume ${x.costumes.length + 1}`)))}>
          Ajouter un costume
        </button>
      </div>

      <div className="sub">
        <div className="row tight">
          <h3 className="grow">Journées de tournage</h3>
          {days.length > 0 && (
            <button className="small" aria-label={`Feuille de service de ${c.actor || c.name}`} onClick={onSheet}>
              Feuille de service
            </button>
          )}
        </div>
        {!days.length && !unplanned.length && <p className="muted small-txt">Aucun plan pour l’instant.</p>}
        <ul className="plain">
          {days.map((a) => (
            <li key={a.dayId}>
              <b>{dayTitle(p.days[a.dayIndex], a.dayIndex)}</b>
              {timed && a.start !== null && ` · ${fmtMin(a.start)}–${fmtMin(a.end!)}`}
              <span className="muted"> · plans {a.shotIds.map((id) => shots.get(id)?.label).join(', ')}</span>
            </li>
          ))}
          {unplanned.length > 0 && (
            <li className="muted">
              Pas encore planifiés : {unplanned
                .map((id) => shots.get(id)?.label ?? '?')
                .sort(compareLabels)
                .join(', ')}
            </li>
          )}
        </ul>
      </div>
      <label className="fld">
        Notes
        <DraftText rows={2} aria-label={`Notes sur ${c.name}`} value={c.notes} onCommit={(v) => edit((x) => (x.notes = v))} />
      </label>
    </article>
  );
}

function MergeCast({ names, onClose, onMerge }: { names: string[]; onClose: () => void; onMerge: (name: string) => void }) {
  const [name, setName] = useState(names[0]);
  return (
    <Modal
      title={`Fusionner ${names.length} personnages`}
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
      <p className="note">Les autres noms deviennent des variantes : « P1 » et « Léa » désignent alors le même personnage dans toute la shotlist.</p>
      <label className="fld">
        Nom du personnage fusionné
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
