import { useState } from 'react';
import { DraftInput, Modal, useKey } from '../components/ui';
import { resolveCsv, workbookSheets } from '../model/exports';
import { href, VIEWS, type ViewId } from '../lib/router';
import { backupJson, downloadBlob, exportName, writeWorkbook } from '../lib/sheets';
import { useProject, useStore } from '../store/store';
import { Breakdown } from './Breakdown';
import { CastView } from './CastView';
import { TimelineView } from './TimelineView';
import { Derush } from './Derush';
import { ImportDialog } from './ImportDialog';
import { Planning } from './Planning';
import { PropsView } from './PropsView';
import { Settings } from './Settings';
import { Shooting } from './Shooting';

export function ProjectShell({ view }: { view: ViewId }) {
  const p = useProject();
  const update = useStore((s) => s.update);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const [menu, setMenu] = useState(false);
  const [importing, setImporting] = useState(false);

  useKey((e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      useStore.getState().undo();
    } else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
      e.preventDefault();
      useStore.getState().redo();
    }
  });

  return (
    <div className="shell" data-view={view}>
      <header className="topbar">
        <a className="home-link" href="#/" aria-label="Tous les tournages">
          <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={28} height={28} />
        </a>
        <DraftInput
          className="proj-title"
          aria-label="Nom du tournage"
          value={p.name}
          onCommit={(v) => update((d) => void (d.name = v.trim() || 'Tournage'))}
        />
        <nav className="tabs" aria-label="Vues">
          {VIEWS.map((v) => (
            <a key={v.id} href={href(p.id, v.id)} className={v.id === view ? 'on' : ''} aria-current={v.id === view ? 'page' : undefined}>
              {v.label}
            </a>
          ))}
        </nav>
        <div className="top-acts">
          <button onClick={() => useStore.getState().undo()} disabled={!canUndo} title="Annuler (Ctrl+Z)">
            Annuler
          </button>
          <button onClick={() => useStore.getState().redo()} disabled={!canRedo} title="Rétablir (Ctrl+Maj+Z)" className="hide-narrow">
            Rétablir
          </button>
          <button onClick={() => setMenu(true)}>Fichier</button>
        </div>
      </header>
      <main className="view">
        {view === 'decoupage' && <Breakdown onImport={() => setImporting(true)} />}
        {view === 'timeline' && <TimelineView />}
        {view === 'planning' && <Planning />}
        {view === 'personnages' && <CastView />}
        {view === 'accessoires' && <PropsView />}
        {view === 'tournage' && <Shooting />}
        {view === 'derushage' && <Derush />}
        {view === 'reglages' && <Settings />}
      </main>
      {menu && (
        <FileMenu
          onClose={() => setMenu(false)}
          onImport={() => {
            setMenu(false);
            setImporting(true);
          }}
        />
      )}
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
    </div>
  );
}

function FileMenu({ onClose, onImport }: { onClose: () => void; onImport: () => void }) {
  const p = useProject();
  const notify = useStore((s) => s.notify);
  const takes = p.events.some((e) => e.k === 'take');
  return (
    <Modal title="Fichier" onClose={onClose} actions={<button onClick={onClose}>Fermer</button>}>
      <div className="stack">
        <button onClick={onImport}>
          <b>Importer une shotlist</b>
          <span className="note">xlsx ou csv ; tu choisis à quelle propriété correspond chaque colonne. Les prises déjà notées sont conservées.</span>
        </button>
        <button
          onClick={() => {
            if (!takes) return notify('Aucune prise à exporter');
            downloadBlob(exportName(p.name, 'resolve', 'csv'), resolveCsv(p), 'text/csv');
          }}
        >
          <b>Exporter pour DaVinci Resolve</b>
          <span className="note">CSV, une ligne par fichier enregistré : File, Import Metadata To, Media Pool.</span>
        </button>
        <button
          onClick={async () => {
            const blob = await writeWorkbook(workbookSheets(p));
            downloadBlob(exportName(p.name, 'classeur', 'xlsx'), blob);
          }}
        >
          <b>Exporter le classeur</b>
          <span className="note">xlsx : découpage avec statut et prises, planning, comédiens, accessoires, journal, dérushage avec les vrais noms de fichiers.</span>
        </button>
        <button
          onClick={() => {
            const at = new Date();
            downloadBlob(exportName(p.name, 'sauvegarde', 'json', at), backupJson(p, at), 'application/json');
          }}
        >
          <b>Sauvegarder le tournage</b>
          <span className="note">Fichier .json à rouvrir sur un autre appareil depuis l’accueil.</span>
        </button>
      </div>
    </Modal>
  );
}
