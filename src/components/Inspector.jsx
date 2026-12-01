import React from 'react';
import { api } from '../lib/api';

function renderExcerpt(text, quote) {
  if (!text) return <span className="muted">No excerpt available.</span>;
  if (!quote) return <>{text}</>;
  const index = text.indexOf(quote);
  if (index === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, index)}
      <mark>{quote}</mark>
      {text.slice(index + quote.length)}
    </>
  );
}

function locationLabel(ref) {
  if (!ref) return 'Document root';
  const parts = [];
  if (ref.page) parts.push(`Page ${ref.page}`);
  if (ref.blockIndex != null) parts.push(`Block ${ref.blockIndex + 1}`);
  return parts.length ? parts.join(' · ') : 'Document';
}

export default function Inspector({
  node,
  path,
  source,
  onClose,
  onFindVideos,
  onOpenSource,
  hidden,
  hiddenNodes,
  onRestore,
  onHide,
  onDisconnect,
  linkedCount,
  backlinks,
  onNavigate,
  onAddTag,
  onRemoveTag,
}) {
  const [tagInput, setTagInput] = React.useState('');
  const hiddenSection = hiddenNodes.length > 0 && (
    <div className="inspector-section hidden-section">
      <div className="section-label">Hidden nodes ({hiddenNodes.length})</div>
      <div className="hidden-list">
        {hiddenNodes.map((item) => (
          <div key={item.id} className="hidden-row">
            <span title={item.label}>{item.label}</span>
            <button type="button" onClick={() => onRestore(item.id)}>Restore</button>
          </div>
        ))}
      </div>
      <p className="inspector-note">Hidden nodes and their children are excluded from both views.</p>
    </div>
  );

  if (!node) {
    return (
      <aside className="inspector">
        <div className="inspector-placeholder">
          <div className="placeholder-icon">◎</div>
          <h3>No node selected</h3>
          <p>Click any node to see its source, watch a related video, or hide/disconnect it.</p>
        </div>
        {hiddenSection}
      </aside>
    );
  }

  const ref = node.source;
  const canOpenSource = Boolean(ref && source);
  const hasFile = Boolean(source && source.storedPath);
  const isHidden = hidden && hidden.has(node.id);

  return (
    <aside className="inspector">
      <div className="inspector-header">
        <span className="eyebrow">Selected node</span>
        <button type="button" className="icon-button" title="Close details" onClick={onClose}>×</button>
      </div>

      <h2 className="inspector-title">{node.label}</h2>

      {path && path.length > 1 && (
        <div className="breadcrumb">
          {path.map((item, index) => (
            <React.Fragment key={item.id}>
              {index > 0 && <span className="crumb-sep">/</span>}
              <span className={index === path.length - 1 ? 'crumb current' : 'crumb'}>{item.label}</span>
            </React.Fragment>
          ))}
        </div>
      )}

      <div className="inspector-section">
        <div className="section-label">Tags</div>
        <div className="tag-chips">
          {(node.tags || []).map((tag) => (
            <span key={tag} className="tag-chip">
              #{tag}
              <button type="button" title={`Remove ${tag}`} onClick={() => onRemoveTag(tag)}>×</button>
            </span>
          ))}
          {!(node.tags || []).length && <span className="muted">No tags yet</span>}
        </div>
        <form
          className="tag-form"
          onSubmit={(event) => {
            event.preventDefault();
            const clean = tagInput.trim().replace(/^#/, '').toLowerCase();
            if (clean) onAddTag(clean);
            setTagInput('');
          }}
        >
          <input value={tagInput} placeholder="Add a tag…" onChange={(event) => setTagInput(event.target.value)} />
          <button type="submit">Add</button>
        </form>
      </div>

      {backlinks && backlinks.length > 0 && (
        <div className="inspector-section">
          <div className="section-label">Connected nodes ({backlinks.length})</div>
          <div className="hidden-list">
            {backlinks.map((item) => (
              <div key={`${item.id}-${item.reason}`} className="hidden-row">
                <span title={`${item.label} — ${item.reason}`}>{item.label}</span>
                <button type="button" onClick={() => onNavigate(item.id)}>{item.reason}</button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="inspector-section">
        <div className="section-label">Source</div>
        {source ? (
          <div className="source-card">
            <div className="source-name">📄 {source.name}</div>
            <div className="source-meta">
              {source.type?.toUpperCase()} · {locationLabel(ref)}
            </div>
          </div>
        ) : (
          <p className="muted">This node has no linked source.</p>
        )}
      </div>

      <div className="inspector-section">
        <div className="section-label">Source excerpt</div>
        <blockquote className="excerpt">{renderExcerpt(ref && ref.excerpt, ref && ref.quote)}</blockquote>
      </div>

      <div className="inspector-actions">
        <button
          type="button"
          className="primary-button"
          disabled={!canOpenSource}
          onClick={() => canOpenSource && onOpenSource(node)}
        >
          Open in source (split view)
        </button>
        <button
          type="button"
          className="secondary-button"
          disabled={!hasFile}
          title={hasFile ? 'Download the original file' : 'Original file is not available for this project'}
          onClick={() => hasFile && window.open(api.sourceFileUrl(source.id), '_blank', 'noopener')}
        >
          Download file
        </button>
        <button type="button" className="secondary-button video-find-button" onClick={() => onFindVideos(node)}>
          ▶ Find videos for this
        </button>
        <button
          type="button"
          className="secondary-button"
          disabled={isHidden}
          title="Hide this node and all its children from both views"
          onClick={() => onHide(node.id)}
        >
          {isHidden ? 'Node is hidden' : 'Hide this node'}
        </button>
        <button
          type="button"
          className="secondary-button"
          disabled={linkedCount === 0}
          title="Remove all connections to this node without hiding it"
          onClick={() => onDisconnect(node.id)}
        >
          Disconnect links ({linkedCount})
        </button>
      </div>

      {hiddenSection}
    </aside>
  );
}
