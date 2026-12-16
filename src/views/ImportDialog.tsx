import { useMemo, useState } from 'react';
import { Modal } from '../components/ui';
import {
  applyImport,
  cellText,
  detectHeaderRow,
  FIELD_ROLES,
  FIELD_TYPES,
  guessMapping,
  importBaseFields,
  type ColumnMapping,
  type ColumnTarget,
  type SheetData,
} from '../model/importer';
import { extractProps } from '../model/props';
import { extractCharacters } from '../model/cast';
import type { FieldRole, FieldType } from '../model/types';
import { readSpreadsheet } from '../lib/sheets';
import { useProject, useStore } from '../store/store';

/** Encode a target as a <select> value. */
const enc = (t: ColumnTarget) => (t.kind === 'field' ? `field:${t.fieldId}` : t.kind);

export function ImportDialog({ onClose }: { onClose: () => void }) {
  const p = useProject();
  const replace = useStore((s) => s.replace);
  const notify = useStore((s) => s.notify);
  const [sheets, setSheets] = useState<SheetData[] | null>(null);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [headerRow, setHeaderRow] = useState(0);
  const [mapping, setMapping] = useState<ColumnMapping[]>([]);
  const [error, setError] = useState('');
  const [showEmpty, setShowEmpty] = useState(false);
  const base = importBaseFields(p);
  const sheet = sheets?.[sheetIdx];

  const remap = (s: SheetData, hr: number) => setMapping(guessMapping(s, hr, base));

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setError('');
    try {
      const all = await readSpreadsheet(f);
      const idx = Math.max(0, all.findIndex((s) => s.rows.length > 1));
      setSheets(all);
      setSheetIdx(idx);
      const hr = detectHeaderRow(all[idx].rows);
      setHeaderRow(hr);
      remap(all[idx], hr);
    } catch (e) {
      setError((e as Error).message || 'Lecture impossible');
    }
  };

  const setTarget = (col: number, t: ColumnTarget) =>
    setMapping((m) =>
      m.map((x) => {
        if (x.col === col) return { ...x, target: t };
        // Only one column can be the shot number, the shooting time or "done".
        if (['label', 'shootMin', 'done', 'screenSec', 'scene'].includes(t.kind) && x.target.kind === t.kind) return { ...x, target: { kind: 'ignore' } };
        return x;
      }),
    );

  const preview = useMemo(() => {
    if (!sheet) return null;
    const { project, stats } = applyImport(p, sheet, headerRow, mapping);
    return { project, stats };
  }, [p, sheet, headerRow, mapping]);

  const labelCol = mapping.find((m) => m.target.kind === 'label');
  const shown = mapping.filter((m) => showEmpty || m.filled > 0);
  const hidden = mapping.length - mapping.filter((m) => m.filled > 0).length;

  const run = () => {
    if (!preview) return;
    let next = preview.project;
    let extra = '';
    if (next.fields.some((f) => f.role === 'props')) {
      const r = extractProps(next);
      next = { ...next, props: r.props };
      if (r.added) extra = `, ${r.added} accessoire${r.added > 1 ? 's' : ''} détecté${r.added > 1 ? 's' : ''}`;
    }
    if (next.fields.some((f) => f.role === 'characters')) {
      const r = extractCharacters(next);
      next = { ...next, characters: r.characters };
      if (r.added) extra += `, ${r.added} personnage${r.added > 1 ? 's' : ''}`;
    }
    replace({ ...next, updatedAt: Date.now() });
    const s = preview.stats;
    if (s.newScenes) extra += `, ${s.newScenes} scène${s.newScenes > 1 ? 's' : ''}`;
    notify(`${s.added + s.updated} plans importés${s.updated ? ` (${s.updated} mis à jour)` : ''}${extra}`);
    onClose();
  };

  return (
    <Modal
      title="Importer une shotlist"
      wide
      onClose={onClose}
      actions={
        <>
          <span className="note push-left">
            {preview &&
              `${preview.stats.added + preview.stats.updated} plans` +
                (preview.stats.updated ? `, dont ${preview.stats.updated} déjà présents (prises conservées)` : '') +
                (preview.stats.kept ? `, ${preview.stats.kept} absents du fichier gardés car déjà tournés ou planifiés` : '') +
                (preview.stats.removed ? `, ${preview.stats.removed} retirés` : '')}
          </span>
          <button onClick={onClose}>Annuler</button>
          <button className="primary" disabled={!preview || !labelCol || preview.stats.added + preview.stats.updated === 0} onClick={run}>
            Importer
          </button>
        </>
      }
    >
      {!sheets && (
        <>
          <p>Fichier .xlsx ou .csv. Depuis Google Sheets : Fichier, Télécharger, Microsoft Excel (.xlsx). Depuis LibreOffice : Enregistrer sous, format .xlsx.</p>
          <label className="file-drop">
            <input type="file" accept=".xlsx,.xlsm,.csv,.tsv" aria-label="Fichier de shotlist" onChange={(e) => void onFile(e.target.files?.[0])} />
            <span>Choisir un fichier</span>
          </label>
          {p.shots.length > 0 && <p className="note">Les plans déjà présents sont reconnus par leur numéro : leurs prises, leur place au planning et leurs accessoires sont conservés. L’ordre du fichier devient l’ordre du film.</p>}
        </>
      )}
      {error && <p className="notice bad">{error}</p>}
      {sheet && (
        <>
          <div className="row">
            {sheets!.length > 1 && (
              <label className="inline-fld">
                Feuille
                <select
                  value={sheetIdx}
                  onChange={(e) => {
                    const i = Number(e.target.value);
                    setSheetIdx(i);
                    const hr = detectHeaderRow(sheets![i].rows);
                    setHeaderRow(hr);
                    remap(sheets![i], hr);
                  }}
                >
                  {sheets!.map((s, i) => (
                    <option key={i} value={i}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="inline-fld">
              Ligne des en-têtes
              <select
                value={headerRow}
                onChange={(e) => {
                  const hr = Number(e.target.value);
                  setHeaderRow(hr);
                  remap(sheet, hr);
                }}
              >
                {sheet.rows.slice(0, 12).map((r, i) => (
                  <option key={i} value={i}>
                    {i + 1} : {r.map(cellText).filter(Boolean).slice(0, 3).join(', ').slice(0, 50) || '(vide)'}
                  </option>
                ))}
              </select>
            </label>
            <span className="grow" />
            {hidden > 0 && (
              <label className="check">
                <input type="checkbox" checked={showEmpty} onChange={(e) => setShowEmpty(e.target.checked)} /> Afficher les {hidden} colonnes vides
              </label>
            )}
          </div>
          {!labelCol && <p className="notice bad">Indique quelle colonne contient le numéro du plan.</p>}
          <div className="map-table" role="table" aria-label="Correspondance des colonnes">
            <div className="map-row head" role="row">
              <span role="columnheader">Colonne du fichier</span>
              <span role="columnheader">Devient dans ClapClair</span>
            </div>
            {shown.map((m) => (
              <MapRow key={m.col} m={m} fields={base} onChange={(t) => setTarget(m.col, t)} />
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}

function colName(i: number) {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function MapRow({ m, fields, onChange }: { m: ColumnMapping; fields: ReturnType<typeof importBaseFields>; onChange: (t: ColumnTarget) => void }) {
  const t = m.target;
  return (
    <div className={`map-row ${t.kind === 'ignore' ? 'ignored' : ''}`} role="row">
      <div role="cell" className="map-src">
        <b>
          {colName(m.col)}
          {m.header ? ` : ${m.header}` : ''}
        </b>
        <span className="note">{m.samples.length ? m.samples.map((s) => s.replace(/\n/g, ' / ').slice(0, 40)).join(' | ') : 'vide'}</span>
      </div>
      <div role="cell" className="map-dst">
        <select
          aria-label={`Destination de la colonne ${m.header || colName(m.col)}`}
          value={enc(t)}
          onChange={(e) => {
            const v = e.target.value;
            if (v.startsWith('field:')) onChange({ kind: 'field', fieldId: v.slice(6) });
            else if (v === 'new') onChange({ kind: 'new', name: m.header || `Colonne ${colName(m.col)}`, type: 'text' });
            else onChange({ kind: v as 'ignore' | 'label' | 'shootMin' | 'done' | 'screenSec' | 'scene' });
          }}
        >
          <option value="ignore">Ignorer</option>
          <option value="label">Numéro du plan</option>
          <option value="scene">Scène (numéro)</option>
          <option value="screenSec">Durée à l’écran (s)</option>
          <option value="shootMin">Temps de tournage (min)</option>
          <option value="done">Dans la boîte (case cochée)</option>
          {fields.length > 0 && (
            <optgroup label="Propriété existante">
              {fields.map((f) => (
                <option key={f.id} value={`field:${f.id}`}>
                  {f.name}
                </option>
              ))}
            </optgroup>
          )}
          <option value="new">Nouvelle propriété…</option>
        </select>
        {t.kind === 'new' && (
          <div className="new-field">
            <input aria-label="Nom de la propriété" value={t.name} onChange={(e) => onChange({ ...t, name: e.target.value })} />
            <select aria-label="Type" value={t.type} onChange={(e) => onChange({ ...t, type: e.target.value as FieldType })}>
              {FIELD_TYPES.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.label}
                </option>
              ))}
            </select>
            <select aria-label="Rôle" value={t.role ?? ''} onChange={(e) => onChange({ ...t, role: (e.target.value || undefined) as FieldRole | undefined })}>
              <option value="">Sans rôle particulier</option>
              {FIELD_ROLES.map((r) => (
                <option key={r.id} value={r.id}>
                  Rôle : {r.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </div>
  );
}
