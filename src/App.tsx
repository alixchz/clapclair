import { useEffect, useState } from 'react';
import { Toast } from './components/ui';
import { useRoute } from './lib/router';
import { useStore } from './store/store';
import { Home } from './views/Home';
import { ProjectShell } from './views/ProjectShell';

export function App() {
  const route = useRoute();
  const ready = useStore((s) => s.ready);
  const project = useStore((s) => s.project);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    void useStore.getState().init();
  }, []);

  useEffect(() => {
    if (!ready) return;
    setMissing(false);
    if (route.projectId) void useStore.getState().open(route.projectId).then((ok) => setMissing(!ok));
    else useStore.getState().close();
  }, [ready, route.projectId]);

  let body;
  if (!ready) body = null;
  else if (!route.projectId) body = <Home />;
  else if (missing) body = <Home notFound />;
  else if (project?.id === route.projectId) body = <ProjectShell view={route.view} />;
  else body = null;

  return (
    <>
      {body}
      <Toast />
    </>
  );
}
