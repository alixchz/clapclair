import { useRef, useState } from 'react';
import { useConfirm } from '../components/ui';
import { demoProject } from '../lib/demo';
import { navigate } from '../lib/router';
import { downloadBlob, fileSlug } from '../lib/sheets';
import { flushNow, useStore } from '../store/store';
import { get } from 'idb-keyval';

export function Home({ notFound }: { notFound?: boolean }) {
  const metas = useStore((s) => s.metas);
  const st = useStore.getState;
  const [name, setName] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const { ask, node } = useConfirm();
  const sorted = [...metas].sort((a, b) => b.updatedAt - a.updatedAt);

  const create = async () => {
    const id = await st().create(name.trim() || 'Nouveau tournage');
    navigate(id, 'decoupage');
  };

  const backup = async (id: string) => {
    await flushNow();
    const p = await get(`clapclair:project:${id}`);
    if (p) downloadBlob(`${fileSlug(p.name)}_sauvegarde.json`, JSON.stringify({ app: 'clapclair', savedAt: Date.now(), project: p }), 'application/json');
  };

  return (
    <div className="home">
      <header className="home-head">
        <div className="brand">
          <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={36} height={36} />
          <h1>ClapClair</h1>
        </div>
        <p className="lede">Découpage, planning, accessoires et suivi des prises, du premier tableur jusqu’au montage.</p>
      </header>

      {notFound && <p className="notice bad">Ce tournage n’existe pas sur cet appareil. Il a peut-être été créé sur un autre ordinateur : ouvre sa sauvegarde ci-dessous.</p>}

      <section className="home-new">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <label className="fld grow">
            Nom du tournage
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Court-métrage, clip, 48h…" />
          </label>
          <button className="primary" type="submit">
            Créer le tournage
          </button>
        </form>
        <div className="row">
          <button onClick={() => fileRef.current?.click()}>Ouvrir une sauvegarde (.json)</button>
          <button
            onClick={async () => {
              const id = await st().create(undefined, demoProject());
              navigate(id, 'planning');
            }}
          >
            Essayer avec un exemple
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            aria-label="Fichier de sauvegarde"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                const id = await st().importBackup(JSON.parse(await f.text()));
                navigate(id, 'decoupage');
              } catch (err) {
                st().notify('Ouverture impossible : ' + (err as Error).message);
              }
            }}
          />
        </div>
      </section>

      <section>
        <h2 className="sect-title">Tournages sur cet appareil</h2>
        {!sorted.length ? (
          <p className="muted">Aucun tournage pour l’instant. Crée-en un, puis importe ta shotlist (xlsx ou csv).</p>
        ) : (
          <ul className="proj-list">
            {sorted.map((m) => (
              <li key={m.id} className="proj">
                <a className="proj-main" href={`#/p/${m.id}/decoupage`}>
                  <span className="proj-name">{m.name}</span>
                  <span className="muted">
                    {m.shots} plans, {m.takes} prises, modifié le {new Date(m.updatedAt).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}
                  </span>
                </a>
                <div className="proj-acts">
                  <button onClick={() => void backup(m.id)}>Sauvegarder</button>
                  <button
                    onClick={async () => {
                      const id = await st().duplicate(m.id);
                      if (id) st().notify('Copie créée');
                    }}
                  >
                    Dupliquer
                  </button>
                  <button
                    className="danger"
                    onClick={() =>
                      ask(
                        `Supprimer « ${m.name} » ?`,
                        <p>Le tournage sera effacé de cet appareil. Pense à le sauvegarder avant si tu veux le garder.</p>,
                        () => void st().remove(m.id),
                        'Supprimer',
                        true,
                      )
                    }
                  >
                    Supprimer
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <footer className="home-foot muted">
        Tout reste sur cet appareil, dans le navigateur, et fonctionne sans connexion une fois la page chargée. Pour passer à un autre appareil, sauvegarde le tournage puis ouvre la sauvegarde là-bas.
      </footer>
      {node}
    </div>
  );
}
