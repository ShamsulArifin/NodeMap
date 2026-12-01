import React, { useState } from 'react';

export function CreateProjectDialog({ open, onClose, onCreate, busy }) {
  const [name, setName] = useState('');
  if (!open) return null;

  const submit = () => {
    const clean = name.trim();
    if (clean && !busy) onCreate(clean);
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal modal-small" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Create a project</h2>
            <p className="modal-subtitle">Give it a name, then add the documents you want to study.</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">×</button>
        </div>
        <input
          className="project-name-input"
          autoFocus
          value={name}
          placeholder="e.g. Biology — Cell Structure"
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') submit(); }}
        />
        <div className="modal-footer">
          <button type="button" className="secondary-button" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="primary-button" onClick={submit} disabled={!name.trim() || busy}>
            {busy ? 'Creating…' : 'Create project'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ProjectsDialog({ open, onClose, projects, onOpen, onDelete }) {
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>All projects</h2>
            <p className="modal-subtitle">Each project keeps its own documents, canvas, graph and hidden nodes.</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="saved-list">
          {!projects.length && <p className="empty-list">No projects yet. Use “+ New project” to create one.</p>}
          {projects.map((project) => (
            <div key={project.id} className="saved-item">
              <div className="saved-info">
                <div className="saved-title">{project.name}</div>
                <div className="saved-meta">
                  {project.nodeCount} nodes · {project.sourceCount} documents
                  {project.updatedAt ? ` · ${new Date(project.updatedAt).toLocaleString()}` : ''}
                </div>
              </div>
              <button type="button" className="small-button" onClick={() => onOpen(project.id)}>Open tab</button>
              <button type="button" className="small-button danger" onClick={() => onDelete(project.id)}>Delete</button>
            </div>
          ))}
        </div>
        <div className="modal-footer">
          <button type="button" className="secondary-button" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
