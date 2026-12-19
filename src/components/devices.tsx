import { useEffect, useState } from 'react';
import { makeDevice } from '../model/factory';
import { fileName, formatTimestamp, timestampFormatIssues, timestampName } from '../model/numbering';
import { addDeviceEvent, deleteDevice, insertBefore } from '../model/ops';
import type { Device } from '../model/types';
import { useDerived } from '../store/derived';
import { useStore } from '../store/store';
import { Modal } from './ui';

/** Current time, refreshed every second while `active`. */
function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

const fmtOffset = (s: number) => (s === 0 ? 'à l’heure' : `${s > 0 ? 'en avance' : 'en retard'} de ${Math.abs(s)} s`);

/** Device cards with next file name and check status (shooting view header). */
export function DeviceBar() {
  const { p, N } = useDerived();
  const [check, setCheck] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [edit, setEdit] = useState<Device | 'new' | null>(null);
  const [clock, setClock] = useState<string | null>(null);
  const now = useNow(p.devices.some((d) => d.naming === 'timestamp'));
  return (
    <div className="devices" aria-label="Appareils">
      {p.devices.map((d) => {
        const nx = N.next[d.id];
        const rolling = !!p.settings.rolling[d.id];
        if (d.naming === 'timestamp')
          return (
            <div className={`device ${rolling ? '' : 'off'}`} key={d.id} data-testid={`device-${d.name}`}>
              <div className="device-b">
                <div className="device-h">
                  <b>{d.name}</b>
                  <span className="muted">carte {nx.card}</span>
                </div>
                <div className="device-n stamp" aria-label={`Prochain fichier ${d.name}`}>
                  <small>maintenant</small>
                  {timestampName(d, now)}
                </div>
                <div className="device-s">Horodaté, horloge {fmtOffset(d.clockOffset)}</div>
                <div className="device-a">
                  <button className="grow" onClick={() => setClock(d.id)}>
                    Régler l’horloge
                  </button>
                  <button onClick={() => setMenu(d.id)} aria-label={`Actions ${d.name}`}>
                    Plus
                  </button>
                </div>
              </div>
            </div>
          );
        const n = N.sinceCheck[d.id];
        const lc = N.lastCheck[d.id];
        let cls = '';
        let txt: string;
        if (lc && !lc.ok && n === 0) {
          cls = 'bad';
          txt = 'Écart au dernier contrôle';
        } else if (n === 0 && lc) {
          cls = 'good';
          txt = 'Vérifié';
        } else if (n === 0) txt = 'Aucune prise';
        else {
          txt = `${n} prise${n > 1 ? 's' : ''} sans contrôle`;
          if (n >= 8) cls = 'warn';
        }
        return (
          <div className={`device ${rolling ? '' : 'off'}`} key={d.id} data-testid={`device-${d.name}`}>
            <div className="device-b">
              <div className="device-h">
                <b>{d.name}</b>
                <span className="muted">carte {nx.card}</span>
              </div>
              <div className="device-n" aria-label={`Prochain fichier ${d.name}`}>
                <small>prochain</small>
                {nx.name}
              </div>
              <div className={`device-s ${cls}`}>{txt}</div>
              <div className="device-a">
                <button className="grow" onClick={() => setCheck(d.id)}>
                  Contrôler
                </button>
                <button onClick={() => setMenu(d.id)} aria-label={`Actions ${d.name}`}>
                  Plus
                </button>
              </div>
            </div>
          </div>
        );
      })}
      <button className="add-device" onClick={() => setEdit('new')}>
        Ajouter un appareil
      </button>
      {clock && <ClockDialog deviceId={clock} onClose={() => setClock(null)} />}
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
                  }, 'Contrôle conforme')
                }
              >
                <b>
                  Ajouter {diff} fichier{diff > 1 ? 's' : ''} hors app juste avant ce contrôle
                </b>
                <span className="note">Le plus simple si tu ne sais pas où ils se placent.</span>
              </button>
              <button onClick={() => fix((x) => void insertBefore(x, checkId, 'take', { shotIds: x.settings.currentShotId ? [x.settings.currentShotId] : [] }), 'Prise oubliée ajoutée, à compléter dans le journal')}>
                <b>C’était une prise oubliée</b>
                <span className="note">Ajoute une prise sur le plan en cours, juste avant ce contrôle.</span>
              </button>
            </>
          )}
          <button onClick={onClose}>
            <b>Corriger dans le journal</b>
            <span className="note">Le menu ⋯ de chaque événement permet d’insérer ou de supprimer au bon endroit ; le contrôle repassera au vert tout seul.</span>
          </button>
          <button onClick={() => fix((x) => void addDeviceEvent(x, 'set', deviceId, result.value + 1), 'Compteur recalé')}>
            <b>Recaler sans corriger</b>
            <span className="note">La suite repart du bon numéro ; les prises depuis le dernier contrôle restent marquées incertaines.</span>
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
      title={`Contrôle, ${d.name}`}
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
      <p>Numéro du dernier fichier enregistré, tel qu’affiché sur l’appareil :</p>
      <input className="big" autoFocus inputMode="numeric" aria-label="Numéro affiché" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
      <p className="note">
        L’app attend {expected} ({fileName(d, expected)}).
      </p>
    </Modal>
  );
}

