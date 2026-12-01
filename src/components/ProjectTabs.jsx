import React from 'react';

export default function ProjectTabs({ projects, activeId, onSelect, onClose, onNew, onOpenSaved }) {
  return (
    <div className="project-tabs">
      <div className="project-tabs-list">
        {projects.map((project) => (
          <div key={project.id} className={`project-tab ${project.id === activeId ? 'active' : ''}`}>
            <button type="button" className="project-tab-main" onClick={() => onSelect(project.id)}>
              <span className="tab-icon">◈</span>
              <span className="tab-name">{project.name}</span>
            </button>
            <button
              type="button"
              className="project-tab-close"
              title="Close tab"
              onClick={() => onClose(project.id)}
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="project-tab-add" title="Create a new project" onClick={onNew}>
        + New project
      </button>
      <button type="button" className="project-tab-add subtle" title="Browse all projects" onClick={onOpenSaved}>
        All projects
      </button>
    </div>
  );
}
