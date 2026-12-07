import { EditorDoc } from './doc';
import { EditorController } from './controller';

/** One editor session for the whole app run, so switching pages never loses the work. */
let ctl: EditorController | null = null;
export function editorSession(): EditorController {
  if (!ctl) { ctl = new EditorController(new EditorDoc(1920, 1080, '#ffffff')); }
  (window as unknown as { __editor?: EditorController }).__editor = ctl;   // handy for automated UI tests
  return ctl;
}