function DeviceMenu({ deviceId, onClose, onEdit, onCheck }: { deviceId: string; onClose: () => void; onEdit: (d: Device) => void; onCheck: (id: string) => void }) {
  const { p, N } = useDerived();
  const update = useStore((s) => s.update);
  const notify = useStore((s) => s.notify);
  const d = p.devices.find((x) => x.id === deviceId)!;
  const [setOpen, setSetOpen] = useState(false);
  const [val, setVal] = useState(String(N.next[deviceId].num));
  const [confirmFormat, setConfirmFormat] = useState(false);
  const rolling = !!p.settings.rolling[deviceId];

  if (setOpen)
    return (
      <Modal
        title={`Recaler ${d.name}`}
        onClose={onClose}
        actions={
          <>
            <button onClick={onClose}>Annuler</button>
            <button
              className="primary"
              onClick={() => {
                const n = parseInt(val, 10);
                if (Number.isNaN(n)) return notify('Entre un numéro');
                update((x) => void addDeviceEvent(x, 'set', deviceId, n));
                notify('Prochain : ' + fileName(d, n));
                onClose();
              }}
            >
              Recaler
            </button>
          </>
        }
      >
        <p>Numéro du prochain fichier qui sera enregistré :</p>
        <input className="big" autoFocus inputMode="numeric" aria-label="Prochain numéro" value={val} onChange={(e) => setVal(e.target.value)} />
      </Modal>
    );

  if (confirmFormat)
    return (
      <Modal
        title={`Formater la carte de ${d.name} ?`}
        onClose={onClose}
        actions={
          <>
            <button onClick={() => onCheck(deviceId)}>Contrôler d’abord</button>
            <button
              className="primary"
              onClick={() => {
                update((x) => void addDeviceEvent(x, 'format', deviceId));
                notify('Carte formatée');
                onClose();
              }}
            >
              Formater quand même
            </button>
          </>
        }
      >
        <p>{N.sinceCheck[deviceId]} prise(s) n’ont pas été contrôlées. Après le formatage, les numéros ne pourront plus être vérifiés sur la carte.</p>
      </Modal>
    );

  return (
    <Modal title={d.name} onClose={onClose} actions={<button onClick={onClose}>Fermer</button>}>
      <div className="stack">
        <button onClick={() => update((x) => void (x.settings.rolling[deviceId] = !rolling), { undo: false })}>
          <b>{rolling ? 'Ne tourne pas' : 'Tourne'} pour les prochaines prises</b>
          <span className="note">Raccourci des pastilles « Tournent » sous le bouton de prise.</span>
        </button>
        <button
          onClick={() => {
            update((x) => void addDeviceEvent(x, 'extra', deviceId));
            notify('Fichier hors app noté');
            onClose();
          }}
        >
          <b>Fichier hors app</b>
          <span className="note">
            {d.naming === 'timestamp' ? 'Faux départ, test, son d’ambiance : noté au journal à l’heure actuelle.' : 'Faux départ, test, son d’ambiance : avance le compteur sans prise.'}
          </span>
        </button>
        <button
          onClick={() => {
            if (d.naming !== 'timestamp' && N.sinceCheck[deviceId] > 0) return setConfirmFormat(true);
            update((x) => void addDeviceEvent(x, 'format', deviceId));
            notify('Carte formatée');
            onClose();
          }}
        >
          <b>Formatage de la carte</b>
          <span className="note">
            {d.naming === 'timestamp'
              ? 'Noté au journal ; les noms horodatés ne changent pas.'
              : `${d.fmt === 'reset' ? `La numérotation repart à ${fileName(d, d.reset)}` : 'La numérotation continue'} (réglable dans Modifier).`}
          </span>
        </button>
        {d.naming !== 'timestamp' && (
          <button onClick={() => setSetOpen(true)}>
            <b>Recaler le compteur</b>
            <span className="note">Fixe le prochain numéro de fichier.</span>
          </button>
        )}
        <button onClick={() => onEdit(d)}>
          <b>Modifier l’appareil</b>
          <span className="note">Nom, format des noms de fichier, comportement au formatage.</span>
        </button>
      </div>
    </Modal>
  );
}

