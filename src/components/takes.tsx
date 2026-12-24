import { useState } from 'react';
import { bestRank, RATING_LABEL, RATINGS } from '../model/numbering';
import { findTake, insertBefore, removeEvent } from '../model/ops';
import type { Rating, TakeEvent } from '../model/types';
import { useDerived } from '../store/derived';
import { useStore } from '../store/store';
import { DraftText, Modal, RatingBadge } from './ui';

const hhmm = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const hms = (t: number) => new Date(t).toLocaleTimeString('fr-FR');

export function FileList({ take }: { take: TakeEvent }) {
  const { p, N, rush } = useDerived();
  const f = N.files[take.id] ?? {};
  const st = N.status[take.id] ?? {};
  const devs = p.devices.filter((d) => f[d.id]);
  if (!devs.length) return <span className="muted">aucun fichier</span>;
  return (
    <span className="files">
      {devs.map((d) => rush.real[take.id]?.[d.id] ? (
        <span key={d.id} className="file" title={`${d.name} : fichier retrouvé au dérushage`}>
          <span className="dot rushed" />
          {rush.real[take.id][d.id].join(', ')}
        </span>
      ) : (
        <span key={d.id} className="file" title={`${d.name} : ${st[d.id] === 'ok' ? 'vérifié' : st[d.id] === 'bad' ? 'incertain (écart au recalage)' : 'pas encore vérifié'}`}>
          <span className={`dot ${st[d.id] ?? ''}`} />
          {f[d.id].name}
        </span>
      ))}
    </span>
  );
}

