import React, { useEffect, useState } from 'react';

const COLORS = [
  ['0', 'Default'], ['1', 'Red'], ['2', 'Orange'], ['3', 'Yellow'],
  ['4', 'Green'], ['5', 'Cyan'], ['6', 'Purple'], ['7', 'Pink'],
];

export default function FiltersDialog({ open, onClose, sources, filters, savedFilters, onApply, onSave, onDeleteSaved }) {
  const [draft, setDraft] = useState(filters || { tags: [], sourceId: '', color: '' });
  const [name, setName] = useState('');

  useEffect(() => {
    if (open) setDraft(filters || { tags: [], sourceId: '', color: '' });
  }, [open, filters]);

  if (!open) return null;

  const apply = () => {
    onApply({
      tags: draft.tags || [],
      sourceId: draft.sourceId || '',
      color: draft.color === '' || draft.color == null ? '' : Number(draft.color),
    });
    onClose();
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal modal-small" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Filter cards</h2>
            <p className="modal-subtitle">Hide cards that do not match. Filters apply to both Canvas and Graph.</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose}>×</button>
        </div>

        <label className="filter-field">
          <span>Tags (all must match, comma separated)</span>
          <input
            value={(draft.tags || []).join(', ')}
            placeholder="e.g. important, exam"
            onChange={(event) => setDraft({ ...draft, tags: event.target.value.split(',').map((tag) => tag.trim().replace(/^#/, '').toLowerCase()).filter(Boolean) })}
          />
        </label>

        <label className="filter-field">
          <span>Source document</span>
          <select value={draft.sourceId || ''} onChange={(event) => setDraft({ ...draft, sourceId: event.target.value })}>
            <option value="">Any document</option>
            {(sources || []).map((source) => <option key={source.id} value={source.id}>{source.name}</option>)}
          </select>
        </label>

        <label className="filter-field">
          <span>Card colour</span>
          <select value={draft.color === '' || draft.color == null ? '' : String(draft.color)} onChange={(event) => setDraft({ ...draft, color: event.target.value })}>
            <option value="">Any colour</option>
            {COLORS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>

        {savedFilters && savedFilters.length > 0 && (
          <div className="saved-filters">
            <div className="section-label">Saved filters</div>
            {savedFilters.map((item) => (
              <div key={item.id} className="saved-filter-row">
                <button type="button" onClick={() => { setDraft(item.filter); }}>{item.name}</button>
                <button type="button" className="danger" onClick={() => onDeleteSaved(item.id)}>×</button>
              </div>
            ))}
          </div>
        )}

        <div className="filter-save-row">
          <input value={name} placeholder="Filter name" onChange={(event) => setName(event.target.value)} />
          <button
            type="button"
            className="secondary-button"
            disabled={!name.trim()}
            onClick={() => { onSave(name.trim(), draft); setName(''); }}
          >
            Save filter
          </button>
        </div>

        <div className="modal-footer">
          <button type="button" className="secondary-button" onClick={() => { onApply(null); onClose(); }}>Clear filters</button>
          <button type="button" className="primary-button" onClick={apply}>Apply filters</button>
        </div>
      </div>
    </div>
  );
}
