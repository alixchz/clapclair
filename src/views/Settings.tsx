import { useState } from 'react';
import { DeviceEditor } from '../components/devices';
import { DraftInput, DraftText, useConfirm } from '../components/ui';
import { makeField } from '../model/factory';
import { FIELD_ROLES, FIELD_TYPES, convertValue } from '../model/importer';
import { fileName } from '../model/numbering';
import { deleteField } from '../model/ops';
import { keyFields, MAX_KEY_FIELDS } from '../model/keyfields';
import { valueText } from '../model/exports';
import type { Device, FieldDef, FieldRole, FieldType } from '../model/types';
import { useProject, useStore } from '../store/store';

export function Settings() {
  const p = useProject();
  const update = useStore((s) => s.update);
  const [dev, setDev] = useState<Device | 'new' | null>(null);
  const { ask, node } = useConfirm();
  const editField = (id: string, fn: (f: FieldDef) => void) => update((d) => fn(d.fields.find((f) => f.id === id)!));

  const keys = keyFields(p);
  const keyIds = new Set(keys.map((f) => f.id));
  const toggleKey = (id: string, on: boolean) =>
    update((d) => {
      const cur = keyFields(d).map((f) => f.id);
      d.settings.keyFieldIds = on ? [...cur.filter((x) => x !== id), id].slice(-MAX_KEY_FIELDS) : cur.filter((x) => x !== id);
    });
  const timed = p.settings.planningMode === 'timed';
  return (
    <div className="settings">
      <section className="card">
        <h2>Tournage</h2>
        <label className="check">
          <input type="checkbox" checked={timed} onChange={(e) => update((d) => void (d.settings.planningMode = e.target.checked ? 'timed' : 'order'))} />
          <b>Horaires de tournage</b>
        </label>
        <p className="note">
          {timed
            ? 'Chaque plan a un temps de tournage estimé ; le planning calcule l’heure de chaque plan et prévient quand une journée déborde.'
            : 'Désactivé : les temps de tournage sont masqués partout. Le planning garde l’ordre des plans, sur une ou plusieurs journées.'}
        </p>
      </section>

      <section className="card">
        <h2>Propriétés des plans</h2>
        <p className="note">
          Résumé : jusqu’à {MAX_KEY_FIELDS} propriétés (type de plan, valeur, mouvement de caméra…) affichées sur une ligne au Tournage, au Planning et sur la Timeline
          {keys.length ? ` ; actuellement ${keys.map((f) => f.name).join(', ')}` : ''}.
        </p>
        <p className="note">Le type règle la façon de saisir la valeur. Le rôle dit à ClapClair à quoi sert la propriété : l’action et la réplique s’affichent en grand au tournage, la liste d’accessoires alimente la vue Accessoires, le lieu sert à regrouper les plans au planning.</p>
        <div className="fields-list">
          {p.fields.map((f, i) => (
            <div className="field-row" key={f.id}>
              <DraftInput aria-label="Nom de la propriété" value={f.name} onCommit={(v) => editField(f.id, (x) => (x.name = v.trim() || x.name))} />
              <select
                aria-label={`Type de ${f.name}`}
                value={f.type}
                onChange={(e) => {
                  const type = e.target.value as FieldType;
                  update((d) => {
                    const x = d.fields.find((y) => y.id === f.id)!;
                    x.type = type;
                    // Convert existing values to the new type.
                    for (const s of d.shots) if (f.id in s.values) s.values[f.id] = convertValue(valueText(s.values[f.id]).replace(/, /g, '\n'), type);
                    if ((type === 'select' || type === 'multiselect') && !x.options)
                      x.options = [...new Set(d.shots.flatMap((s) => (Array.isArray(s.values[f.id]) ? (s.values[f.id] as string[]) : s.values[f.id] ? [String(s.values[f.id])] : [])))];
                  });
                }}
              >
                {FIELD_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
              <select
                aria-label={`Rôle de ${f.name}`}
                value={f.role ?? ''}
                onChange={(e) =>
                  update((d) => {
                    const role = (e.target.value || undefined) as FieldRole | undefined;
                    if (role && role !== 'notes') for (const o of d.fields) if (o.role === role) delete o.role;
                    d.fields.find((y) => y.id === f.id)!.role = role;
                  })
                }
              >
                <option value="">Sans rôle</option>
                {FIELD_ROLES.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
              <span className="row tight">
                <label className="check">
                  <input type="checkbox" checked={!f.hidden} onChange={(e) => editField(f.id, (x) => (x.hidden = !e.target.checked))} /> Visible
                </label>
                <label className="check" title="Affichée en résumé du plan au Tournage, au Planning et sur la Timeline">
                  <input type="checkbox" aria-label={`${f.name} dans le résumé du plan`} checked={keyIds.has(f.id)} onChange={(e) => toggleKey(f.id, e.target.checked)} /> Résumé
                </label>
              </span>
              <span className="row tight">
                <button className="icon" aria-label="Monter" disabled={i === 0} onClick={() => update((d) => void d.fields.splice(i - 1, 0, d.fields.splice(i, 1)[0]))}>
                  ↑
                </button>
                <button className="icon" aria-label="Descendre" disabled={i === p.fields.length - 1} onClick={() => update((d) => void d.fields.splice(i + 1, 0, d.fields.splice(i, 1)[0]))}>
                  ↓
                </button>
                <button
                  className="icon danger"
                  aria-label={`Supprimer ${f.name}`}
                  onClick={() => ask(`Supprimer « ${f.name} » ?`, <p>La valeur de cette propriété est effacée pour tous les plans.</p>, () => update((d) => deleteField(d, f.id)), 'Supprimer', true)}
                >
                  ✕
                </button>
              </span>
              {(f.type === 'select' || f.type === 'multiselect') && (
                <label className="fld options">
                  Choix proposés (un par ligne)
                  <DraftText rows={2} value={(f.options ?? []).join('\n')} onCommit={(v) => editField(f.id, (x) => (x.options = v.split('\n').map((o) => o.trim()).filter(Boolean)))} />
                </label>
              )}
            </div>
          ))}
        </div>
        <button onClick={() => update((d) => void d.fields.push(makeField('Nouvelle propriété')))}>Ajouter une propriété</button>
      </section>

      <section className="card">
        <h2>Appareils</h2>
        <p className="note">Caméras et enregistreurs : chacun a son compteur de fichiers, recalculé à partir du journal.</p>
        <ul className="plain dev-list">
          {p.devices.map((d) => (
            <li key={d.id}>
              <b>{d.name}</b> <span className="file">{d.naming === 'timestamp' ? d.prefix + d.tsFormat + d.ext : fileName(d, d.start)}</span>
              <span className="muted"> {d.naming === 'timestamp' ? 'horodaté au début de la prise' : d.fmt === 'reset' ? `repart à ${d.reset} au formatage` : 'continue au formatage'}</span>
              <button className="small" onClick={() => setDev(d)}>
                Modifier
              </button>
            </li>
          ))}
        </ul>
        <button onClick={() => setDev('new')}>Ajouter un appareil</button>
      </section>

      <section className="card two">
        <label className="fld">
          <b>Équipe</b>
          <span className="note">Une personne par ligne ; proposée pour « qui s’en occupe » dans Accessoires.</span>
          <DraftText rows={5} value={p.crew.join('\n')} onCommit={(v) => update((d) => void (d.crew = v.split('\n').map((x) => x.trim()).filter(Boolean)))} />
        </label>
        <label className="fld">
          <b>Étiquettes de prise</b>
          <span className="note">Une par ligne ; proposées sous chaque prise.</span>
          <DraftText rows={5} value={p.tags.join('\n')} onCommit={(v) => update((d) => void (d.tags = v.split('\n').map((x) => x.trim()).filter(Boolean)))} />
        </label>
        {timed && (
        <label className="fld">
          <b>Temps de tournage par défaut</b>
          <span className="note">Minutes pour un plan sans estimation, au planning.</span>
          <DraftInput inputMode="numeric" value={String(p.settings.defaultShootMin)} onCommit={(v) => update((d) => void (d.settings.defaultShootMin = Math.max(1, Number(v) || 15)))} />
        </label>
        )}
      </section>
      {dev && <DeviceEditor device={dev === 'new' ? null : dev} onClose={() => setDev(null)} />}
      {node}
    </div>
  );
}
