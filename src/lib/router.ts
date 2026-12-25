import { useEffect, useState } from 'react';

export type ViewId = 'decoupage' | 'timeline' | 'planning' | 'personnages' | 'accessoires' | 'tournage' | 'derushage' | 'reglages';
export const VIEWS: { id: ViewId; label: string }[] = [
  { id: 'decoupage', label: 'Découpage' },
  { id: 'planning', label: 'Planning' },
  { id: 'tournage', label: 'Tournage' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'personnages', label: 'Personnages' },
  { id: 'accessoires', label: 'Accessoires' },
  { id: 'derushage', label: 'Dérushage' },
  { id: 'reglages', label: 'Réglages' },
];

export interface Route {
  projectId: string | null;
  view: ViewId;
}

/** Hash routing keeps the app servable from any static host (GitHub Pages). */
export function parseHash(hash: string): Route {
  const m = /^#\/p\/([^/]+)(?:\/([a-z]+))?/.exec(hash);
  if (!m) return { projectId: null, view: 'decoupage' };
  // "frise" was the timeline's address before it was renamed.
  const id = m[2] === 'frise' ? 'timeline' : m[2];
  const view = VIEWS.some((v) => v.id === id) ? (id as ViewId) : 'decoupage';
  return { projectId: decodeURIComponent(m[1]), view };
}

export const href = (projectId: string | null, view: ViewId = 'decoupage') =>
  projectId ? `#/p/${encodeURIComponent(projectId)}/${view}` : '#/';

export function navigate(projectId: string | null, view?: ViewId) {
  location.hash = href(projectId, view);
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const on = () => setRoute(parseHash(location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
