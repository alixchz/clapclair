import { useEffect, useMemo, useRef, useState } from 'react';
import { drawCallSheet, encode } from '../lib/callsheet-image';
import { downloadBlob, exportName } from '../lib/sheets';
import { callSheet } from '../model/callsheet';
import type { ShootDay } from '../model/types';
import { useProject, useStore } from '../store/store';
import { DraftInput, DraftText, Modal } from './ui';

/** Call sheet of a day as a picture to paste in a group chat. */
export function CallSheetDialog({ day, onClose }: { day: ShootDay; onClose: () => void }) {
  const p = useProject();
  const update = useStore((s) => s.update);
  const notify = useStore((s) => s.notify);
  const [contacts, setContacts] = useState(false);
  const [props, setProps] = useState(true);
  const [details, setDetails] = useState(true);
  const sheet = useMemo(() => callSheet(p, day.id, { contacts, props, details }), [p, day.id, contacts, props, details]);
  const [png, setPng] = useState<Blob | null>(null);
  const [copied, setCopied] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const edit = (fn: (d: ShootDay) => void) => update((x) => fn(x.days.find((d) => d.id === day.id)!));

  useEffect(() => {
    let live = true;
    setFile(null);
    setPng(null);
    setCopied(false);
    void drawCallSheet(sheet).then((c) => {
      if (!live) return;
      c.setAttribute('role', 'img');
      c.setAttribute('aria-label', `Feuille de service, ${sheet.title}`);
      holder.current?.replaceChildren(c);
      setPng(encode(c, 'image/png'));
      // Ready in advance: sharing must follow the click at once.
      setFile(new File([encode(c, 'image/jpeg')], exportName(p.name, 'feuille_de_service', 'jpg'), { type: 'image/jpeg' }));
    });
    return () => {
      live = false;
    };
  }, [sheet, p.name]);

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
          <button disabled={!file} onClick={() => file && downloadBlob(exportName(p.name, 'feuille_de_service', 'jpg'), file)}>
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
        <div className="cs-opts">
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
        </div>
        <div className="cs-preview" ref={holder} />
      </div>
    </Modal>
  );
}
