import React, { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';

export default function SourceReader({ source, sourceRef, onClose, onAddCard, offline }) {
  const containerRef = useRef(null);
  const [selection, setSelection] = useState(null);

  const targetIndex = sourceRef && sourceRef.blockIndex;

  useEffect(() => {
    if (targetIndex == null) return;
    const element = containerRef.current && containerRef.current.querySelector(`[data-block-index="${targetIndex}"]`);
    if (element) element.scrollIntoView({ block: 'center' });
  }, [targetIndex, source && source.id]);

  const handleMouseUp = () => {
    const selectionObject = window.getSelection();
    const text = selectionObject ? selectionObject.toString().trim() : '';
    if (!text || text.length < 2) {
      setSelection(null);
      return;
    }
    const anchor = selectionObject.anchorNode;
    const element = anchor && anchor.nodeType === 1 ? anchor : anchor && anchor.parentElement;
    const block = element && element.closest('[data-block-index]');
    if (!block) {
      setSelection(null);
      return;
    }
    setSelection({ text, blockIndex: Number(block.dataset.blockIndex) });
  };

  const addCard = () => {
    if (!selection) return;
    onAddCard(selection.text, selection.blockIndex);
    const selectionObject = window.getSelection();
    if (selectionObject) selectionObject.removeAllRanges();
    setSelection(null);
  };

  const blocks = (source && source.blocks) || [];
  let lastPage = null;

  return (
    <section className="reader-pane">
      <header className="reader-header">
        <div className="reader-heading">
          <span className="eyebrow">Source reader</span>
          <h2>{source ? source.name : 'No source'}</h2>
          <p>{blocks.length} blocks · select any text to create a linked card</p>
        </div>
        <button type="button" className="icon-button" title="Close reader" onClick={onClose}>×</button>
      </header>

      {selection && (
        <div className="selection-bar">
          <span title={selection.text}>“{selection.text.slice(0, 70)}{selection.text.length > 70 ? '…' : ''}”</span>
          <button type="button" className="primary-button" onClick={addCard}>+ Add as card</button>
        </div>
      )}

      <div className="reader-body" ref={containerRef} onMouseUp={handleMouseUp}>
        {blocks.map((block) => {
          const pageLabel = block.page && block.page !== lastPage ? <div className="reader-page">Page {block.page}</div> : null;
          lastPage = block.page;
          const isTarget = targetIndex === block.index;
          const className = `reader-block ${block.type || 'paragraph'} ${isTarget ? 'target' : ''}`;
          return (
            <React.Fragment key={block.id || block.index}>
              {pageLabel}
              <div className={className} data-block-index={block.index}>
                {block.text}
              </div>
            </React.Fragment>
          );
        })}
        {!blocks.length && <p className="muted">No text blocks are available for this source.</p>}
      </div>

      {source && source.storedPath && (
        <div className="reader-footer">
          <a href={api.sourceFileUrl(source.id)} target="_blank" rel="noopener noreferrer">Download original file ↗</a>
          {!offline && <a href={api.sourceViewUrl(source.id, sourceRef)} target="_blank" rel="noopener noreferrer">Open standalone view ↗</a>}
        </div>
      )}
    </section>
  );
}
