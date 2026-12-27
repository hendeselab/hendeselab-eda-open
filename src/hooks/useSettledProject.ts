import { useEffect, useState } from 'react';
import type { ProjectGraph } from '../core/types';

/**
 * The project as it was when editing last paused. Pour filling, rule checks and
 * simulations read this one, so dragging a part never waits for them. Opening
 * another project switches immediately.
 */
export function useSettledProject(project: ProjectGraph, quietMs = 120): ProjectGraph {
  const [settled, setSettled] = useState(project);
  useEffect(() => {
    if (settled === project) return;
    const id = window.setTimeout(() => setSettled(project), quietMs);
    return () => window.clearTimeout(id);
  }, [project, quietMs, settled]);
  return settled.uuid === project.uuid ? settled : project;
}
