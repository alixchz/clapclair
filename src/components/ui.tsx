import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { RATING_LABEL, RATINGS } from '../model/numbering';
import type { FieldDef, FieldValue, Rating } from '../model/types';
import { useStore } from '../store/store';

/* ---------- Modal (native <dialog>) ---------- */

export function Modal(props: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  actions?: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const onClose = useRef(props.onClose);
  onClose.current = props.onClose;
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    const cancel = (e: Event) => {
      e.preventDefault();
      onClose.current();
    };
    d.addEventListener('cancel', cancel);
    return () => d.removeEventListener('cancel', cancel);
  }, []);
  return (
    <dialog
      ref={ref}
      className={props.wide ? 'modal wide' : 'modal'}
      aria-label={props.title}
      onMouseDown={(e) => {
        if (e.target === ref.current) props.onClose();
      }}
    >
      <div className="modal-body">
        <h2>{props.title}</h2>
        {props.children}
      </div>
      {props.actions && <div className="modal-actions">{props.actions}</div>}
    </dialog>
  );
}

/** Small promise-free confirm built on Modal. */
export function useConfirm() {
  const [state, setState] = useState<null | { title: string; body: ReactNode; ok: string; danger?: boolean; run: () => void }>(null);
  const ask = useCallback(
    (title: string, body: ReactNode, run: () => void, ok = 'Confirmer', danger = false) => setState({ title, body, ok, run, danger }),
    [],
  );
  const node = state ? (
    <Modal
      title={state.title}
      onClose={() => setState(null)}
      actions={
        <>
          <button onClick={() => setState(null)}>Annuler</button>
          <button
            className={state.danger ? 'danger-solid' : 'primary'}
            onClick={() => {
              state.run();
              setState(null);
            }}
          >
            {state.ok}
          </button>
        </>
      }
    >
      {state.body}
    </Modal>
  ) : null;
  return { ask, node };
}

/* ---------- Toast ---------- */

export function Toast() {
  const t = useStore((s) => s.toast);
  return (
    <div className={t ? 'toast show' : 'toast'} role="status" aria-live="polite">
      {t?.msg}
    </div>
  );
}

/* ---------- Typed value editor ---------- */