export function DeviceEditor({ device, onClose }: { device: Device | null; onClose: () => void }) {
  const { p } = useDerived();
  const update = useStore((s) => s.update);
  const [d, setD] = useState<Device>(() => device ?? makeDevice(`Cam ${String.fromCharCode(65 + p.devices.length)}`));
  const used = !!device && p.events.some((e) => (e.k === 'take' ? e.devices.includes(device.id) : e.device === device.id));
  const num = (k: keyof Device) => (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: parseInt(e.target.value, 10) || 0 });
  const save = () => {
    update((x) => {
      const i = x.devices.findIndex((y) => y.id === d.id);
      if (i >= 0) x.devices[i] = d;
      else {
        x.devices.push(d);
        x.settings.rolling[d.id] = true;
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
              Avance de l’horloge de l’appareil (s)
              <input type="number" aria-label="Avance de l’horloge (s)" value={d.clockOffset} onChange={num('clockOffset')} />
            </label>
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
      {used && d.naming === 'counter' && <p className="note">Changer le premier fichier renumérote toute la session. En cours de tournage, utilise plutôt « Recaler le compteur ».</p>}
      {used && device && device.naming !== d.naming && <p className="notice">Les noms de toutes les prises déjà notées pour cet appareil vont changer.</p>}
    </Modal>
  );
}

/** Align a timestamp device's clock: the user reads the time on the device. */
function ClockDialog({ deviceId, onClose }: { deviceId: string; onClose: () => void }) {
  const { p } = useDerived();
  const update = useStore((s) => s.update);
  const notify = useStore((s) => s.notify);
  const d = p.devices.find((x) => x.id === deviceId)!;
  const [t, setT] = useState(() => formatTimestamp('HH:mm:SS', new Date(Date.now() + d.clockOffset * 1000)));
  const takes = p.events.filter((e) => e.k === 'take' && e.devices.includes(deviceId)).length;
  const submit = () => {
    const m = /^(\d{1,2})[:h ]?(\d{2})[: ]?(\d{2})$/.exec(t.trim());
    if (!m) return notify('Écris l’heure de l’appareil, par exemple 10:32:05');
    const now = new Date();
    const dev = new Date(now);
    dev.setHours(Number(m[1]), Number(m[2]), Number(m[3]), now.getMilliseconds());
    let off = Math.round((dev.getTime() - now.getTime()) / 1000);
    // Closest interpretation across midnight.
    if (off > 43200) off -= 86400;
    if (off < -43200) off += 86400;
    update((x) => void (x.devices.find((y) => y.id === deviceId)!.clockOffset = off));
    notify(`${d.name} : horloge ${fmtOffset(off)}`);
    onClose();
  };
  return (
    <Modal
      title={`Horloge de ${d.name}`}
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
      <p>Heure affichée sur l’appareil, à la seconde près :</p>
      <input className="big" autoFocus aria-label="Heure de l’appareil" value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
      <p className="note">
        L’écart avec l’heure de cet ordinateur corrige les noms de fichiers{takes ? `, y compris ceux des ${takes} prises déjà notées` : ''}. Actuellement : horloge {fmtOffset(d.clockOffset)}.
      </p>
    </Modal>
  );
}
