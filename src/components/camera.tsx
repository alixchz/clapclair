import { navigate } from '../lib/router';
import { useDerived } from '../store/derived';
import { useStore } from '../store/store';

/** Day selector value of the shooting view meaning "all shots, film order". */
export const ALL_SHOTS = '__all__';

/** "Roll": small button opening a shot in the shooting view, on the day it is planned. */
export function CameraButton({ shotId, label }: { shotId: string; label: string }) {
  const { p, dayOf } = useDerived();
  const update = useStore((s) => s.update);
  return (
    <button
      className="small camera-btn"
      title="Ouvrir ce plan dans la vue Tournage"
      aria-label={`Roll, plan ${label}`}
      onClick={(e) => {
        // Inside a clickable table row: do not open the shot panel too.
        e.stopPropagation();
        update(
          (d) => {
            d.settings.currentShotId = shotId;
            d.settings.currentDayId = dayOf.get(shotId) ?? ALL_SHOTS;
          },
          { undo: false },
        );
        navigate(p.id, 'tournage');
      }}
    >
      🎥 Roll
    </button>
  );
}
