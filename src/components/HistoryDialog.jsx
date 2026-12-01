import React from 'react';

export default function HistoryDialog({ open, onClose, history, onRestore }) {
  if (!open) return null;
  const entries = (history && history.past ? history.past : []).slice().reverse();

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal modal-small" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Version history</h2>
            <p className="modal-subtitle">Recent snapshots of this project. Restoring creates a new undoable change.</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose}>×</button>
        </div>
        <div className="saved-list">
          {!entries.length && <p className="empty-list">No edits recorded yet. Structural changes are saved here automatically.</p>}
          {entries.map((entry, reversedIndex) => {
            const originalIndex = entries.length - 1 - reversedIndex;
            return (
              <div key={`${entry.at}-${originalIndex}`} className="saved-item">
                <div className="saved-info">
                  <div className="saved-title">{new Date(entry.at).toLocaleString()}</div>
                  <div className="saved-meta">{(entry.data.edges || []).length} links · {(entry.data.hiddenNodeIds || []).length} hidden</div>
                </div>
                <button type="button" className="small-button" onClick={() => onRestore(originalIndex)}>Restore</button>
              </div>
            );
          })}
        </div>
        <div className="modal-footer">
          <button type="button" className="secondary-button" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
