/** Edit > Preferences > History Log: the undo history as a plain text file. */
export interface LogEntry { index: number; label: string; current: boolean }
export function historyLogText(docName: string, entries: LogEntry[], when: Date): string {
  const clean = (s: string) => s.replace(/[\r\n\t]+/g, ' ').trim();
  const lines = [`History log for ${clean(docName) || 'Untitled'}`, `Saved ${when.toISOString().replace('T', ' ').slice(0, 19)} UTC`, `Undo history: ${entries.length} step${entries.length === 1 ? '' : 's'} (older steps are dropped to protect memory).`, ''];
  entries.forEach((e, i) => lines.push(`${String(i + 1).padStart(3, ' ')}. ${clean(e.label) || '(no name)'}${e.current ? '   <- current state' : ''}`));
  return lines.join('\r\n') + '\r\n';
}
