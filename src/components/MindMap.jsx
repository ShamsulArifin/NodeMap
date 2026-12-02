import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { COLOR_HEX, CARD_COLORS, collectNodes } from '../lib/obsidian';
import { passesFilter } from '../lib/mindmap';

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 2.2;
const CARD_W = 230;
const CARD_H = 108;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function kindIcon(kind) {
  if (kind === 'heading') return 'H';
  if (kind === 'list') return '•';
  if (kind === 'paragraph') return '¶';
  if (kind === 'root') return '◈';
  return '◇';
}

function truncate(value, max) {
  const text = String(value || '');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

const MindMap = forwardRef(function MindMap(
  {
    root,
    edges,
    sources,
    hidden,
    filters,
    selectedId,
    onSelect,
    matches,
    zoomSignal,
    onNodeChange,
    onAddEdge,
    onAddNode,
    onDeleteNode,
    onDeleteEdge,
    onAutoArrange,
  },
  ref,
) {
  const viewportRef = useRef(null);
  const interaction = useRef(null);
  const transformRef = useRef({ x: 80, y: 80, k: 0.85 });
  const [transform, setTransform] = useState({ x: 80, y: 80, k: 0.85 });
  const [tempEdge, setTempEdge] = useState(null);

  transformRef.current = transform;

  const nodes = useMemo(
    () => collectNodes(root).filter((node) => !(hidden && hidden.has(node.id)) && passesFilter(node, filters)),
    [root, hidden, filters],
  );
  const nodeById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const sourceById = useMemo(() => new Map((sources || []).map((source) => [source.id, source])), [sources]);
  const visibleEdges = useMemo(
    () => (edges || []).filter((edge) => nodeById.has(edge.from) && nodeById.has(edge.to)),
    [edges, nodeById],
  );

  const bounds = useMemo(() => {
    if (!nodes.length) return { minX: 0, minY: 0, maxX: 800, maxY: 600 };
    return {
      minX: Math.min(...nodes.map((n) => n.x || 0)) - 80,
      minY: Math.min(...nodes.map((n) => n.y || 0)) - 80,
      maxX: Math.max(...nodes.map((n) => (n.x || 0) + (n.width || CARD_W))) + 80,
      maxY: Math.max(...nodes.map((n) => (n.y || 0) + (n.height || CARD_H))) + 80,
    };
  }, [nodes]);

  const toWorld = (clientX, clientY) => {
    const rect = viewportRef.current.getBoundingClientRect();
    const current = transformRef.current;
    return {
      x: (clientX - rect.left - current.x) / current.k,
      y: (clientY - rect.top - current.y) / current.k,
    };
  };

  const fit = () => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    const width = Math.max(1, bounds.maxX - bounds.minX);
    const height = Math.max(1, bounds.maxY - bounds.minY);
    const k = clamp(Math.min(rect.width / width, rect.height / height) * 0.95, MIN_ZOOM, 1.15);
    setTransform({
      k,
      x: rect.width / 2 - ((bounds.minX + bounds.maxX) / 2) * k,
      y: rect.height / 2 - ((bounds.minY + bounds.maxY) / 2) * k,
    });
  };

  const zoomBy = (factor) => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    setTransform((current) => {
      const next = clamp(current.k * factor, MIN_ZOOM, MAX_ZOOM);
      const ratio = next / current.k;
      return {
        k: next,
        x: cx - (cx - current.x) * ratio,
        y: cy - (cy - current.y) * ratio,
      };
    });
  };

  const centerNode = (id) => {
    const node = nodeById.get(id);
    const viewport = viewportRef.current;
    if (!node || !viewport) return;
    const rect = viewport.getBoundingClientRect();
    const current = transformRef.current;
    setTransform({
      ...current,
      x: rect.width / 2 - (node.x + (node.width || CARD_W) / 2) * current.k,
      y: rect.height / 2 - (node.y + (node.height || CARD_H) / 2) * current.k,
    });
  };

  const getCenterWorld = () => {
    const viewport = viewportRef.current;
    if (!viewport) return { x: 100, y: 100 };
    const rect = viewport.getBoundingClientRect();
    const current = transformRef.current;
    return {
      x: (rect.width / 2 - current.x) / current.k,
      y: (rect.height / 2 - current.y) / current.k,
    };
  };

  const initialFocus = () => {
    const viewport = viewportRef.current;
    const rootNode = nodes[0];
    if (!viewport || !rootNode) return;
    const rect = viewport.getBoundingClientRect();
    const k = 0.7;
    setTransform({
      k,
      x: rect.width * 0.08 - (rootNode.x || 0) * k,
      y: rect.height / 2 - ((rootNode.y || 0) + (rootNode.height || CARD_H) / 2) * k,
    });
  };

  useImperativeHandle(ref, () => ({ fit, zoomBy, centerNode, getCenterWorld, initialFocus }));

  useEffect(() => {
    if (!zoomSignal) return;
    if (zoomSignal.type === 'reset') initialFocus();
    if (zoomSignal.type === 'fit') fit();
    if (zoomSignal.type === 'node' && zoomSignal.id) centerNode(zoomSignal.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoomSignal]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return undefined;
    const onWheel = (event) => {
      event.preventDefault();
      const rect = viewport.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      setTransform((current) => {
        const next = clamp(current.k * Math.exp(-event.deltaY * 0.0015), MIN_ZOOM, MAX_ZOOM);
        const ratio = next / current.k;
        return {
          k: next,
          x: px - (px - current.x) * ratio,
          y: py - (py - current.y) * ratio,
        };
      });
    };
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, []);

  const begin = (event, type, data) => {
    event.stopPropagation();
    const target = event.currentTarget;
    try {
      if (target.setPointerCapture) target.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic events do not have an active pointer; dragging still works.
    }
    interaction.current = {
      type,
      target,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      ...data,
    };
  };

  const onPointerMove = (event) => {
    const act = interaction.current;
    if (!act) return;
    const dx = event.clientX - act.startX;
    const dy = event.clientY - act.startY;
    const k = transformRef.current.k;

    if (act.type === 'pan') {
      setTransform({
        ...act.startTransform,
        x: act.startTransform.x + dx,
        y: act.startTransform.y + dy,
      });
    } else if (act.type === 'move') {
      onNodeChange(act.id, {
        x: Math.round(act.origX + dx / k),
        y: Math.round(act.origY + dy / k),
      });
    } else if (act.type === 'resize') {
      onNodeChange(act.id, {
        width: Math.round(Math.max(170, act.origW + dx / k)),
        height: Math.round(Math.max(84, act.origH + dy / k)),
      });
    } else if (act.type === 'connect') {
      setTempEdge({ from: act.id, ...toWorld(event.clientX, event.clientY) });
    }
  };

  const onPointerUp = (event) => {
    const act = interaction.current;
    interaction.current = null;
    try {
      if (act && act.target && act.target.hasPointerCapture && act.target.hasPointerCapture(act.pointerId)) {
        act.target.releasePointerCapture(act.pointerId);
      }
    } catch {
      // Ignore pointer capture cleanup failures.
    }
    if (act && act.type === 'connect') {
      const element = document.elementFromPoint(event.clientX, event.clientY);
      const card = element && element.closest('[data-node-id]');
      if (card && card.dataset.nodeId !== act.id) onAddEdge(act.id, card.dataset.nodeId);
    }
    setTempEdge(null);
  };

  const onBackgroundDown = (event) => {
    if (!event.target.dataset || event.target.dataset.background !== 'true') return;
    begin(event, 'pan', { startTransform: { ...transformRef.current } });
  };

  const svgWidth = Math.max(3000, bounds.maxX + 1200);
  const svgHeight = Math.max(2200, bounds.maxY + 1200);

  return (
    <div className="canvas-viewport" ref={viewportRef} onPointerDown={onBackgroundDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
      <div className="canvas-world" style={{ transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.k})` }}>
        <svg className="edge-layer" width={svgWidth} height={svgHeight} style={{ width: svgWidth, height: svgHeight }}>
          {visibleEdges.map((edge) => {
            const from = nodeById.get(edge.from);
            const to = nodeById.get(edge.to);
            const sx = (from.x || 0) + (from.width || CARD_W);
            const sy = (from.y || 0) + (from.height || CARD_H) / 2;
            const tx = to.x || 0;
            const ty = (to.y || 0) + (to.height || CARD_H) / 2;
            const bend = sx + Math.max(50, Math.abs(tx - sx) * 0.45);
            const midX = (sx + tx) / 2;
            const midY = (sy + ty) / 2;
            const highlighted = selectedId === edge.from || selectedId === edge.to;
            return (
              <g key={edge.id} className={`edge-group ${highlighted ? 'active' : ''}`}>
                <path
                  className="edge-path"
                  d={`M ${sx} ${sy} C ${bend} ${sy}, ${bend} ${ty}, ${tx} ${ty}`}
                  markerEnd="url(#arrowhead)"
                />
                <circle
                  className="edge-delete"
                  cx={midX}
                  cy={midY}
                  r="10"
                  onClick={(event) => { event.stopPropagation(); onDeleteEdge(edge.id); }}
                >
                  <title>Delete connection</title>
                </circle>
                <text className="edge-delete-text" x={midX} y={midY + 1} textAnchor="middle" dominantBaseline="central">×</text>
              </g>
            );
          })}
          {tempEdge && (() => {
            const from = nodeById.get(tempEdge.from);
            const sx = (from.x || 0) + (from.width || CARD_W);
            const sy = (from.y || 0) + (from.height || CARD_H) / 2;
            return <path className="edge-path temp" d={`M ${sx} ${sy} L ${tempEdge.x} ${tempEdge.y}`} />;
          })()}
          <defs>
            <marker id="arrowhead" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
              <polygon points="0 0, 9 3.5, 0 7" fill="var(--link)" />
            </marker>
          </defs>
        </svg>

        {nodes.map((node) => {
          const source = sourceById.get(node.source && node.source.sourceId);
          const color = Number(node.color || 0);
          return (
            <div
              key={node.id}
              data-node-id={node.id}
              className={`canvas-card ${selectedId === node.id ? 'selected' : ''} ${matches && matches.has(node.id) ? 'matched' : ''} ${color ? `color-${color}` : ''}`}
              style={{
                left: node.x || 0,
                top: node.y || 0,
                width: node.width || CARD_W,
                height: node.height || CARD_H,
                borderTopColor: COLOR_HEX[color] || COLOR_HEX[0],
              }}
              onPointerDown={(event) => begin(event, 'move', { id: node.id, origX: node.x || 0, origY: node.y || 0 })}
              onClick={() => onSelect(node.id)}
            >
              <div className="card-chrome">
                <span className="card-kind" title={node.kind || 'idea'}>{kindIcon(node.kind)}</span>
                <button
                  type="button"
                  className="card-color"
                  title="Change card colour"
                  style={{ background: COLOR_HEX[color] || COLOR_HEX[0] }}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    const next = CARD_COLORS[(CARD_COLORS.indexOf(color) + 1) % CARD_COLORS.length];
                    onNodeChange(node.id, { color: next });
                  }}
                />
                <button
                  type="button"
                  className="card-delete"
                  title="Delete card"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => { event.stopPropagation(); onDeleteNode(node.id); }}
                >
                  ×
                </button>
              </div>
              <input
                className="card-title"
                value={node.label || ''}
                placeholder="Untitled"
                onPointerDown={(event) => event.stopPropagation()}
                onChange={(event) => onNodeChange(node.id, { label: event.target.value })}
              />
              <textarea
                className="card-note"
                value={node.note || ''}
                placeholder="Add a note…"
                onPointerDown={(event) => event.stopPropagation()}
                onChange={(event) => onNodeChange(node.id, { note: event.target.value })}
              />
              {source && (
                <div className="card-source" title={`From ${source.name}`}>
                  📄 {truncate(source.name, 26)}
                </div>
              )}
              <div
                className="card-handle"
                title="Drag onto another card to connect"
                onPointerDown={(event) => begin(event, 'connect', { id: node.id })}
              />
              <div
                className="card-resize"
                title="Resize card"
                onPointerDown={(event) => begin(event, 'resize', { id: node.id, origW: node.width || CARD_W, origH: node.height || CARD_H })}
              />
            </div>
          );
        })}
      </div>

      <div className="map-toolbar canvas-toolbar">
        <button type="button" title="Zoom in" onClick={() => zoomBy(1.25)}>+</button>
        <button type="button" title="Zoom out" onClick={() => zoomBy(0.8)}>−</button>
        <button type="button" title="Fit to screen" onClick={fit}>⤢</button>
        <span className="toolbar-zoom">{Math.round(transform.k * 100)}%</span>
        <span className="toolbar-sep" />
        <button type="button" className="toolbar-wide" title="Add a card at the centre" onClick={() => { const point = getCenterWorld(); onAddNode(Math.round(point.x), Math.round(point.y)); }}>+ Card</button>
        <button type="button" className="toolbar-wide" title="Automatically arrange cards as a tree" onClick={onAutoArrange}>Auto arrange</button>
      </div>

      <div className="map-hint">
        Drag cards to move · Drag the right-hand dot to connect · Click a card to see its source · Scroll to zoom
      </div>
    </div>
  );
});

export default MindMap;
