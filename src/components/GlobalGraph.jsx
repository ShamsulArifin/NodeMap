import React, { useMemo, useState } from 'react';
import GraphView from './GraphView';
import { buildGlobalGraph, findSharedConcepts } from '../lib/mindmap';
import { collectNodes } from '../lib/obsidian';

export default function GlobalGraph({ projects, onClose, onNavigate, onMerge }) {
  const graph = useMemo(() => buildGlobalGraph(projects), [projects]);
  const graphNodes = useMemo(() => collectNodes(graph.root), [graph]);
  const shared = useMemo(() => findSharedConcepts(projects), [projects]);
  const sources = useMemo(() => projects.flatMap((project) => project.sources || []), [projects]);

  const [mergeOpen, setMergeOpen] = useState(false);
  const [sourceId, setSourceId] = useState('');
  const [targetId, setTargetId] = useState(projects[0] ? projects[0].id : '');

  const submitMerge = () => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    onMerge(sourceId, targetId);
    setMergeOpen(false);
  };

  return (
    <div className="modal-backdrop global-backdrop" onMouseDown={onClose}>
      <div className="global-graph-panel" onMouseDown={(event) => event.stopPropagation()}>
        <header className="global-header">
          <div>
            <span className="eyebrow">Cross-project view</span>
            <h2>Global graph · {projects.length} projects</h2>
            <p>Nodes are coloured by source. Shared concepts appear across multiple projects.</p>
          </div>
          <div className="global-header-actions">
            <button type="button" className="secondary-button" onClick={() => setMergeOpen((value) => !value)}>Merge projects</button>
            <button type="button" className="icon-button" title="Close" onClick={onClose}>×</button>
          </div>
        </header>

        {mergeOpen && (
          <div className="merge-box">
            <span>Merge project</span>
            <select value={sourceId} onChange={(event) => setSourceId(event.target.value)}>
              <option value="">Choose source…</option>
              {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
            </select>
            <span>into</span>
            <select value={targetId} onChange={(event) => setTargetId(event.target.value)}>
              {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
            </select>
            <button type="button" className="primary-button" onClick={submitMerge} disabled={!sourceId || sourceId === targetId}>Merge</button>
          </div>
        )}

        <div className="global-graph-body">
          <div className="global-graph-canvas">
            <GraphView
              root={graph.root}
              edges={graph.edges}
              sources={sources}
              selectedId={null}
              onSelect={(nodeId) => {
                const target = graphNodes.find((node) => node.id === nodeId);
                if (target && target.projectId && target.originId) onNavigate(target.projectId, target.originId);
              }}
              matches={new Set()}
              zoomSignal={{ type: 'reset', stamp: 1 }}
            />
          </div>
          <aside className="shared-panel">
            <div className="section-label">Shared concepts ({shared.length})</div>
            {!shared.length && <p className="muted">No duplicate concepts found between projects.</p>}
            {shared.map((entry) => (
              <div key={entry.label.toLowerCase()} className="shared-concept">
                <strong>{entry.label}</strong>
                <small>{entry.occurrences.map((item) => item.projectName).join(' · ')}</small>
                <button type="button" onClick={() => onNavigate(entry.occurrences[0].projectId, entry.occurrences[0].nodeId)}>
                  Open first
                </button>
              </div>
            ))}
          </aside>
        </div>
      </div>
    </div>
  );
}
