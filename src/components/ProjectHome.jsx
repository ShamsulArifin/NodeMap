import React, { useState } from 'react';

export default function ProjectHome({
  project,
  onAddFiles,
  onToggleSource,
  onRemoveSource,
  onGenerate,
  onDeleteProject,
  generating,
  offline,
}) {
  const [enhance, setEnhance] = useState(false);
  const selected = (project.activeSourceIds || []).length;
  const sources = project.sources || [];

  return (
    <div className="project-home">
      <div className="project-home-card">
        <span className="eyebrow">Project workspace</span>
        <h1>{project.name}</h1>
        <p className="project-home-lead">
          Add the documents for this project, choose which ones to include, then generate the canvas and graph.
          Each project opens in its own tab.
        </p>

        <div className="project-home-actions">
          <button type="button" className="primary-button" onClick={() => onAddFiles(enhance)} disabled={generating}>
            {generating ? 'Reading files…' : '+ Add documents'}
          </button>
          <label className={`inline-check ${generating || offline ? 'disabled' : ''}`}>
            <input type="checkbox" checked={enhance && !offline} disabled={generating || offline} onChange={(event) => setEnhance(event.target.checked)} />
            {offline ? 'AI needs a connected backend' : 'Enhance structure with AI'}
          </label>
        </div>

        <div className="project-files">
          <div className="project-files-head">
            <strong>Documents</strong>
            <span>{sources.length} added · {selected} selected</span>
          </div>
          {!sources.length && (
            <div className="project-files-empty">No documents yet. Add a .txt, .md, .doc, .docx or .pdf file to begin.</div>
          )}
          {sources.map((source) => {
            const active = (project.activeSourceIds || []).includes(source.id);
            return (
              <div key={source.id} className="project-file-row">
                <label className="project-file-main">
                  <input type="checkbox" checked={active} onChange={() => onToggleSource(source.id)} />
                  <span className="file-name">📄 {source.name}</span>
                  <span className="file-meta">{(source.blocks || []).length} blocks</span>
                </label>
                <button
                  type="button"
                  className="project-file-remove"
                  title="Remove document from project"
                  onClick={() => onRemoveSource(source.id)}
                >
                  ×
                </button>
              </div>
            );
          })}
        </div>

        <div className="project-home-footer">
          <button
            type="button"
            className="primary-button generate-button"
            disabled={!selected || generating}
            onClick={onGenerate}
          >
            Generate map from {selected} selected {selected === 1 ? 'file' : 'files'} →
          </button>
          <button type="button" className="text-danger-button" onClick={onDeleteProject}>
            Delete project
          </button>
        </div>
      </div>
    </div>
  );
}
