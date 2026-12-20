import { valueText } from '../model/exports';
import { keyFields } from '../model/keyfields';
import type { Shot } from '../model/types';
import { useProject } from '../store/store';

/**
 * The shot's framing properties (type, size, camera move...) on one line.
 * `labelled` shows property names, for the focused shot; otherwise values only.
 */
export function KeyProps({ shot, labelled, className }: { shot: Shot; labelled?: boolean; className?: string }) {
  const p = useProject();
  const items = keyFields(p)
    .map((f) => ({ f, v: valueText(shot.values[f.id]) }))
    .filter((x) => x.v);
  if (!items.length) return null;
  if (!labelled) return <span className={`keyprops ${className ?? ''}`}>{items.map((x) => x.v).join(' · ')}</span>;
  return (
    <div className={`keyprops labelled ${className ?? ''}`} aria-label="Propriétés du plan">
      {items.map(({ f, v }) => (
        <span key={f.id} className="kp">
          <span className="kp-l">{f.name}</span> <span className="kp-v">{v}</span>
        </span>
      ))}
    </div>
  );
}
