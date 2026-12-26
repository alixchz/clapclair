import { useMemo, useState, type ReactNode } from 'react';
import { KeyProps } from '../components/keyprops';
import { TakeEditor } from '../components/takes';
import { Empty, Modal, RatingBadge, useConfirm } from '../components/ui';
import { fmtSec } from '../model/cast';
import { valueText } from '../model/exports';
import { bestRank } from '../model/numbering';
import * as R from '../model/rush';
import { isWrapped } from '../model/schedule';
import type { Device, Project, Rush, Shot } from '../model/types';
import { describeFiles } from '../lib/media';
import { useDerived } from '../store/derived';
import { useStore } from '../store/store';

const hms = (t: number) => new Date(t).toLocaleTimeString('fr-FR');
const dayOf = (t: number) => new Date(t).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const pl = (n: number, one: string, many = one + 's') => `${n} ${n > 1 ? many : one}`;
const signed = (s: number) => {
  const a = Math.abs(s);
  const txt = a < 60 ? `${a} s` : a < 3600 ? `${Math.floor(a / 60)} min ${String(a % 60).padStart(2, '0')}` : `${Math.floor(a / 3600)} h ${String(Math.floor((a % 3600) / 60)).padStart(2, '0')}`;
  return (s < 0 ? '−' : '+') + txt;
};

export function Derush() {
  const { p } = useDerived();
  const [open, setOpen] = useState<string | null>(null);
  const rush = p.rushes.find((r) => r.id === open);
  return <div className="pane main-pane derush">{rush ? <RushSheet key={rush.id} rush={rush} onBack={() => setOpen(null)} /> : <DeviceList onOpen={setOpen} />}</div>;
}

/* ---------- Devices and their rushes ---------- */

