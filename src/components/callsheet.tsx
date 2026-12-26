import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { drawCallSheet, drawPersonSheet, encode } from '../lib/callsheet-image';
import { downloadBlob, exportName, fileSlug } from '../lib/sheets';
import { callSheet, people, personDays, personSheet } from '../model/callsheet';
import { dayTitle } from '../model/schedule';
import type { ShootDay } from '../model/types';
import { useProject, useStore } from '../store/store';
import { DraftInput, DraftText, Modal } from './ui';

/** Preview of a sheet drawn as a picture, to copy, download or share. */
function SheetDialog({ draw, label, kind, onClose, children }: { draw: () => Promise<HTMLCanvasElement>; label: string; kind: string; onClose: () => void; children: ReactNode }) {
  const p = useProject();
  const notify = useStore((s) => s.notify);
  const [png, setPng] = useState<Blob | null>(null);
  const [copied, setCopied] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const [file, setFile] = useState<File | null>(null);

  useEffect(() => {
    let live = true;
    setFile(null);
    setPng(null);
    setCopied(false);
    void draw().then((c) => {
      if (!live) return;
      c.setAttribute('role', 'img');
      c.setAttribute('aria-label', `Feuille de service, ${label}`);
      holder.current?.replaceChildren(c);
      setPng(encode(c, 'image/png'));
      // Ready in advance: sharing must follow the click at once.
      setFile(new File([encode(c, 'image/jpeg')], exportName(p.name, kind, 'jpg'), { type: 'image/jpeg' }));
    });
    return () => {
      live = false;
    };
  }, [draw, label, kind, p.name]);

  const copy = async () => {
    if (!png) return;
    try {
      // Browsers only accept PNG in the clipboard; WhatsApp converts it when sending.
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
      setCopied(true);
      notify('Image copiée : colle-la dans WhatsApp');
    } catch {
      notify('Ce navigateur refuse la copie d’image : télécharge le JPG');
    }
  };
  const canShare = !!file && !!navigator.canShare?.({ files: [file] });

  return (
    <Modal
      title="Feuille de service"
      wide
      onClose={onClose}
      actions={
        <>
          <button onClick={onClose}>Fermer</button>
          <button disabled={!file} onClick={() => file && downloadBlob(exportName(p.name, kind, 'jpg'), file)}>
            Télécharger le JPG
          </button>
          {canShare && <button onClick={() => void navigator.share({ files: [file!] }).catch(() => undefined)}>Partager…</button>}
          <button className="primary" disabled={!png} onClick={() => void copy()}>
            {copied ? 'Copiée ✓' : 'Copier l’image'}
          </button>
        </>
      }
    >
      <div className="cs-body">
        <div className="cs-opts">{children}</div>
        <div className="cs-preview" ref={holder} />
      </div>
    </Modal>
  );
}

/** Call sheet of a day, for the whole team. */
export function CallSheetDialog({ day, onClose }: { day: ShootDay; onClose: () => void }) {
  const p = useProject();
  const update = useStore((s) => s.update);
  const [contacts, setContacts] = useState(false);
  const [props, setProps] = useState(true);
  const [details, setDetails] = useState(true);
  const sheet = useMemo(() => callSheet(p, day.id, { contacts, props, details }), [p, day.id, contacts, props, details]);
  const draw = useCallback(() => drawCallSheet(sheet), [sheet]);
  const edit = (fn: (d: ShootDay) => void) => update((x) => fn(x.days.find((d) => d.id === day.id)!));
  return (
    <SheetDialog draw={draw} label={sheet.title} kind="feuille_de_service" onClose={onClose}>
      <label className="fld">
        Infos pratiques
        <DraftText aria-label="Infos pratiques" rows={5} placeholder="Adresse, rendez-vous, parking, repas, numéro à appeler…" value={day.info} onCommit={(v) => edit((d) => (d.info = v))} />
      </label>
      {p.settings.planningMode === 'timed' && (
        <label className="inline-fld">
          Comédiens convoqués
          <DraftInput className="w-num" aria-label="Minutes entre la convocation et le premier plan" inputMode="numeric" value={String(day.callLead)} onCommit={(v) => edit((d) => (d.callLead = Math.max(0, Number(v) || 0)))} />
          min avant leur premier plan
        </label>
      )}
      <label className="check">
        <input type="checkbox" checked={details} onChange={(e) => setDetails(e.target.checked)} /> Type et valeur de plan
      </label>
      <label className="check">
        <input type="checkbox" checked={props} onChange={(e) => setProps(e.target.checked)} /> Accessoires à apporter
      </label>
      <label className="check">
        <input type="checkbox" checked={contacts} onChange={(e) => setContacts(e.target.checked)} /> Contacts des comédiens
      </label>
      {contacts && <p className="note">Tout le groupe verra ces contacts.</p>}
    </SheetDialog>
  );
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Call sheet of one person, over one or several days. */
export function PersonSheetDialog({ characterId, onClose }: { characterId: string; onClose: () => void }) {
  const p = useProject();
  const everyone = useMemo(() => people(p).map((who) => ({ who, days: personDays(p, who) })).filter((x) => x.days.length), [p]);
  const [id, setId] = useState(characterId);
  const cur = everyone.find((x) => x.who.characters.some((c) => c.id === id)) ?? everyone[0];
  // null: the days still to come, or all of them once the shoot is over.
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [details, setDetails] = useState(false);
  const [lines, setLines] = useState(true);
  const hasLines = p.fields.some((f) => f.role === 'dialogue');
  const days = useMemo(() => {
    if (picked) return picked;
    const now = today();
    const next = cur.days.filter((d) => (p.days.find((x) => x.id === d)!.date || now) >= now);
    return new Set(next.length ? next : cur.days);
  }, [picked, cur, p.days]);
  const sheet = useMemo(() => personSheet(p, cur.who, { days, details, lines }), [p, cur, days, details, lines]);
  const draw = useCallback(() => drawPersonSheet(sheet), [sheet]);
  return (
    <SheetDialog draw={draw} label={sheet.title} kind={`feuille_de_service_${fileSlug(sheet.title)}`} onClose={onClose}>
      <label className="fld">
        Personne
        <select
          value={cur.who.id}
          onChange={(e) => {
            setId(e.target.value);
            setPicked(null);
          }}
        >
          {everyone.map(({ who }) => (
            <option key={who.id} value={who.id}>
              {who.name}
              {who.characters[0].actor.trim() ? ` (${who.characters.map((c) => c.name).join(', ')})` : ''}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="plain-set cs-days">
        <legend>Journées</legend>
        {p.days.map((d, i) =>
          cur.days.includes(d.id) ? (
            <label key={d.id} className="check">
              <input
                type="checkbox"
                checked={days.has(d.id)}
                // A sheet needs at least one day.
                disabled={days.has(d.id) && days.size === 1}
                onChange={(e) => {
                  const n = new Set(days);
                  e.target.checked ? n.add(d.id) : n.delete(d.id);
                  setPicked(n);
                }}
              />{' '}
              {dayTitle(d, i)}
            </label>
          ) : null,
        )}
      </fieldset>
      {hasLines && (
        <label className="check">
          <input type="checkbox" checked={lines} onChange={(e) => setLines(e.target.checked)} /> Dialogues
        </label>
      )}
      <label className="check">
        <input type="checkbox" checked={details} onChange={(e) => setDetails(e.target.checked)} /> Type et valeur de plan
      </label>
      <p className="note">Les infos pratiques et l’heure de convocation se règlent dans la feuille de service de chaque journée (Planning).</p>
    </SheetDialog>
  );
}
