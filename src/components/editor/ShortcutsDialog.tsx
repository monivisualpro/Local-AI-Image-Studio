import React, { useState, useEffect, useRef } from 'react';
import type { CommandRegistry, CommandDef } from '../../editor/commands';
import { Modal, cx, inputCls } from '../ui';

interface ShortcutRow {
  id: string;
  title: string;
  category: string;
  defaultKeys: string[];
  currentKey: string;
  enabled: boolean;
}

export const ShortcutsDialog: React.FC<{ registry: CommandRegistry; defs: CommandDef[]; onClose: () => void; open: boolean }> = ({ registry, defs, onClose, open }) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('All');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<Record<string, string[]>>({});
  const captureRef = useRef<HTMLInputElement>(null);

  const categories = ['All', ...new Set(defs.map(d => d.category).sort())];

  // Build rows
  const rows: ShortcutRow[] = defs.map(def => ({
    id: def.id,
    title: def.title,
    category: def.category,
    defaultKeys: def.keys ?? [],
    currentKey: registry.bindings[def.id] || '',
    enabled: def.enabled ? def.enabled() : true,
  }));

  // Detect conflicts
  useEffect(() => {
    const map: Record<string, string[]> = {};
    for (const row of rows) {
      if (row.currentKey) {
        const norm = row.currentKey.toLowerCase();
        if (!map[norm]) map[norm] = [];
        map[norm].push(row.id);
      }
    }
    const conflictMap: Record<string, string[]> = {};
    for (const [chord, ids] of Object.entries(map)) {
      if (ids.length > 1) conflictMap[chord] = ids;
    }
    setConflicts(conflictMap);
  }, [rows, registry.bindings]);

  const filteredRows = rows.filter(r => {
    if (category !== 'All' && r.category !== category) return false;
    if (!search) return true;
    const s = search.toLowerCase();
    return r.title.toLowerCase().includes(s) || r.currentKey.toLowerCase().includes(s) || r.id.toLowerCase().includes(s);
  });

  const hasConflicts = Object.keys(conflicts).length > 0;

  const startCapture = (id: string) => {
    setEditingId(id);
    setTimeout(() => captureRef.current?.focus(), 0);
  };

  const handleKeyDown = (e: React.KeyboardEvent, row: ShortcutRow) => {
    if (e.key === 'Escape') {
      setEditingId(null);
      return;
    }
    if (['Control', 'Meta', 'Alt', 'Shift', 'CapsLock'].includes(e.key)) return;

    e.preventDefault();
    const parts: string[] = [];
    if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');
    let key = e.key;
    if (key === ' ') key = 'Space';
    else if (key.length === 1) key = key.toUpperCase();
    else key = key.replace(/^Arrow/, '');
    if (!['Control', 'Meta', 'Alt', 'Shift'].includes(key)) parts.push(key);
    const chord = parts.join('+');

    // Check for conflicts
    const existing = Object.entries(registry.bindings).find(([id, c]) => c === chord && id !== row.id);
    if (existing) {
      if (!window.confirm(`"${chord}" is already assigned to "${existing[0]}". Override?`)) {
        setEditingId(null);
        return;
      }
    }

    registry.setBinding(row.id, chord);
    setEditingId(null);
  };

  const resetToDefault = (row: ShortcutRow) => {
    if (row.defaultKeys[0]) {
      registry.setBinding(row.id, row.defaultKeys[0]);
    } else {
      registry.resetBinding(row.id);
    }
  };

  const resetAll = () => {
    if (window.confirm('Reset all shortcuts to defaults?')) {
      registry.resetAll();
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Keyboard Shortcuts" wide>
      <div className="flex flex-col h-[600px]">
        {/* Toolbar */}
        <div className="flex flex-wrap gap-2 mb-3 p-2 bg-inset border border-line/70 rounded-[8px]">
          <input
            type="text"
            placeholder="Search commands…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className={cx(inputCls, 'flex-1 min-w-[200px] text-xs')}
            aria-label="Search shortcuts"
          />
          <select aria-label="Filter shortcuts by category" value={category} onChange={e => setCategory(e.target.value)} className={cx(inputCls, 'w-40 text-xs')}>
            {categories.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          {hasConflicts && (
            <span className="flex items-center gap-1 text-[11px] text-[#FFB547]">
              ⚠ {Object.keys(conflicts).length} conflict{Object.keys(conflicts).length !== 1 ? 's' : ''}
            </span>
          )}
          <button onClick={resetAll} className="px-3 py-1.5 text-[11px] text-dim hover:text-ink border border-line rounded-[6px]">
            Reset All
          </button>
        </div>

        {/* List */}
        <div className="flex-1 overflow-auto">
          {filteredRows.length === 0 ? (
            <div className="p-8 text-center text-faint">No shortcuts match your search.</div>
          ) : (
            <table className="w-full text-left text-[12px]">
              <thead>
                <tr className="border-b border-line/70 text-faint">
                  <th className="p-2 w-1/3">Command</th>
                  <th className="p-2 w-1/5">Category</th>
                  <th className="p-2">Shortcut</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map(row => {
                  const isConflict = Object.values(conflicts).flat().includes(row.id);
                  return (
                    <tr key={row.id} className={cx('border-b border-white/[0.03] hover:bg-raised', !row.enabled && 'text-dim italic', isConflict && 'bg-[#FF5C70]/05')}>
                      <td className={cx('p-2', row.enabled ? 'text-ink' : 'text-dim')}>{row.title}{row.enabled ? '' : ' (not available now)'}</td>
                      <td className="p-2 text-dim text-[11px]">{row.category}</td>
                      <td className="p-2">
                        {editingId === row.id ? (
                          <input
                            ref={captureRef}
                            type="text"
                            readOnly
                            placeholder="Press keys…"
                            className={cx(inputCls, 'w-full text-center text-accent', isConflict && 'ring-1 ring-[#FF5C70]')}
                            onKeyDown={e => handleKeyDown(e, row)}
                            onBlur={() => setEditingId(null)}
                            aria-label="Press new shortcut"
                          />
                        ) : (
                          <button
                            onClick={() => startCapture(row.id)}
                            disabled={!row.enabled}
                            className={cx(
                              'w-full px-2 py-1 text-center rounded-[6px] font-mono text-[11px] transition-colors',
                              row.currentKey
                                ? 'bg-raised text-ink border border-line hover:border-accent/50'
                                : 'bg-[#11151C] text-faint border border-line/70 hover:border-line',
                              isConflict && 'text-[#FFB547] border-[#FFB547]/40',
                              editingId === row.id && 'ring-1 ring-accent'
                            )}
                          >
                            {row.currentKey || '—'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Conflicts detail */}
        {hasConflicts && (
          <details className="p-2 bg-[#FF5C70]/05 border border-[#FF5C70]/20 rounded-[8px]">
            <summary className="cursor-pointer text-xs font-semibold text-[#FFB547]">Conflicts ({Object.keys(conflicts).length})</summary>
            <div className="mt-2 space-y-1 text-[11px]">
              {Object.entries(conflicts).map(([chord, ids]) => (
                <div key={chord} className="flex items-center gap-2 text-ink">
                  <kbd className="px-1.5 py-0.5 bg-raised border border-line rounded font-mono text-[10px]">{chord}</kbd>
                  <span>{ids.join(', ')}</span>
                </div>
              ))}
            </div>
          </details>
        )}

        {/* Footer */}
        <div className="flex justify-end gap-2 pt-3 border-t border-line/70">
          <button onClick={onClose} className="px-4 py-2 text-[12px] rounded-[8px] border border-line text-dim hover:text-ink">Done</button>
        </div>
      </div>
    </Modal>
  );
};