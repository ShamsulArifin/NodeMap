import React, { useEffect, useMemo, useState } from 'react';

export default function CommandPalette({ open, onClose, commands }) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setIndex(0);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const clean = query.trim().toLowerCase();
    if (!clean) return commands.slice(0, 12);
    return commands.filter((command) => `${command.label} ${command.hint || ''}`.toLowerCase().includes(clean)).slice(0, 12);
  }, [commands, query]);

  if (!open) return null;

  const run = (command) => {
    if (!command) return;
    onClose();
    command.action();
  };

  return (
    <div className="modal-backdrop palette-backdrop" onMouseDown={onClose}>
      <div className="command-palette" onMouseDown={(event) => event.stopPropagation()}>
        <div className="palette-input-row">
          <span>⌕</span>
          <input
            autoFocus
            value={query}
            placeholder="Type a command…"
            onChange={(event) => { setQuery(event.target.value); setIndex(0); }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') { event.preventDefault(); setIndex((value) => Math.min(filtered.length - 1, value + 1)); }
              if (event.key === 'ArrowUp') { event.preventDefault(); setIndex((value) => Math.max(0, value - 1)); }
              if (event.key === 'Enter') { event.preventDefault(); run(filtered[index]); }
              if (event.key === 'Escape') onClose();
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="palette-list">
          {!filtered.length && <div className="palette-empty">No matching commands</div>}
          {filtered.map((command, position) => (
            <button
              key={command.label}
              type="button"
              className={`palette-item ${position === index ? 'active' : ''}`}
              onMouseEnter={() => setIndex(position)}
              onClick={() => run(command)}
            >
              <span className="palette-icon">{command.icon || '›'}</span>
              <span className="palette-label">{command.label}</span>
              <span className="palette-hint">{command.hint}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
