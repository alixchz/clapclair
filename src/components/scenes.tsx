import { useState } from 'react';
import { fmtSec, orderedScenes, sceneStats, scenesFromLabels } from '../model/cast';
import { makeScene } from '../model/factory';
import { deleteScene } from '../model/ops';
import type { Scene, TimeShift } from '../model/types';
import { useDerived } from '../store/derived';
import { useStore } from '../store/store';
import { DraftInput, Modal, useConfirm } from './ui';

export const SHIFT_LABEL: Record<TimeShift, string> = { '': 'Temps de la scène', flashback: 'Flash-back', flashforward: 'Flash-forward' };

export function ShiftBadge({ shift }: { shift: TimeShift | undefined }) {
  if (!shift) return null;
  return (
    <span className={`shift ${shift}`} title={SHIFT_LABEL[shift]}>
      {shift === 'flashback' ? 'FB' : 'FF'}
    </span>
  );
}

/** "1:15", "75", "75 s" or "1 min 15" -> seconds. Empty -> null. */
export function parseDuration(t: string): number | null | undefined {
  const s = t.trim().toLowerCase();
  if (!s) return null;
  let m = /^(\d+):(\d{1,2})$/.exec(s);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = /^(\d+)\s*min\s*(\d+)?\s*s?$/.exec(s);
  if (m) return Number(m[1]) * 60 + Number(m[2] ?? 0);
  const n = Number(s.replace(',', '.').replace(/\s*s(ec)?$/, ''));
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

/** Screen duration editor: seconds or mm:ss. */
export function DurationInput({ value, onChange, label, className }: { value: number | null; onChange: (v: number | null) => void; label: string; className?: string }) {
  const notify = useStore((s) => s.notify);
  return (
    <DraftInput
      className={className ?? 'w-dur'}
      aria-label={label}
      inputMode="decimal"
      placeholder="—"
      value={value == null ? '' : value >= 60 ? fmtSec(value) : String(value)}
      onCommit={(t) => {
        const v = parseDuration(t);
        if (v === undefined) notify('Durée non comprise : écris des secondes (12) ou mm:ss (1:15)');
        else onChange(v);
      }}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

export function SceneSelect({ value, onChange, label = 'Scène', allowNone = true }: { value: string | null; onChange: (id: string | null) => void; label?: string; allowNone?: boolean }) {
  const { p } = useDerived();
  return (
    <select aria-label={label} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      {allowNone && <option value="">Sans scène</option>}
      {orderedScenes(p).map((s) => (
        <option key={s.id} value={s.id}>
          {s.label}
          {s.title ? ` : ${s.title}` : ''}
        </option>
      ))}
    </select>
  );
}

/** Manage the scene list: headings, place, time; create from shot numbers. */
export function ScenesDialog({ onClose, focus }: { onClose: () => void; focus?: string }) {
  const { p, status } = useDerived();
  const update = useStore((s) => s.update);
  const notify = useStore((s) => s.notify);
  const { ask, node } = useConfirm();
  const stats = sceneStats(p, status);
  const scenes = orderedScenes(p);
  const without = p.shots.filter((s) => !s.sceneId).length;
  const [newLabel, setNewLabel] = useState('');
  const edit = (id: string, fn: (s: Scene) => void) => update((d) => fn(d.scenes.find((x) => x.id === id)!));

  return (
    <Modal title="Scènes" wide onClose={onClose} actions={<button className="primary" onClick={onClose}>Fermer</button>}>
      <p className="note">
        Une scène regroupe des plans de même lieu, même moment, mêmes personnages. Chaque plan garde ses propres propriétés : un flash-back au milieu d’une scène peut avoir lieu ailleurs, avec d’autres
        personnages.
      </p>
      {without > 0 && (
        <div className="notice row">
          <span className="grow">
            {without} plan{without > 1 ? 's' : ''} sans scène.
          </span>
          <button
            onClick={() => {
              const r = scenesFromLabels(p);
              update((d) => {
                d.scenes = r.scenes;
                for (const s of d.shots) if (r.assign.has(s.id)) s.sceneId = r.assign.get(s.id)!;
              });
              notify(`${r.assign.size} plans rangés, ${r.created} scène${r.created > 1 ? 's' : ''} créée${r.created > 1 ? 's' : ''}`);
            }}
          >
            Ranger d’après les numéros de plan (5.a → scène 5)
          </button>
        </div>
      )}
      <div className="scene-table" role="table" aria-label="Liste des scènes">
        <div className="scene-row head" role="row">
          <span>N°</span>
          <span>Titre</span>
          <span>INT/EXT</span>
          <span>Lieu</span>
          <span>Moment</span>
          <span>Plans</span>
          <span />
        </div>
        {scenes.map((sc) => {
          const st = stats.get(sc.id);
          return (
            <div className={`scene-row ${focus === sc.id ? 'focus' : ''}`} role="row" key={sc.id} aria-label={`Scène ${sc.label}`}>
              <DraftInput aria-label="Numéro de scène" value={sc.label} onCommit={(v) => edit(sc.id, (s) => (s.label = v.trim() || s.label))} autoFocus={focus === sc.id} />
              <DraftInput aria-label="Titre de la scène" value={sc.title} placeholder="Titre" onCommit={(v) => edit(sc.id, (s) => (s.title = v))} />
              <select aria-label="Intérieur ou extérieur" value={sc.intExt} onChange={(e) => edit(sc.id, (s) => (s.intExt = e.target.value as Scene['intExt']))}>
                <option value="">—</option>
                <option>INT</option>
                <option>EXT</option>
                <option>INT/EXT</option>
              </select>
              <DraftInput aria-label="Lieu de la scène" value={sc.location} placeholder="Lieu" onCommit={(v) => edit(sc.id, (s) => (s.location = v))} />
              <DraftInput aria-label="Moment" list="scene-times" value={sc.time} placeholder="Jour, nuit…" onCommit={(v) => edit(sc.id, (s) => (s.time = v))} />
              <span className="muted small-txt">
                {st ? `${st.shots} · ${fmtSec(st.seconds)}` : '0'}
              </span>
              <button
                className="icon danger"
                aria-label={`Supprimer la scène ${sc.label}`}
                onClick={() =>
                  ask(`Supprimer la scène ${sc.label} ?`, <p>Ses plans restent dans le découpage, sans scène.</p>, () => update((d) => deleteScene(d, sc.id)), 'Supprimer', true)
                }
              >
                ✕
              </button>
              <DraftInput className="scene-summary" aria-label="Résumé" value={sc.summary} placeholder="Résumé (facultatif)" onCommit={(v) => edit(sc.id, (s) => (s.summary = v))} />
            </div>
          );
        })}
        {!scenes.length && <p className="muted pad">Aucune scène pour l’instant.</p>}
      </div>
      <datalist id="scene-times">
        {['Jour', 'Nuit', 'Aube', 'Crépuscule', 'Matin', 'Soir'].map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          const label = newLabel.trim() || String(p.scenes.length + 1);
          update((d) => void d.scenes.push(makeScene(label)));
          setNewLabel('');
        }}
      >
        <input aria-label="Numéro de la nouvelle scène" placeholder="N°" className="w-num" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} />
        <button type="submit">Ajouter une scène</button>
      </form>
      {node}
    </Modal>
  );
}