/** Full editor of one take: files, rating, passes, tags, comment, shots covered. */
export function TakeEditor({ takeId, shotId, current }: { takeId: string; shotId?: string; current?: boolean }) {
  const { p, N, shots, rush } = useDerived();
  const update = useStore((s) => s.update);
  const [confirmDel, setConfirmDel] = useState(false);
  const t = p.events.find((e) => e.id === takeId) as TakeEvent | undefined;
  if (!t || t.k !== 'take') return null;
  const edit = (fn: (x: TakeEvent) => void) => update((d) => fn(findTake(d, takeId)!));
  const f = N.files[takeId] ?? {};
  const idx = shotId ? N.takeIndex[takeId]?.[shotId] : undefined;
  const others = t.shots.filter((x) => x !== shotId);
  const uncertain = p.devices.some((d) => N.status[takeId]?.[d.id] === 'bad' && !rush.real[takeId]?.[d.id]);
  const cycle: (Rating | null)[] = [null, 'ng', 'ok', 'tb'];

  return (
    <div className={`take ${current ? 'cur' : ''}`} aria-label={idx ? `Prise ${idx}` : 'Prise'}>
      <div className="take-h">
        <b>
          {idx ? `Prise ${idx}` : 'Prise'}
          {!shotId && ` : ${t.shots.map((id) => 'P' + (shots.get(id)?.label ?? '?')).join(', ') || 'plan inconnu'}`}
        </b>
        <span className="muted">
          <span className={`status ${rush.takes.has(takeId) ? 'derushed' : 'done'}`}>{rush.takes.has(takeId) ? 'Dérushée' : 'Tournée'}</span> {hms(t.t)} {uncertain && <span className="bad-txt">numéro incertain</span>}
        </span>
      </div>
      <div className="trow">
        <span className="lbl">Fichiers</span>
        {p.devices.map((d) => {
          const on = t.devices.includes(d.id);
          return (
            <button
              key={d.id}
              className={`chip ${on ? 'on' : 'off'}`}
              aria-pressed={on}
              onClick={() => edit((x) => (x.devices = on ? x.devices.filter((y) => y !== d.id) : p.devices.map((y) => y.id).filter((y) => y === d.id || x.devices.includes(y))))}
            >
              {d.name}
              {on && f[d.id] && <span className="file"> {rush.real[takeId]?.[d.id]?.join(', ') ?? f[d.id].name}</span>}
            </button>
          );
        })}
      </div>
      <div className="trow">
        <span className="lbl">Note</span>
        {RATINGS.map((r) => (
          <button key={r} className={`rt ${r} ${t.r === r ? 'on' : ''}`} aria-pressed={t.r === r} onClick={() => edit((x) => (x.r = x.r === r ? null : r))}>
            {RATING_LABEL[r]}
          </button>
        ))}
      </div>
      <div className="trow">
        <span className="lbl">Passages</span>
        {t.passes.map((ps, i) => (
          <button key={i} className={`ps ${ps ?? ''}`} title={`Changer la note du passage ${i + 1}`} onClick={() => edit((x) => (x.passes[i] = cycle[(cycle.indexOf(x.passes[i] ?? null) + 1) % 4]))}>
            {i + 1}
            {ps ? ' ' + RATING_LABEL[ps] : ''}
          </button>
        ))}
        <button className="ps" aria-label="Ajouter un passage" onClick={() => edit((x) => void x.passes.push(null))}>
          +
        </button>
        {t.passes.length > 0 && (
          <button className="ghost small" onClick={() => edit((x) => void x.passes.pop())}>
            retirer
          </button>
        )}
      </div>
      <div className="trow">
        <span className="lbl">Étiquettes</span>
        {p.tags.map((tag) => {
          const on = t.tags.includes(tag);
          return (
            <button key={tag} className={`chip tag ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => edit((x) => (x.tags = on ? x.tags.filter((y) => y !== tag) : [...x.tags, tag]))}>
              {tag}
            </button>
          );
        })}
      </div>
      <div className="trow">
        <DraftText aria-label="Commentaire pour le montage" placeholder="Commentaire pour le montage" rows={2} value={t.c} onCommit={(v) => edit((x) => (x.c = v))} />
      </div>
      <div className="trow">
        <span className="lbl">{shotId ? 'Couvre aussi' : 'Plans'}</span>
        {(shotId ? others : t.shots).map((id) => (
          <button key={id} className="chip" title="Retirer ce plan de la prise" onClick={() => edit((x) => (x.shots = x.shots.filter((y) => y !== id)))}>
            {shots.get(id)?.label ?? '?'} ×
          </button>
        ))}
        <select
          aria-label="Ajouter un plan à cette prise"
          value=""
          onChange={(e) => {
            const v = e.target.value;
            if (v) edit((x) => void x.shots.push(v));
          }}
        >
          <option value="">Ajouter un plan…</option>
          {p.shots
            .filter((s) => !t.shots.includes(s.id))
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
        </select>
        <span className="grow" />
        <button className="danger small" onClick={() => setConfirmDel(true)}>
          Supprimer la prise
        </button>
      </div>
      {confirmDel && (
        <Modal
          title="Supprimer cette prise ?"
          onClose={() => setConfirmDel(false)}
          actions={
            <>
              <button onClick={() => setConfirmDel(false)}>Annuler</button>
              <button
                className="danger-solid"
                onClick={() => {
                  update((d) => removeEvent(d, takeId));
                  setConfirmDel(false);
                }}
              >
                Supprimer
              </button>
            </>
          }
        >
          <p>Les fichiers suivants sont renumérotés (-1). À utiliser pour un clic en trop.</p>
        </Modal>
      )}
    </div>
  );
}

export function TakeLine({ take, shotId, onOpen }: { take: TakeEvent; shotId: string; onOpen: () => void }) {
  const { N } = useDerived();
  const sum = [take.tags.join(', '), take.c].filter(Boolean).join(' ; ');
  return (
    <button className="take-line" onClick={onOpen}>
      <RatingBadge rank={bestRank(take)}>{N.takeIndex[take.id]?.[shotId]}</RatingBadge>
      <span>
        <FileList take={take} />
        {sum && <span className="muted small-txt"> {sum}</span>}
      </span>
      <span className="muted small-txt">{hhmm(take.t)}</span>
    </button>
  );
}

/** Event log, newest first, with correction menu. */
export function Journal() {
  const { p, N, shots } = useDerived();
  const [open, setOpen] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  if (!p.events.length) return <p className="muted pad">Chaque prise, formatage et recalage apparaîtra ici, la plus récente en haut.</p>;
  const name = (id: string) => p.devices.find((d) => d.id === id)?.name ?? '?';
  return (
    <ol className="journal" aria-label="Journal">
      {[...p.events].reverse().map((ev) => {
        if (ev.k === 'take') {
          const b = bestRank(ev);
          return (
            <li key={ev.id} className="ev take">
              <span className="ev-t">{hhmm(ev.t)}</span>
              <button className="ev-m" onClick={() => setOpen(ev.id)}>
                <span className="ttl">
                  {ev.shots.length ? ev.shots.map((id) => 'P' + (shots.get(id)?.label ?? '?')).join(' + ') : 'plan inconnu'} {b >= 0 && <RatingBadge rank={b} />}
                </span>
                <FileList take={ev} />
                {(ev.c || ev.tags.length > 0) && <span className="sub">{[ev.tags.join(', '), ev.c].filter(Boolean).join(' ; ')}</span>}
              </button>
              <button className="more" aria-label="Corriger" onClick={() => setMenu(ev.id)}>
                ⋯
              </button>
            </li>
          );
        }
        let txt = '';
        let bad = false;
        if (ev.k === 'extra') txt = `Prise vide, ${name(ev.device)} : ${N.files[ev.id]?.[ev.device]?.name ?? ''}`;
        else if (ev.k === 'format') txt = `Carte formatée, ${name(ev.device)} : carte ${N.after[ev.id]?.card}, prochain ${N.after[ev.id]?.next}`;
        else if (ev.k === 'set') txt = `Recalage, ${name(ev.device)} : prochain ${N.after[ev.id]?.next}`;
        else {
          const r = N.checks[ev.id];
          bad = !r.ok;
          txt = r.ok ? `Recalage ${name(ev.device)} : n° ${r.value}, conforme` : `Recalage ${name(ev.device)} : appareil ${r.value}, attendu ${r.expected} (${r.value > r.expected ? '+' : ''}${r.value - r.expected})`;
        }
        return (
          <li key={ev.id} className={`ev sys ${bad ? 'bad' : ''}`}>
            <span className="ev-t">{hhmm(ev.t)}</span>
            <span className="ev-m">
              <span className="ttl">{txt}</span>
            </span>
            <button className="more" aria-label="Corriger" onClick={() => setMenu(ev.id)}>
              ⋯
            </button>
          </li>
        );
      })}
      {open && (
        <Modal title="Prise" wide onClose={() => setOpen(null)} actions={<button className="primary" onClick={() => setOpen(null)}>Fermer</button>}>
          <TakeEditor takeId={open} />
        </Modal>
      )}
      {menu && <EventMenu eventId={menu} onClose={() => setMenu(null)} onOpenTake={(id) => (setMenu(null), setOpen(id))} />}
    </ol>
  );
}

function EventMenu({ eventId, onClose, onOpenTake }: { eventId: string; onClose: () => void; onOpenTake: (id: string) => void }) {
  const { p } = useDerived();
  const update = useStore((s) => s.update);
  const notify = useStore((s) => s.notify);
  const ev = p.events.find((e) => e.id === eventId);
  if (!ev) return null;
  return (
    <Modal
      title="Corriger le journal"
      onClose={onClose}
      actions={
        <>
          <button
            className="danger push-left"
            onClick={() => {
              update((d) => removeEvent(d, eventId));
              notify('Supprimé, la suite est renumérotée');
              onClose();
            }}
          >
            Supprimer cet événement
          </button>
          {ev.k === 'take' && <button onClick={() => onOpenTake(eventId)}>Ouvrir la prise</button>}
          <button onClick={onClose}>Fermer</button>
        </>
      }
    >
      <p className="note">Insérer juste avant cet événement ({hms(ev.t)}) :</p>
      <div className="stack">
        <button
          onClick={() => {
            let id = '';
            update((d) => void (id = insertBefore(d, eventId, 'take', { shotIds: d.settings.currentShotId ? [d.settings.currentShotId] : [] })!.id));
            onOpenTake(id);
          }}
        >
          <b>Prise oubliée</b>
          <span className="note">La suite est renumérotée ; tu complètes le plan et la note.</span>
        </button>
        {p.devices.map((d) => (
          <button
            key={d.id}
            onClick={() => {
              update((x) => void insertBefore(x, eventId, 'extra', { device: d.id }));
              notify('Fichier inséré, la suite est renumérotée');
              onClose();
            }}
          >
            <b>Prise vide, {d.name}</b>
            <span className="note">Faux départ ou test oublié avant cet événement.</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
