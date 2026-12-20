import { useState } from 'react';
import { makeDevice } from '../model/factory';
import { fileName, timestampFormatIssues, timestampName } from '../model/numbering';
import { addDeviceEvent, deleteDevice, insertBefore } from '../model/ops';
import type { Device } from '../model/types';
import { useDerived } from '../store/derived';
import { useStore } from '../store/store';
import { Modal } from './ui';

const fmtOffset = (s: number) => (s === 0 ? 'à l’heure' : `${s > 0 ? 'en avance' : 'en retard'} de ${Math.abs(s)} s`);

/** Device cards: next file, check status, Recalage / Prise vide / settings. */
export function DeviceBar() {
  const { p, N } = useDerived();
  const update = useStore((s) => s.update);
  const notify = useStore((s) => s.notify);
  const [check, setCheck] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [edit, setEdit] = useState<Device | 'new' | null>(null);
  return (
    <div className="devices" aria-label="Appareils">
      {p.devices.map((d) => {
        const nx = N.next[d.id];
        const rolling = !!p.settings.rolling[d.id];
        const stamped = d.naming === 'timestamp';
        const n = N.sinceCheck[d.id];
        const lc = N.lastCheck[d.id];
        let cls = '';
        let txt: string;
        if (lc && !lc.ok && n === 0) {
          cls = 'bad';
          txt = 'Écart au dernier recalage';
        } else if (n === 0 && lc) {
          cls = 'good';
          txt = 'Vérifié';
        } else if (n === 0) txt = 'Aucune prise';
        else {
          txt = `${n} prise${n > 1 ? 's' : ''} sans recalage`;
          if (n >= 8) cls = 'warn';
        }
        return (
          <div className={`device ${rolling ? '' : 'off'}`} key={d.id} data-testid={`device-${d.name}`}>
            <div className="device-b">
              <div className="device-h">
                <b>{d.name}</b>
                <span className="muted">
                  carte {nx.card}
                  {stamped && ' · horodaté'}
                </span>
              </div>
              <div className="device-n" aria-label={`Prochain fichier ${d.name}`}>
                {stamped ? (
                  <>
                    <small>prochaine prise</small>n° {nx.num}
                  </>
                ) : (
                  <>
                    <small>prochain</small>
                    {nx.name}
                  </>
                )}
              </div>
              <div className={`device-s ${cls}`}>{txt}</div>
              <div className="device-a">
                <button className="grow" onClick={() => setCheck(d.id)}>
                  Recalage
                </button>
                <button
                  onClick={() => {
                    const name = stamped ? timestampName(d, Date.now()) : nx.name;
                    update((x) => void addDeviceEvent(x, 'extra', d.id));
                    notify(`Prise vide notée sur ${d.name} : ${name}`);
                  }}
                  title="Faux départ, test, son seul : un fichier enregistré sans prise"
                >
                  Prise vide
                </button>
                <button className="icon gear" onClick={() => setMenu(d.id)} aria-label={`Réglages ${d.name}`} title="Formater la carte, modifier l’appareil">
                  ⚙
                </button>
              </div>
            </div>
          </div>
        );
      })}
      <button className="add-device" onClick={() => setEdit('new')}>
        Ajouter un appareil
      </button>
      {check && <CheckDialog deviceId={check} onClose={() => setCheck(null)} />}
      {menu && (
        <DeviceMenu
          deviceId={menu}
          onClose={() => setMenu(null)}
          onEdit={(d) => {
            setMenu(null);
            setEdit(d);
          }}
          onCheck={(id) => {
            setMenu(null);
            setCheck(id);
          }}
        />
      )}
      {edit && <DeviceEditor device={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function CheckDialog({ deviceId, onClose }: { deviceId: string; onClose: () => void }) {
  const { p, N } = useDerived();
  const update = useStore((s) => s.update);
  const notify = useStore((s) => s.notify);
  const d = p.devices.find((x) => x.id === deviceId)!;
  const expected = N.next[deviceId].num - 1;
  const [v, setV] = useState(String(expected));
  const [checkId, setCheckId] = useState<string | null>(null);
  const result = checkId ? N.checks[checkId] : null;

  if (checkId && result && !result.ok) {
    const diff = result.value - result.expected;
    const fix = (fn: Parameters<typeof update>[0], msg: string) => {
      update(fn);
      notify(msg);
      onClose();
    };
    return (
      <Modal title={`Écart sur ${d.name}`} onClose={onClose} actions={<button onClick={onClose}>Plus tard</button>}>
        <p>
          {diff > 0
            ? `L’appareil a ${diff} fichier${diff > 1 ? 's' : ''} de plus que prévu : faux départ, test, ou prise lancée sans clic.`
            : `L’appareil a ${-diff} fichier${-diff > 1 ? 's' : ''} de moins que prévu : une prise a sans doute été notée alors que ${d.name} ne tournait pas.`}
        </p>
        <div className="stack">
          {diff > 0 && (
            <>
              <button
                onClick={() =>
                  fix((x) => {
                    for (let k = 0; k < diff; k++) insertBefore(x, checkId, 'extra', { device: deviceId });
                  }, 'Recalage conforme')
                }
              >
                <b>
                  Ajouter {diff} prise{diff > 1 ? 's' : ''} vide{diff > 1 ? 's' : ''} juste avant ce recalage
                </b>
                <span className="note">Le plus simple si tu ne sais pas où ils se placent.</span>
              </button>
              <button onClick={() => fix((x) => void insertBefore(x, checkId, 'take', { shotIds: x.settings.currentShotId ? [x.settings.currentShotId] : [] }), 'Prise oubliée ajoutée, à compléter dans le journal')}>
                <b>C’était une prise oubliée</b>
                <span className="note">Ajoute une prise sur le plan en cours, juste avant ce recalage.</span>
              </button>
            </>
          )}
          <button onClick={onClose}>
            <b>Corriger dans le journal</b>
            <span className="note">Le menu ⋯ de chaque événement permet d’insérer ou de supprimer au bon endroit ; le recalage repassera au vert tout seul.</span>
          </button>
          <button onClick={() => fix((x) => void addDeviceEvent(x, 'set', deviceId, result.value + 1), 'Compteur recalé')}>
            <b>Repartir du numéro de l’appareil</b>
            <span className="note">La suite repart du bon numéro ; les prises depuis le dernier recalage restent marquées incertaines.</span>
          </button>
        </div>
      </Modal>
    );
  }

  const submit = () => {
    const n = parseInt(v, 10);
    if (Number.isNaN(n)) return notify('Entre un numéro');
    let id = '';
    update((x) => void (id = addDeviceEvent(x, 'check', deviceId, n).id));
    if (n === expected) {
      notify(`${d.name} vérifié`);
      onClose();
    } else setCheckId(id);
  };
  return (
    <Modal
      title={`Recalage, ${d.name}`}
      onClose={onClose}
      actions={
        <>
          <button onClick={onClose}>Annuler</button>
          <button className="primary" onClick={submit}>
            Valider
          </button>
        </>
      }
    >
      <p>
        {d.naming === 'timestamp'
          ? 'Numéro de la dernière prise affiché sur l’appareil (nombre de fichiers sur la carte) :'
          : 'Numéro du dernier fichier enregistré, tel qu’affiché sur l’appareil :'}
      </p>
      <input className="big" autoFocus inputMode="numeric" aria-label="Numéro affiché" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
      <p className="note">
        L’app attend {expected}
        {d.naming === 'timestamp' ? '' : ` (${fileName(d, expected)})`}. Si l’appareil affiche autre chose, l’app propose de corriger le journal ou de repartir de son numéro.
      </p>
    </Modal>
  );
}

function DeviceMenu({ deviceId, onClose, onEdit, onCheck }: { deviceId: string; onClose: () => void; onEdit: (d: Device) => void; onCheck: (id: string) => void }) {
  const { p, N } = useDerived();
  const update = useStore((s) => s.update);
  const notify = useStore((s) => s.notify);
  const d = p.devices.find((x) => x.id === deviceId)!;
  const [confirmFormat, setConfirmFormat] = useState(false);
  const format = () => {
    update((x) => void addDeviceEvent(x, 'format', deviceId));
    notify(`Carte de ${d.name} formatée`);
    onClose();
  };

  if (confirmFormat)
    return (
      <Modal
        title={`Formater la carte de ${d.name} ?`}
        onClose={onClose}
        actions={
          <>
            <button onClick={() => onCheck(deviceId)}>Recalage d’abord</button>
            <button className="primary" onClick={format}>
              Formater quand même
            </button>
          </>
        }
      >
        <p>{N.sinceCheck[deviceId]} prise(s) n’ont pas été vérifiées. Après le formatage, les numéros ne pourront plus être vérifiés sur la carte.</p>
      </Modal>
    );

  return (
    <Modal title={d.name} onClose={onClose} actions={<button onClick={onClose}>Fermer</button>}>
      <div className="stack">
        <button onClick={() => (N.sinceCheck[deviceId] > 0 ? setConfirmFormat(true) : format())}>
          <b>Formater la carte</b>
          <span className="note">
            {d.naming === 'timestamp'
              ? 'Le compte des prises sur l’appareil repart à 1 ; les noms horodatés ne changent pas.'
              : `${d.fmt === 'reset' ? `La numérotation repart à ${fileName(d, d.reset)}` : 'La numérotation continue'} (réglable dans Modifier).`}
          </span>
        </button>
        <button onClick={() => onEdit(d)}>
          <b>Modifier l’appareil</b>
          <span className="note">Nom, noms de fichiers, heure de l’appareil, comportement au formatage.</span>
        </button>
      </div>
    </Modal>
  );
}

export function DeviceEditor({ device, onClose }: { device: Device | null; onClose: () => void }) {
  const { p } = useDerived();
  const update = useStore((s) => s.update);
  const notify = useStore((s) => s.notify);
  const [d, setD] = useState<Device>(() => device ?? makeDevice(`Cam ${String.fromCharCode(65 + p.devices.length)}`));
  const [clock, setClock] = useState('');
  const used = !!device && p.events.some((e) => (e.k === 'take' ? e.devices.includes(device.id) : e.device === device.id));
  const num = (k: keyof Device) => (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: parseInt(e.target.value, 10) || 0 });
  const save = () => {
    // A formatted card is empty: timestamp devices count again from 1.
    const dev = d.naming === 'timestamp' ? { ...d, fmt: 'reset' as const, reset: 1 } : d;
    update((x) => {
      const i = x.devices.findIndex((y) => y.id === dev.id);
      if (i >= 0) x.devices[i] = dev;
      else {
        x.devices.push(dev);
        x.settings.rolling[dev.id] = true;
      }
    });
    onClose();
  };
  return (
    <Modal
      title={device ? `Modifier ${device.name}` : 'Nouvel appareil'}
      onClose={onClose}
      actions={
        <>
          {device && p.devices.length > 1 && (
            <button
              className="danger push-left"
              onClick={() => {
                update((x) => deleteDevice(x, device.id));
                onClose();
              }}
            >
              Supprimer
            </button>
          )}
          <button onClick={onClose}>Annuler</button>
          <button className="primary" onClick={save}>
            Enregistrer
          </button>
        </>
      }
    >
      <div className="grid2">
        <label className="fld">
          Nom
          <input autoFocus value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
        </label>
        <label className="fld">
          Nom des fichiers
          <select aria-label="Nom des fichiers" value={d.naming} onChange={(e) => setD({ ...d, naming: e.target.value as Device['naming'] })}>
            <option value="counter">numéro qui s’incrémente</option>
            <option value="timestamp">date et heure de début de la prise</option>
          </select>
        </label>
        <label className="fld">
          Préfixe du fichier
          <input value={d.prefix} onChange={(e) => setD({ ...d, prefix: e.target.value })} />
        </label>
        <label className="fld">
          Extension
          <input value={d.ext} onChange={(e) => setD({ ...d, ext: e.target.value })} />
        </label>
        {d.naming === 'timestamp' ? (
          <>
            <label className="fld">
              Format de la date
              <input aria-label="Format de la date" value={d.tsFormat} onChange={(e) => setD({ ...d, tsFormat: e.target.value })} />
            </label>
            <label className="fld">
              Fichiers déjà sur l’appareil au départ
              <input type="number" min={0} aria-label="Fichiers déjà sur l’appareil" value={Math.max(0, d.start - 1)} onChange={(e) => setD({ ...d, start: Math.max(0, parseInt(e.target.value, 10) || 0) + 1 })} />
            </label>
            <label className="fld">
              Avance de l’horloge de l’appareil (s)
              <input type="number" aria-label="Avance de l’horloge (s)" value={d.clockOffset} onChange={num('clockOffset')} />
            </label>
            <div className="fld">
              Heure affichée par l’appareil maintenant
              <span className="row tight">
                <input aria-label="Heure de l’appareil" placeholder="10:32:05" value={clock} onChange={(e) => setClock(e.target.value)} />
                <button
                  type="button"
                  onClick={() => {
                    const off = offsetFromClock(clock);
                    if (off === null) return notify('Écris l’heure de l’appareil, par exemple 10:32:05');
                    setD({ ...d, clockOffset: off });
                    notify(`Horloge ${fmtOffset(off)}`);
                  }}
                >
                  Calculer l’avance
                </button>
              </span>
            </div>
          </>
        ) : (
          <>
            <label className="fld">
              Chiffres
              <input type="number" min={0} max={8} value={d.digits} onChange={num('digits')} />
            </label>
            <label className="fld">
              Premier fichier de la session
              <input type="number" value={d.start} onChange={num('start')} />
            </label>
            <label className="fld">
              Au formatage
              <select value={d.fmt} onChange={(e) => setD({ ...d, fmt: e.target.value as Device['fmt'] })}>
                <option value="reset">repart à…</option>
                <option value="continue">continue</option>
              </select>
            </label>
            {d.fmt === 'reset' && (
              <label className="fld">
                Numéro après formatage
                <input type="number" value={d.reset} onChange={num('reset')} />
              </label>
            )}
          </>
        )}
      </div>
      {d.naming === 'timestamp' && (
        <p className="note">
          JJ jour, MM mois, AA ou AAAA année, HH heure, MM minutes (juste après HH), SS secondes ; le reste est recopié tel quel. Par exemple JJMMAA_HHMMSS, AAAA-MM-JJ_HH-mm-SS. L’heure utilisée est celle du clic sur « Lancer une prise », corrigée de l’avance de l’horloge.
        </p>
      )}
      <p>
        Aperçu : <span className="file" data-testid="device-preview">{d.naming === 'timestamp' ? timestampName(d, Date.now()) : fileName(d, d.start)}</span>
      </p>
      {d.naming === 'timestamp' &&
        timestampFormatIssues(d.tsFormat).map((m) => (
          <p key={m} className="notice">
            Attention : {m}.
          </p>
        ))}
      {used && (device?.start !== d.start || device?.clockOffset !== d.clockOffset) && (
        <p className="note">Ce changement s’applique aussi aux prises déjà notées. En cours de tournage, pour un simple décalage du compteur, utilise plutôt « Recalage ».</p>
      )}
      {used && device && device.naming !== d.naming && <p className="notice">Les noms de toutes les prises déjà notées pour cet appareil vont changer.</p>}
    </Modal>
  );
}

/** Device clock minus now, in seconds, from a "HH:MM:SS" reading (null if unreadable). */
export function offsetFromClock(text: string, now = new Date()): number | null {
  const m = /^(\d{1,2})[:h ]?(\d{2})[: ]?(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const dev = new Date(now);
  dev.setHours(Number(m[1]), Number(m[2]), Number(m[3]), now.getMilliseconds());
  let off = Math.round((dev.getTime() - now.getTime()) / 1000);
  // Closest interpretation across midnight.
  if (off > 43200) off -= 86400;
  if (off < -43200) off += 86400;
  return off;
}