function DeviceList({ onOpen }: { onOpen: (id: string) => void }) {
  const { p, N, rush: ix, shots } = useDerived();
  const update = useStore((s) => s.update);
  const { ask, node } = useConfirm();
  // All takes checked, but the shot was never marked in the can.
  const forgotten = p.shots.filter((s) => !s.done && !s.skipped && N.shotTakes[s.id]?.length && N.shotTakes[s.id].every((id) => ix.takes.has(id)));
  return (
    <>
      <p className="note derush-intro">
        Choisis le dossier où tu as copié une carte : ClapClair lit les noms, les dates et les durées, et les compare aux prises notées. Les vidéos restent sur ton ordinateur.
      </p>
      {forgotten.length > 0 && (
        <div className="notice row">
          <span className="grow">
            Toutes les prises sont dérushées, mais {forgotten.length > 1 ? 'ces plans ne sont pas marqués' : 'ce plan n’est pas marqué'} « dans la boîte » : <b>{forgotten.map((s) => s.label).join(', ')}</b>
          </span>
          <button onClick={() => update((d) => forgotten.forEach((s) => (d.shots.find((x) => x.id === s.id)!.done = true)))}>{forgotten.length > 1 ? 'Les marquer' : 'Le marquer'} dans la boîte</button>
        </div>
      )}
      <div className="derush-devices">
        {p.devices.map((d) => {
          const left = R.pendingCount(p, ix, d.id);
          const total = p.events.filter((e) => e.k === 'take' && e.devices.includes(d.id)).length;
          const list = p.rushes.filter((r) => r.deviceId === d.id);
          return (
            <section key={d.id} className="derush-dev" aria-label={`Dérushage ${d.name}`}>
              <div className="row">
                <h2 className="grow">{d.name}</h2>
                <NewRush device={d} onCreated={onOpen} />
              </div>
              <p className={left || !total ? 'muted' : 'good-txt'}>{!total ? 'Aucune prise notée.' : left ? `${pl(total - left, 'prise dérushée', 'prises dérushées')} sur ${total}` : `Les ${total} prises sont dérushées.`}</p>
              <ul className="plain rush-list">
                {list.map((r) => (
                  <RushLine
                    key={r.id}
                    rush={r}
                    onOpen={() => onOpen(r.id)}
                    onDelete={() =>
                      ask(
                        `Supprimer le dérush « ${r.folder} » ?`,
                        <p>Ses prises ne seront plus marquées dérushées. Les corrections déjà faites dans le journal sont conservées, et tes fichiers ne sont pas touchés.</p>,
                        () => update((x) => void (x.rushes = x.rushes.filter((y) => y.id !== r.id))),
                        'Supprimer',
                        true,
                      )
                    }
                  />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      {!shots.size && (
        <Empty>
          <p>Importe d’abord ta shotlist et note des prises dans Tournage.</p>
        </Empty>
      )}
      {node}
    </>
  );
}

function RushLine({ rush, onOpen, onDelete }: { rush: Rush; onOpen: () => void; onDelete: () => void }) {
  const { p, N } = useDerived();
  const c = useMemo(() => R.matchRush(p, rush, N).counts, [p, rush, N]);
  return (
    <li className="rush-line">
      <button className="rush-open" onClick={onOpen}>
        <b>{rush.folder}</b>
        <span className="muted small-txt">
          {dayOf(rush.createdAt)}, {pl(c.files, 'fichier')}
        </span>
        {rush.savedAt && !c.check && !c.todo ? <span className="status derushed">Traité</span> : c.check ? <span className="status warnst">{c.check} à vérifier</span> : <span className="status">En cours</span>}
      </button>
      <button className="icon" aria-label={`Supprimer le dérush ${rush.folder}`} onClick={onDelete}>
        ✕
      </button>
    </li>
  );
}

function NewRush({ device, onCreated }: { device: Device; onCreated: (id: string) => void }) {
  const update = useStore((s) => s.update);
  const notify = useStore((s) => s.notify);
  const [busy, setBusy] = useState<string | null>(null);
  const read = async (list: File[]) => {
    if (!list.length) return notify('Ce dossier est vide');
    // Headers are only worth reading on recordings.
    const media = list.filter((f) => R.isMedia(f.name));
    if (!media.length) return notify('Aucune vidéo ni aucun son dans ce dossier');
    setBusy(`0 / ${media.length}`);
    try {
      const raw = await describeFiles(media, (n) => (n % 10 === 0 || n === media.length) && setBusy(`${n} / ${media.length}`));
      const { files, other } = R.buildFiles(raw, device);
      const project = useStore.getState().project!;
      const { fresh, known } = R.splitKnown(project, device.id, files);
      if (!fresh.length) return notify('Tous les fichiers de ce dossier sont déjà dans un dérush de cet appareil');
      const r = R.makeRush(device.id, (list[0].webkitRelativePath || '').split('/')[0] || 'Dossier', fresh);
      update((d) => void d.rushes.push(r));
      const left = other + list.length - media.length;
      notify([pl(fresh.length, 'fichier lu', 'fichiers lus'), known && `${known} déjà dans un autre dérush`, left && pl(left, 'autre fichier laissé de côté', 'autres fichiers laissés de côté')].filter(Boolean).join(', '));
      onCreated(r.id);
    } finally {
      setBusy(null);
    }
  };
  return (
    <label className={`file-btn primary ${busy ? 'busy' : ''}`} title="Le navigateur peut parler d’importer les fichiers : rien n’est envoyé, seuls les noms, dates et durées sont lus.">
      <input
        type="file"
        multiple
        // Folder picker: not in React's typings.
        {...{ webkitdirectory: '' }}
        disabled={!!busy}
        aria-label={`Nouveau dérush ${device.name}`}
        onChange={(e) => {
          const list = [...(e.target.files ?? [])];
          e.target.value = '';
          void read(list);
        }}
      />
      <span>{busy ? `Lecture ${busy}` : 'Nouveau dérush'}</span>
    </label>
  );
}

/* ---------- One rush ---------- */

type Filter = 'all' | 'check' | 'todo' | 'done';

const SOURCE: Record<R.TimeSource, string> = {
  name: 'l’heure écrite dans les noms',
  meta: 'l’heure enregistrée dans les fichiers',
  metaEnd: 'l’heure enregistrée dans les fichiers',
  mtime: 'la date des fichiers',
};

function RushSheet({ rush, onBack }: { rush: Rush; onBack: () => void }) {
  const { p, N, shots } = useDerived();
  const update = useStore((s) => s.update);
  const notify = useStore((s) => s.notify);
  const device = p.devices.find((d) => d.id === rush.deviceId)!;
  const m = useMemo(() => R.matchRush(p, rush, N), [p, rush, N]);
  const [filter, setFilter] = useState<Filter>('all');
  const [clarify, setClarify] = useState<string | null>(null);
  const [take, setTake] = useState<string | null>(null);
  const { ask, node } = useConfirm();
  const { counts: c } = m;
  const roots = m.rows.filter((r) => r.state === 'check' && r.doubt !== 'follow');
  const shifted = c.check - roots.length;
  const guessed = m.rows.filter((r) => r.doubt === 'order' && r.state === 'check');
  const sure = m.rows.filter((r) => r.state === 'todo');
  const shown = m.rows.filter((r) => filter === 'all' || (filter === 'done' ? r.state === 'ok' || r.state === 'fixed' : r.state === filter));
  const complete = !c.check && !c.todo;
  const saved = !!rush.savedAt && complete;
  const current = clarify ? m.rows.find((r) => r.key === clarify) : undefined;
  const edit = (fn: (r: Rush) => void) => update((d) => fn(d.rushes.find((r) => r.id === rush.id)!));

  return (
    <>
      <div className="toolbar">
        <button onClick={onBack}>← Appareils</button>
        <h2>
          {device.name} <span className="muted">· {rush.folder}</span>
        </h2>
        {saved && <span className="status derushed">Traité</span>}
        <span className="grow" />
        {(Object.keys(rush.links).length > 0 || rush.removed.length > 0 || rush.lost.length > 0) && !saved && (
          <button
            onClick={() =>
              ask(
                'Recommencer ce dérush ?',
                <p>
                  Les validations et les corrections sont annulées, y compris les prises ajoutées au journal depuis ce dérush, avec leurs notes. Les fichiers restent dans la liste et sont rapprochés à neuf.
                  {rush.removed.some((g) => !g.back) && ' Les prises déjà retirées à cet appareil avant cette version ne sont pas rétablies.'}
                </p>,
                () => {
                  update((d) => R.restartRush(d, rush.id));
                  notify('Dérush recommencé');
                },
                'Recommencer',
                true,
              )
            }
          >
            Recommencer
          </button>
        )}
        {sure.length > 0 && (
          <button
            className={c.check ? '' : 'primary'}
            onClick={() => {
              update((d) => R.validateRows(d, rush.id, sure));
              notify(`${pl(sure.length, 'fichier validé', 'fichiers validés')}`);
            }}
          >
            Valider {sure.length > 1 ? `les ${sure.length} fichiers sûrs` : 'le fichier sûr'}
          </button>
        )}
        {saved ? (
          <button onClick={() => edit((r) => (r.savedAt = null))}>Rouvrir</button>
        ) : (
          <button
            className={complete ? 'primary' : ''}
            disabled={!complete}
            title={complete ? undefined : 'Possible une fois tous les fichiers validés'}
            onClick={() => {
              edit((r) => (r.savedAt = Date.now()));
              notify('Dérush enregistré');
              onBack();
            }}
          >
            Enregistrer le dérush
          </button>
        )}
      </div>

      <div className="derush-sum" aria-label="Avancement du dérush">
        <div className="derush-bar" role="img" aria-label={`${c.ok} validés, ${c.todo} à valider, ${c.check} à vérifier`}>
          <span className="b-ok" style={{ flexGrow: c.ok }} />
          <span className="b-todo" style={{ flexGrow: c.todo }} />
          <span className="b-check" style={{ flexGrow: c.check }} />
        </div>
        <div className="seg" role="group" aria-label="Filtrer les fichiers">
          {(
            [
              ['all', 'Tous', m.rows.length],
              ['check', 'À vérifier', c.check],
              ['todo', 'À valider', c.todo],
              ['done', 'Validés', c.ok],
            ] as [Filter, string, number][]
          ).map(([id, label, n]) => (
            <button key={id} className={filter === id ? 'on' : ''} aria-pressed={filter === id} onClick={() => setFilter(id)}>
              {label} <span className="count">{n}</span>
            </button>
          ))}
        </div>
        <p className="note">
          {m.source
            ? `Rapproché par l’ordre d’enregistrement et ${SOURCE[m.source]}${m.clock && Math.abs(m.clock) > 1 ? ` (horloge de l’appareil : ${signed(m.clock)})` : ''}.`
            : m.badTimes
              ? 'Les dates des fichiers ne correspondent pas aux heures des prises (dates perdues à la copie ?). Rapproché par l’ordre et les numéros seulement : vérifie quelques fichiers.'
              : 'Rapproché par l’ordre et les numéros.'}
        </p>
        {roots.length > 0 && (
          <div className="derush-next">
            <span>
              <b>{pl(roots.length, 'point à éclaircir', 'points à éclaircir')}</b>
              {shifted > 0 && ` : ${pl(shifted, 'fichier décalé en dépend', 'fichiers décalés en dépendent')} et se remettra en place ensuite`.replace('remettra', shifted > 1 ? 'remettront' : 'remettra')}
            </span>
            <button className="warn-btn" onClick={() => setClarify(roots[0].key)}>
              Clarifier {roots[0].file?.name ?? `${roots[0].expected} attendu`}
            </button>
          </div>
        )}
        {guessed.length > 0 && (
          <div className="derush-next">
            <span>
              {pl(guessed.length, 'fichier associé', 'fichiers associés')} seulement par ordre d’enregistrement : vérifie avant de confirmer.
            </span>
            {guessed.length > 1 && (
              <button
                onClick={() => {
                  update((d) => R.confirmOrder(d, rush.id, guessed));
                  notify(`${guessed.length} associations confirmées`);
                }}
              >
                Confirmer les {guessed.length} associations
              </button>
            )}
          </div>
        )}
        {(m.orderable || rush.byOrder === false) && !saved && (
          <label className="check">
            <input type="checkbox" checked={rush.byOrder !== false} onChange={(e) => edit((r) => (r.byOrder = e.target.checked))} /> Associer par ordre ce qui reste
          </label>
        )}
        {m.segments.length > 1 && (
          <div className="row tight" role="group" aria-label="Prises attendues dans ce dossier">
            <span className="muted small-txt">Prises attendues dans ce dossier :</span>
            {m.segments.map((s) => (
              <button
                key={s.key}
                className={`chip ${s.on ? 'on' : ''}`}
                aria-pressed={s.on}
                onClick={() => {
                  const next = m.segments.filter((x) => (x.key === s.key ? !x.on : x.on)).map((x) => x.key);
                  edit((r) => (r.scope = next));
                }}
              >
                {dayOf(s.t)}, carte {s.card} ({s.events.length})
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="derush-scroll">
        <table className="derush-table" aria-label="Fichiers du dérush">
          <thead>
            <tr>
              <th>Fichier</th>
              <th>Heure notée</th>
              <th>Plan</th>
              <th>Contenu</th>
              <th>Notes</th>
              <th>État</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <Row key={r.key} r={r} rows={m.rows} onOpenTake={setTake} onClarify={() => setClarify(r.key)} onValidate={() => update((d) => (r.doubt === 'order' ? R.confirmOrder(d, rush.id, [r]) : R.validateRows(d, rush.id, [r])))} onClear={() => update((d) => R.clearDecision(d, rush.id, r))} />
            ))}
            {!shown.length && (
              <tr>
                <td colSpan={7} className="muted pad">
                  {filter === 'check' ? 'Rien à vérifier.' : 'Aucun fichier.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {take && (
        <Modal title="Prise" wide onClose={() => setTake(null)} actions={<button className="primary" onClick={() => setTake(null)}>Fermer</button>}>
          <TakeEditor takeId={take} />
        </Modal>
      )}
      {node}
      {current && <Clarify key={current.key} rush={rush} device={device} row={current} rows={m.rows} shots={shots} onClose={() => setClarify(null)} />}
    </>
  );
}

const FIXED: Record<string, string> = {
  confirm: 'Vérifié à la main',
  take: 'Prise oubliée, ajoutée',
  attach: 'Rattaché à la prise',
  extra: 'Prise vide oubliée, ajoutée',
  part: 'Suite de la prise précédente',
  ignore: 'Ignoré',
  lost: 'Fichier perdu',
};

/** The file whose doubt explains the shifted numbers of this row. */
function culprit(rows: R.RushRow[], r: R.RushRow): R.RushRow | undefined {
  return rows
    .slice(0, rows.indexOf(r))
    .reverse()
    .find((x) => x.state === 'check' && x.doubt !== 'follow');
}

function why(r: R.RushRow, rows: R.RushRow[]): ReactNode {
  switch (r.doubt) {
    case 'excess':
      if (r.suggest) return 'Pas noté sur cet appareil, mais une prise a eu lieu à ce moment-là';
      return r.hint === 'extra' ? `Fichier non noté, ${Math.max(1, Math.round(r.file!.dur!))} s : sans doute une prise vide` : 'Fichier en trop : personne ne l’a noté';
    case 'missing':
      return r.hint === 'lost' ? 'Fichier absent, son numéro manque : effacé ou pas copié ?' : r.hint === 'notRolling' ? 'Fichier absent, les numéros se suivent : l’appareil n’a sans doute pas tourné' : r.hint === 'noFile' ? 'Aucun fichier à cette heure : l’appareil n’a sans doute pas tourné' : 'Prise notée, mais aucun fichier';
    case 'follow': {
      const c = culprit(rows, r);
      return `Numéro décalé (${r.expected} attendu)${c ? `, à cause de ${c.file?.name ?? 'la prise sans fichier'}` : ''}`;
    }
    case 'number':
      return `Numéro décalé : ${r.expected} attendu${r.gap !== null ? ', l’heure concorde' : ''}`;
    case 'order':
      return `Associé dans l’ordre d’enregistrement${r.gap !== null ? `, à ${signed(r.gap)} de l’heure notée` : ''}`;
    case 'time':
      return `${signed(r.gap!)} par rapport à l’heure notée`;
    case 'check':
      return 'Recalage non conforme après cette prise, et aucune heure pour trancher';
    case 'blind':
      return 'Rien ne confirme l’ordre : ouvre le fichier pour vérifier';
    default:
      return null;
  }
}

function Row({ r, rows, onOpenTake, onClarify, onValidate, onClear }: { r: R.RushRow; rows: R.RushRow[]; onOpenTake: (id: string) => void; onClarify: () => void; onValidate: () => void; onClear: () => void }) {
  const { p, N, shots } = useDerived();
  const t = r.ev?.k === 'take' ? r.ev : null;
  const first = t ? shots.get(t.shots[0]) : undefined;
  const desc = p.fields.find((f) => f.role === 'description');
  const meta = r.file ? [r.t !== null ? hms(r.t) : '', r.file.dur !== null ? fmtSec(r.file.dur) : ''].filter(Boolean).join(' · ') : '';
  // An entry created from the file has no time of its own.
  const noted = r.fix === 'take' || r.fix === 'extra' ? null : (r.ev?.t ?? (r.fix === 'removed' ? r.t : null));
  const name = r.file?.name ?? `${r.expected} attendu`;
  return (
    <tr className={`dr-${r.state} ${r.doubt === 'follow' ? 'follow' : ''}`} aria-label={name}>
      <td>
        {r.file ? <span className="file">{r.file.name}</span> : <span className="muted">Aucun fichier</span>}
        {r.file && r.file.also.length > 0 && <span className="sub">+ {pl(r.file.also.length, 'piste')}</span>}
        {!r.file && <span className="sub">{r.expected} attendu</span>}
        <span className="sub">{meta}</span>
      </td>
      <td className="dr-time">
        {noted !== null ? hms(noted) : <span className="muted">–</span>}
        {noted !== null && r.gap !== null && <span className="sub">{r.gap ? `fichier ${signed(r.gap)}` : 'même heure'}</span>}
      </td>
      <td>
        {t ? (
          <button className="dr-shot" onClick={() => onOpenTake(t.id)} title="Voir et modifier les notes de cette prise">
            <b>{t.shots.length ? t.shots.map((id) => shots.get(id)?.label ?? '?').join(' + ') : 'Plan inconnu'}</b>
            {first && <span className="sub">prise {N.takeIndex[t.id][first.id]}</span>}
          </button>
        ) : r.ev ? (
          <span className="muted">Prise vide</span>
        ) : (
          <span className="muted">–</span>
        )}
      </td>
      <td className="dr-content">
        {first && (
          <>
            <KeyProps shot={first} className="pl-t" />
            {desc && <span className="clamp2">{valueText(first.values[desc.id])}</span>}
          </>
        )}
      </td>
      <td className="dr-notes">
        {t && bestRank(t) >= 0 && <RatingBadge rank={bestRank(t)} />} {t && [t.tags.join(', '), t.c].filter(Boolean).join(' ; ')}
      </td>
      <td className="dr-state">
        {r.state === 'check' ? (
          <>
            <b>À vérifier</b>
            <span className="sub">{why(r, rows)}</span>
          </>
        ) : r.state === 'fixed' ? (
          <>
            <b>Traité</b>
            <span className="sub">{r.text ?? FIXED[r.fix ?? '']}</span>
          </>
        ) : r.state === 'ok' ? (
          <b className="good-txt">✓ Validé</b>
        ) : (
          <span className="muted">Correspond</span>
        )}
      </td>
      <td className="dr-act">
        {r.state === 'todo' && <button onClick={onValidate}>Valider</button>}
        {r.state === 'check' && (
          <>
          {r.doubt === 'order' && <button onClick={onValidate}>Confirmer</button>}{' '}
          <button className="warn-btn" onClick={onClarify}>
            Clarifier
          </button>
          </>
        )}
        {(r.state === 'todo' || r.state === 'ok') && (
          <button className="ghost small" onClick={onClarify} aria-label={`Corriger ${name}`}>
            Corriger
          </button>
        )}
        {r.undo && (
          <button className="ghost small" onClick={onClear} aria-label={`Revoir ${name}`}>
            Revoir
          </button>
        )}
      </td>
    </tr>
  );
}

/* ---------- Clearing a doubt ---------- */

function Clarify({ rush, device, row, rows, shots, onClose }: { rush: Rush; device: Device; row: R.RushRow; rows: R.RushRow[]; shots: Map<string, Shot>; onClose: () => void }) {
  const { p, N } = useDerived();
  const update = useStore((s) => s.update);
  const notify = useStore((s) => s.notify);
  const [step, setStep] = useState<null | 'take' | 'other'>(null);
  const name = row.file?.name ?? `${row.expected} attendu`;
  const run = (fn: (d: Project) => void, msg: string) => {
    update(fn);
    notify(msg);
    onClose();
  };
  const takeName = (id: string) => {
    const e = p.events.find((x) => x.id === id);
    if (e?.k !== 'take') return 'prise vide';
    return e.shots.length ? e.shots.map((s) => `plan ${shots.get(s)?.label ?? '?'}, prise ${N.takeIndex[id][s]}`).join(' + ') : 'plan inconnu';
  };
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  const c = row.doubt === 'follow' ? culprit(rows, row) : undefined;
  const others = row.ev?.k === 'take' ? row.ev.devices.filter((x) => x !== device.id) : [];
  const prev = row.file ? R.previousEvent(rows, row) : null;

  // Device ticked by mistake for a while: clear all those takes at once.
  const idle = rows.filter((r) => (r.doubt === 'missing' || r.doubt === 'order') && r.state === 'check' && r.ev?.k === 'take' && r.ev.devices.length > 1);

  const what = row.ev ? cap(takeName(row.ev.id)) : '';
  const only = row.ev && others.length > 0 && (
    <button key="o" onClick={() => run((d) => R.removeWrong(d, rush.id, row, `${what} : ${device.name} n’a pas tourné`, false), `${device.name} retiré de cette prise`)}>
      <b>{device.name} n’a pas tourné</b>
      <span className="note">La prise existe sur {others.map((id) => p.devices.find((d) => d.id === id)?.name).join(', ')}, mais pas ici.</span>
    </button>
  );
  const all = others.length > 0 && idle.length > 1 && (
    <button
      key="a"
      onClick={() => run((d) => idle.forEach((r) => R.removeWrong(d, rush.id, r, `${cap(takeName(r.ev!.id))} : ${device.name} n’a pas tourné`, false)), `${device.name} retiré de ${idle.length} prises`)}
    >
      <b>
        {device.name} n’a tourné sur aucune des {idle.length} prises sans fichier sûr
      </b>
      <span className="note">{idle.map((r) => takeName(r.ev!.id)).join(' ; ')}</span>
    </button>
  );

  let body: ReactNode;
  if (!row.file) {
    const isTake = row.ev!.k === 'take';
    const wrong = (
      <button key="w" onClick={() => run((d) => R.removeWrong(d, rush.id, row, `${what} : notée à tort, retirée`, true), 'Retirée du journal')}>
        <b>{isTake ? 'Prise notée à tort' : 'Prise vide notée à tort'}</b>
        <span className="note">{others.length ? 'Elle n’a jamais eu lieu : retirée du journal pour tous les appareils.' : 'Rien n’a été enregistré : retirée du journal.'}</span>
      </button>
    );
    const lost = (
      <button key="l" onClick={() => run((d) => R.markLost(d, rush.id, row.ev!.id), 'Noté comme perdu')}>
        <b>Le fichier est perdu</b>
        <span className="note">Effacé ou resté sur la carte. La prise reste notée.</span>
      </button>
    );
    body = (
      <>
        <p>
          {what}, notée à {hms(row.ev!.t)}. {why(row, rows)}
        </p>
        <div className="stack">{row.hint === 'lost' ? [lost, only, all, wrong] : [only, all, wrong, lost]}</div>
      </>
    );
  } else if (step === 'take') {
    body = <ForgottenTake rush={rush} device={device} row={row} rows={rows} onDone={(fn) => run(fn, 'Prise ajoutée au journal')} />;
  } else if (step === 'other') {
    body = <OtherTake rush={rush} row={row} label={takeName} onDone={(fn) => run(fn, 'Fichier rattaché')} />;
  } else {
    const real = (
      <button key="t" onClick={() => setStep('take')}>
        <b>Vraie prise oubliée</b>
        <span className="note">Personne n’avait lancé la prise dans ClapClair : tu choisis le plan.</span>
      </button>
    );
    const empty = (
      <button key="e" onClick={() => run((d) => R.addForgottenExtra(d, rush.id, rows, row), 'Prise vide ajoutée au journal')}>
        <b>Prise à blanc oubliée</b>
        <span className="note">Faux départ ou test : ajoutée au journal, les numéros suivants se recalent.</span>
      </button>
    );
    body = (
      <>
        <p>
          {row.ev && `${cap(takeName(row.ev.id))}. `}
          {why(row, rows)}
        </p>
        {c && <p className="notice">Commence par clarifier {c.file?.name ?? 'la prise sans fichier'} : les fichiers suivants se remettront sans doute en place tout seuls.</p>}
        <p className="note">
          Ouvre le fichier sur ton ordinateur pour vérifier : <span className="file">{row.file.path}</span>
        </p>
        <div className="stack">
          {row.ev && row.state === 'check' && (
            <button className="hl" onClick={() => run((d) => (row.doubt === 'order' ? R.confirmOrder(d, rush.id, [row]) : row.shift && row.doubt === 'number' ? R.recalibrate(d, rush.id, row) : R.validateRows(d, rush.id, [row])), 'Validé')}>
              <b>C’est bien cette prise</b>
              <span className="note">{row.doubt === 'number' ? 'Le journal se recale sur ce numéro, et la suite avec.' : 'Le fichier est validé.'}</span>
            </button>
          )}
          {row.suggest && (
            <button className="hl" onClick={() => run((d) => R.attachToTake(d, rush.id, row.file!.id, row.suggest!), `${device.name} ajouté à cette prise`)}>
              <b>{cap(takeName(row.suggest))}</b>
              <span className="note">Notée à {hms(p.events.find((e) => e.id === row.suggest)!.t)} sans {device.name} : l’appareil y est ajouté.</span>
            </button>
          )}
          {row.hint === 'extra' ? [empty, real] : [real, empty]}
          <button onClick={() => setStep('other')}>
            <b>C’est une autre prise déjà notée</b>
            <span className="note">Y compris une prise où {device.name} n’était pas coché.</span>
          </button>
          {!row.ev && prev && (
            <button onClick={() => run((d) => R.markPart(d, rush.id, rows, row), 'Rattaché à la prise précédente')}>
              <b>Suite du fichier précédent</b>
              <span className="note">L’appareil a coupé une longue prise en deux ({takeName(prev.id)}).</span>
            </button>
          )}
          {row.doubt === 'order' &&
            row.state === 'check' &&
            (others.length
              ? [only, all]
              : row.ev && (
                  <button onClick={() => run((d) => R.removeWrong(d, rush.id, row, `${what} : notée à tort, retirée`, true), 'Retirée du journal')}>
                    <b>{what} a été notée à tort</b>
                    <span className="note">Elle est retirée du journal, et le fichier attend une autre prise.</span>
                  </button>
                ))}
          <button onClick={() => run((d) => R.ignoreFile(d, rush.id, rows, row), 'Fichier ignoré')}>
            <b>Hors tournage</b>
            <span className="note">Le fichier est ignoré, et absent des exports.</span>
          </button>
        </div>
      </>
    );
  }
  return (
    <Modal
      title={`Clarifier ${name}`}
      onClose={onClose}
      actions={
        <>
          {step && <button onClick={() => setStep(null)}>Retour</button>}
          <button onClick={onClose}>Annuler</button>
        </>
      }
    >
      {body}
    </Modal>
  );
}

function ForgottenTake({ rush, device, row, rows, onDone }: { rush: Rush; device: Device; row: R.RushRow; rows: R.RushRow[]; onDone: (fn: (d: Project) => void) => void }) {
  const { p, status } = useDerived();
  // Most likely the same shot as the take just before.
  const before = rows
    .slice(0, rows.indexOf(row))
    .reverse()
    .find((r) => r.ev?.k === 'take')?.ev;
  const [shot, setShot] = useState(before?.k === 'take' ? before.shots[0] ?? '' : '');
  const [devs, setDevs] = useState<string[]>([device.id]);
  return (
    <>
      <label className="fld">
        Plan filmé
        <select value={shot} onChange={(e) => setShot(e.target.value)}>
          <option value="">À préciser plus tard</option>
          {p.shots.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
              {isWrapped(status.get(s.id)) ? ' (dans la boîte)' : ''}
            </option>
          ))}
        </select>
      </label>
      {p.devices.length > 1 && (
        <fieldset className="plain-set">
          <legend>Appareils qui tournaient</legend>
          {p.devices.map((d) => (
            <label key={d.id} className="check">
              <input type="checkbox" checked={devs.includes(d.id)} disabled={d.id === device.id} onChange={(e) => setDevs(e.target.checked ? [...devs, d.id] : devs.filter((x) => x !== d.id))} /> {d.name}
            </label>
          ))}
        </fieldset>
      )}
      <button className="primary" onClick={() => onDone((d) => void R.addForgottenTake(d, rush.id, rows, row, shot ? [shot] : [], devs))}>
        Ajouter la prise
      </button>
    </>
  );
}

function OtherTake({ rush, row, label, onDone }: { rush: Rush; row: R.RushRow; label: (id: string) => string; onDone: (fn: (d: Project) => void) => void }) {
  const { p } = useDerived();
  const at = row.t ?? row.ev?.t ?? 0;
  // Closest in time first: the right one is nearly always near the top.
  const list = p.events.filter((e) => (e.k === 'take' || (e.k === 'extra' && e.device === rush.deviceId)) && e.id !== row.ev?.id);
  if (at) list.sort((a, b) => Math.abs(a.t - at) - Math.abs(b.t - at));
  const [id, setId] = useState(list[0]?.id ?? '');
  const e = p.events.find((x) => x.id === id);
  const noted = e?.k === 'extra' || (e?.k === 'take' && e.devices.includes(rush.deviceId));
  return (
    <>
      <label className="fld">
        Prise correspondante
        <select value={id} onChange={(x) => setId(x.target.value)}>
          {list.map((x) => (
            <option key={x.id} value={x.id}>
              {hms(x.t)} : {label(x.id)}
              {x.k === 'take' && !x.devices.includes(rush.deviceId) ? ' (appareil non coché)' : ''}
            </option>
          ))}
        </select>
      </label>
      <button className="primary" disabled={!id} onClick={() => onDone((d) => (noted ? R.relink(d, rush.id, row.file!.id, id) : R.attachToTake(d, rush.id, row.file!.id, id)))}>
        Rattacher
      </button>
    </>
  );
}