export function FieldInput(props: {
  field: FieldDef;
  value: FieldValue | undefined;
  onChange: (v: FieldValue) => void;
  compact?: boolean;
}) {
  const { field: f, value, onChange } = props;
  const listId = useId();
  const label = f.name;
  switch (f.type) {
    case 'checkbox':
      return <input type="checkbox" aria-label={label} checked={value === true} onChange={(e) => onChange(e.target.checked)} />;
    case 'number':
      return (
        <DraftInput
          aria-label={label}
          inputMode="decimal"
          value={value === null || value === undefined ? '' : String(value)}
          onCommit={(t) => {
            const n = Number(t.replace(',', '.'));
            onChange(t.trim() === '' || !Number.isFinite(n) ? null : n);
          }}
        />
      );
    case 'longtext':
      return <DraftText aria-label={label} rows={props.compact ? 2 : 4} value={value == null ? '' : String(value)} onCommit={(t) => onChange(t || null)} />;
    case 'list':
    case 'multiselect':
      return (
        <DraftText
          aria-label={label}
          rows={3}
          placeholder="Un élément par ligne"
          value={Array.isArray(value) ? value.join('\n') : value == null ? '' : String(value)}
          onCommit={(t) => onChange(t.split('\n').map((x) => x.trim()).filter(Boolean))}
        />
      );
    case 'select':
      return (
        <>
          <DraftInput aria-label={label} list={listId} value={value == null ? '' : String(value)} onCommit={(t) => onChange(t.trim() || null)} />
          <datalist id={listId}>
            {(f.options ?? []).map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
        </>
      );
    default:
      return <DraftInput aria-label={label} value={value == null ? '' : String(value)} onCommit={(t) => onChange(t || null)} />;
  }
}

/**
 * Local draft that follows the stored value. Synced during render, not in an
 * effect, so that switching to another record never shows (or commits) the
 * previous record's text for a frame.
 */
function useSyncedDraft(value: string) {
  const [draft, setDraft] = useState(value);
  const [prev, setPrev] = useState(value);
  if (value !== prev) {
    setPrev(value);
    setDraft(value);
  }
  return { value: value !== prev ? value : draft, set: setDraft };
}

/**
 * Inputs that keep a local draft and commit on blur / Enter, so that every
 * keystroke does not create an undo step.
 */
export function DraftInput({
  value,
  onCommit,
  ...rest
}: { value: string; onCommit: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const draft = useSyncedDraft(value);
  const setDraft = draft.set;
  return (
    <input
      {...rest}
      value={draft.value}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => draft.value !== value && onCommit(draft.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') setDraft(value);
        rest.onKeyDown?.(e);
      }}
    />
  );
}

export function DraftText({
  value,
  onCommit,
  ...rest
}: { value: string; onCommit: (v: string) => void } & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'>) {
  const draft = useSyncedDraft(value);
  const setDraft = draft.set;
  return <textarea {...rest} value={draft.value} onChange={(e) => setDraft(e.target.value)} onBlur={() => draft.value !== value && onCommit(draft.value)} />;
}

/* ---------- Ratings ---------- */

export function RatingBadge({ rank, children }: { rank: number; children?: ReactNode }) {
  const cls = rank >= 0 ? RATINGS[rank] : '';
  return <span className={`badge ${cls}`}>{children ?? (rank >= 0 ? RATING_LABEL[RATINGS[rank] as Rating] : '–')}</span>;
}

/* ---------- Multi-selection with shift ranges ---------- */

export function useMultiSelect(visibleIds: string[]) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const anchor = useRef<string | null>(null);
  // Drop ids that disappeared (deleted, filtered out stays selected on purpose).
  const ids = useMemo(() => new Set(visibleIds), [visibleIds]);
  const toggle = useCallback(
    (id: string, shift = false) => {
      // Read the anchor now: the state updater may run after it changes.
      const from = anchor.current;
      setSel((prev) => {
        const next = new Set(prev);
        if (shift && from && ids.has(from)) {
          const a = visibleIds.indexOf(from);
          const b = visibleIds.indexOf(id);
          const [lo, hi] = a < b ? [a, b] : [b, a];
          const on = !prev.has(id) || prev.has(from);
          for (const x of visibleIds.slice(lo, hi + 1)) on ? next.add(x) : next.delete(x);
        } else if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
      anchor.current = id;
    },
    [ids, visibleIds],
  );
  const clear = useCallback(() => setSel(new Set()), []);
  const setMany = useCallback((list: string[], on = true) => {
    setSel((prev) => {
      const next = new Set(prev);
      for (const x of list) on ? next.add(x) : next.delete(x);
      return next;
    });
  }, []);
  const ordered = visibleIds.filter((id) => sel.has(id));
  return { sel, toggle, clear, setMany, ordered, count: sel.size };
}

/* ---------- Resizable table columns ---------- */

export function useColumnWidths(key: string, defaults: Record<string, number>) {
  const storeKey = `clapclair:widths:${key}`;
  const [widths, setWidths] = useState<Record<string, number>>(() => {
    try {
      return { ...defaults, ...JSON.parse(localStorage.getItem(storeKey) ?? '{}') };
    } catch {
      return defaults;
    }
  });
  const set = useCallback(
    (col: string, w: number) =>
      setWidths((prev) => {
        const next = { ...prev, [col]: Math.max(48, Math.min(900, Math.round(w))) };
        try {
          localStorage.setItem(storeKey, JSON.stringify(next));
        } catch {
          /* private mode */
        }
        return next;
      }),
    [storeKey],
  );
  const reset = useCallback((col: string) => set(col, defaults[col]), [set, defaults]);
  return { widths, set, reset };
}

export function ResizableTh({
  width,
  onResize,
  children,
  className,
  onClick,
  sort,
}: {
  width: number;
  onResize: (w: number) => void;
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  sort?: 'asc' | 'desc' | null;
}) {
  const start = useRef<{ x: number; w: number } | null>(null);
  return (
    <th style={{ width }} className={className} aria-sort={sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : undefined}>
      {onClick ? (
        <button className="th-btn" onClick={onClick}>
          {children}
          {sort && <span aria-hidden="true">{sort === 'asc' ? ' ▲' : ' ▼'}</span>}
        </button>
      ) : (
        children
      )}
      <span
        className="col-resize"
        role="separator"
        aria-orientation="vertical"
        aria-label="Redimensionner la colonne"
        tabIndex={0}
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          start.current = { x: e.clientX, w: width };
          document.body.classList.add('resizing');
        }}
        onPointerMove={(e) => {
          if (start.current) onResize(start.current.w + e.clientX - start.current.x);
        }}
        onPointerUp={() => {
          start.current = null;
          document.body.classList.remove('resizing');
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') onResize(width - 20);
          if (e.key === 'ArrowRight') onResize(width + 20);
        }}
      />
    </th>
  );
}

