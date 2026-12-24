import { DurationInput, SceneSelect, SHIFT_LABEL } from '../components/scenes';
import { DraftInput, FieldInput, RatingBadge, useConfirm } from '../components/ui';
import type { TimeShift } from '../model/types';
import { CameraButton } from '../components/camera';
import { bestRank, takeSummary } from '../model/numbering';
import { deleteShots, insertShotAfter } from '../model/ops';
import { PROP_STATUS_LABEL } from '../model/props';
import { STATUS_LABEL } from '../model/schedule';
import { useDerived } from '../store/derived';
import { useStore } from '../store/store';

export function ShotPanel({ shotId, onClose, onOpen }: { shotId: string; onClose: () => void; onOpen: (id: string) => void }) {
  const { p, N, takes, status, cast, rush } = useDerived();
  const update = useStore((s) => s.update);
  const { ask, node } = useConfirm();
  const i = p.shots.findIndex((s) => s.id === shotId);
  const s = p.shots[i];
  if (!s) return null;
  const edit = (fn: (x: typeof s) => void) => update((d) => fn(d.shots.find((x) => x.id === shotId)!));
  const props = p.props.filter((x) => x.shotIds.includes(shotId));
  const st = status.get(shotId)!;

  return (
    <aside className="pane side-panel" aria-label={`Plan ${s.label}`}>
      <div className="panel-head">
        <div className="row tight">
          <button onClick={() => onOpen(p.shots[i - 1].id)} disabled={i <= 0} aria-label="Plan précédent">
            ‹
          </button>
          <button onClick={() => onOpen(p.shots[i + 1].id)} disabled={i >= p.shots.length - 1} aria-label="Plan suivant">
            ›
          </button>
        </div>
        <h2>Plan {s.label}</h2>
        <CameraButton shotId={shotId} label={s.label} />
        <button className="ghost" onClick={onClose} aria-label="Fermer la fiche">
          Fermer
        </button>
      </div>
      <div className="panel-body">
        <div className="grid2">
          <label className="fld">
            Numéro
            <DraftInput value={s.label} onCommit={(v) => edit((x) => (x.label = v.trim() || x.label))} />
          </label>
          {p.settings.planningMode === 'timed' && (
          <label className="fld">
            Temps de tournage (min)
            <DraftInput
              inputMode="numeric"
              placeholder={`${p.settings.defaultShootMin} par défaut`}
              value={s.shootMin == null ? '' : String(s.shootMin)}
              onCommit={(v) => edit((x) => (x.shootMin = v.trim() === '' ? null : Math.max(0, Number(v) || 0)))}
            />
          </label>
          )}
        </div>
        <div className="grid2">
          <label className="fld">
            Scène
            <SceneSelect value={s.sceneId} onChange={(v) => edit((x) => (x.sceneId = v))} label="Scène du plan" />
          </label>
          <label className="fld">
            Durée à l’écran (s ou mm:ss)
            <DurationInput className="" label="Durée à l’écran" value={s.screenSec} onChange={(v) => edit((x) => (x.screenSec = v))} />
          </label>
          <label className="fld">
            Temporalité
            <select value={s.timeShift} onChange={(e) => edit((x) => (x.timeShift = e.target.value as TimeShift))}>
              {(Object.keys(SHIFT_LABEL) as TimeShift[]).map((k) => (
                <option key={k} value={k}>
                  {SHIFT_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="row">
          <span className={`status ${st}`}>{STATUS_LABEL[st]}</span>
          <label className="check">
            <input type="checkbox" checked={s.done} onChange={(e) => edit((x) => (x.done = e.target.checked))} /> Dans la boîte
          </label>
          <label className="check">
            <input type="checkbox" checked={s.skipped} onChange={(e) => edit((x) => (x.skipped = e.target.checked))} /> Abandonné
          </label>
        </div>
        {p.fields.map((f) => (
          <label key={f.id} className="fld">
            {f.name}
            <FieldInput field={f} value={s.values[f.id]} onChange={(v) => edit((x) => (x.values[f.id] = v))} />
          </label>
        ))}

        {(cast.byShot.get(shotId)?.length ?? 0) > 0 && (
          <div className="sub">
            <h3>Personnages</h3>
            <ul className="plain">
              {cast.byShot.get(shotId)!.map((cid) => {
                const c = p.characters.find((x) => x.id === cid)!;
                return (
                  <li key={cid}>
                    {c.name}
                    {c.actor && <span className="muted"> joué par {c.actor}</span>}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {props.length > 0 && (
          <div className="sub">
            <h3>Accessoires</h3>
            <ul className="plain">
              {props.map((x) => (
                <li key={x.id}>
                  {x.name} <span className={`pstatus ${x.status}`}>{PROP_STATUS_LABEL[x.status]}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="sub">
          <h3>Prises</h3>
          {(N.shotTakes[shotId] ?? []).length === 0 ? (
            <p className="muted">Aucune prise pour l’instant.</p>
          ) : (
            <ul className="plain takes">
              {(N.shotTakes[shotId] ?? []).map((id) => {
                const t = takes.get(id)!;
                const f = N.files[id] ?? {};
                return (
                  <li key={id}>
                    <RatingBadge rank={bestRank(t)}>{N.takeIndex[id][shotId]}</RatingBadge>{' '}
                    <span className="file">{p.devices.filter((d) => f[d.id]).map((d) => rush.real[id]?.[d.id]?.join(', ') ?? f[d.id].name).join(' / ')}</span>{' '}
                    <span className="muted">{takeSummary(t)}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="row panel-foot">
          <button
            onClick={() =>
              update((d) => onOpen(insertShotAfter(d, shotId).id))
            }
          >
            Insérer un plan après
          </button>
          <button onClick={() => update((d) => void (i > 0 && d.shots.splice(i - 1, 0, d.shots.splice(i, 1)[0])))} disabled={i <= 0}>
            Monter
          </button>
          <button onClick={() => update((d) => void (i < d.shots.length - 1 && d.shots.splice(i + 1, 0, d.shots.splice(i, 1)[0])))} disabled={i >= p.shots.length - 1}>
            Descendre
          </button>
          <button
            className="danger"
            onClick={() =>
              ask(`Supprimer le plan ${s.label} ?`, <p>Il est retiré du découpage, du planning et des accessoires.</p>, () => {
                onClose();
                update((d) => deleteShots(d, [shotId]));
              }, 'Supprimer', true)
            }
          >
            Supprimer
          </button>
        </div>
      </div>
      {node}
    </aside>
  );
}
