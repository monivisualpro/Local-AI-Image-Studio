import { useSyncExternalStore } from 'react';
import type { EditorController } from './controller';

/** Re-renders the component whenever the editor document or tool state changes. */
export function useEditor(ctl: EditorController) {
  useSyncExternalStore(f => ctl.subscribe(f), () => ctl.ver + ctl.doc.version * 1e-3 + (ctl.busy ? 0.0005 : 0));
  return ctl;
}