/* ---------- Misc ---------- */

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function useKey(handler: (e: KeyboardEvent) => void, active = true) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!active) return;
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (document.querySelector('dialog[open]')) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return;
      ref.current(e);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [active]);
}

/* ---------- Resizable panes ---------- */

/**
 * Vertical divider between two panes. `side` says which pane it resizes:
 * the one on its left or on its right. Drag, arrow keys, double-click to reset.
 */
export function Gutter({
  width,
  onResize,
  onReset,
  side,
  label,
  min = 180,
  keepMain = 320,
}: {
  width: number;
  onResize: (w: number) => void;
  onReset: () => void;
  side: 'left' | 'right';
  label: string;
  min?: number;
  /** Space always left to the other panes. */
  keepMain?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; w: number; max: number } | null>(null);
  const clamp = (w: number, max: number) => Math.round(Math.max(min, Math.min(max, w)));
  const maxNow = () => {
    const parent = ref.current?.parentElement;
    // Leave room for the other panes: at least keepMain px for the main one.
    return parent ? Math.max(min, parent.clientWidth - keepMain - otherWidth(parent, ref.current!)) : 900;
  };
  return (
    <div
      ref={ref}
      className="gutter"
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      tabIndex={0}
      title="Glisser pour redimensionner, double-clic pour revenir à la largeur par défaut"
      onPointerDown={(e) => {
        e.preventDefault();
        ref.current!.setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, w: width, max: maxNow() };
        ref.current!.classList.add('drag');
        document.body.classList.add('resizing');
      }}
      onPointerMove={(e) => {
        const s = start.current;
        if (!s) return;
        const dx = e.clientX - s.x;
        onResize(clamp(s.w + (side === 'left' ? dx : -dx), s.max));
      }}
      onPointerUp={() => {
        start.current = null;
        ref.current?.classList.remove('drag');
        document.body.classList.remove('resizing');
      }}
      onPointerCancel={() => {
        start.current = null;
        ref.current?.classList.remove('drag');
        document.body.classList.remove('resizing');
      }}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const step = (e.key === 'ArrowRight' ? 20 : -20) * (side === 'left' ? 1 : -1);
        onResize(clamp(width + step, maxNow()));
      }}
    />
  );
}

/** Width taken by the panes other than the main one and the one being resized. */
function otherWidth(parent: HTMLElement, gutter: HTMLElement): number {
  const cols = getComputedStyle(parent).gridTemplateColumns.split(' ').map(parseFloat);
  const i = [...parent.children].indexOf(gutter);
  // Columns: pane, gutter, pane, gutter, pane... Sum all gutters and every pane
  // except the two neighbours of this gutter (one of them is the main pane).
  return cols.reduce((a, w, j) => (j === i - 1 || j === i + 1 ? a : a + (Number.isFinite(w) ? w : 0)), 0);
}
