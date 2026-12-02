import React, { useEffect, useMemo, useRef, useState } from 'react';
import { COLOR_HEX, collectNodes } from '../lib/obsidian';
import { passesFilter } from '../lib/mindmap';

const PALETTE = [
  '#00d9ff', '#30d158', '#ffd60a', '#ff9f0a', '#ff375f',
  '#bf5af2', '#ffffff', '#00ffa3', '#9aa0a6', '#ff453a',
];

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function shortLabel(value, max = 22) {
  const text = String(value || '');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export default function GraphView({ root, edges, sources, hidden, filters, selectedId, onSelect, matches, zoomSignal }) {
  const viewportRef = useRef(null);
  const positionsRef = useRef({});
  const velocitiesRef = useRef({});
  const heldRef = useRef(null);
  const interactionRef = useRef(null);
  const frameRef = useRef(null);
  const fitRef = useRef(null);

  const [positions, setPositions] = useState({});
  const [transform, setTransform] = useState({ x: 400, y: 300, k: 0.8 });
  const transformRef = useRef(transform);
  transformRef.current = transform;

  const [colorMode, setColorMode] = useState('source');
  const [showLabels, setShowLabels] = useState(true);
  const [restart, setRestart] = useState(0);
  const [hoveredId, setHoveredId] = useState(null);

  const nodes = useMemo(
    () => collectNodes(root).filter((node) => !(hidden && hidden.has(node.id)) && passesFilter(node, filters)),
    [root, hidden, filters],
  );
  const signature = useMemo(
    () => `${nodes.map((n) => n.id).join(',')}|${(edges || []).map((e) => `${e.id}:${e.from}:${e.to}`).join(',')}`,
    [nodes, edges],
  );

  const degree = useMemo(() => {
    const counts = new Map();
    (edges || []).forEach((edge) => {
      counts.set(edge.from, (counts.get(edge.from) || 0) + 1);
      counts.set(edge.to, (counts.get(edge.to) || 0) + 1);
    });
    return counts;
  }, [edges]);

  const sourceColor = useMemo(() => {
    const ids = [];
    nodes.forEach((node) => {
      const id = node.source && node.source.sourceId ? node.source.sourceId : 'none';
      if (!ids.includes(id)) ids.push(id);
    });
    return new Map(ids.map((id, index) => [id, PALETTE[index % PALETTE.length]]));
  }, [nodes]);

  useEffect(() => {
    const pos = {};
    const vel = {};
    const count = Math.max(1, nodes.length);
    nodes.forEach((node, index) => {
      const angle = (index / count) * Math.PI * 2;
      const radius = 90 + Math.sqrt(index) * 34;
      pos[node.id] = { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
      vel[node.id] = { x: 0, y: 0 };
    });
    positionsRef.current = pos;
    velocitiesRef.current = vel;
    heldRef.current = null;
    setPositions({ ...pos });

    let tick = 0;
    const simulate = () => {
      const p = positionsRef.current;
      const v = velocitiesRef.current;
      const list = nodes;

      for (let i = 0; i < list.length; i += 1) {
        for (let j = i + 1; j < list.length; j += 1) {
          const a = list[i];
          const b = list[j];
          const pa = p[a.id];
          const pb = p[b.id];
          const dx = pa.x - pb.x;
          const dy = pa.y - pb.y;
          const distanceSquared = dx * dx + dy * dy || 1;
          const distance = Math.sqrt(distanceSquared);
          if (distance > 420) continue;
          const force = (16000 / distanceSquared) * 0.5;
          const fx = (dx / distance) * force;
          const fy = (dy / distance) * force;
          v[a.id].x += fx;
          v[a.id].y += fy;
          v[b.id].x -= fx;
          v[b.id].y -= fy;
        }
      }

      (edges || []).forEach((edge) => {
        const pa = p[edge.from];
        const pb = p[edge.to];
        if (!pa || !pb) return;
        const dx = pb.x - pa.x;
        const dy = pb.y - pa.y;
        const distance = Math.hypot(dx, dy) || 1;
        const force = (distance - 105) * 0.014;
        const fx = (dx / distance) * force;
        const fy = (dy / distance) * force;
        v[edge.from].x += fx;
        v[edge.from].y += fy;
        v[edge.to].x -= fx;
        v[edge.to].y -= fy;
      });

      list.forEach((node) => {
        if (heldRef.current === node.id) return;
        const velocity = v[node.id];
        const point = p[node.id];
        velocity.x += -point.x * 0.0018;
        velocity.y += -point.y * 0.0018;
        velocity.x *= 0.86;
        velocity.y *= 0.86;
        point.x += velocity.x;
        point.y += velocity.y;
      });

      tick += 1;
      if (tick % 2 === 0) setPositions({ ...p });
      if (tick === 220 && !interactionRef.current && fitRef.current) fitRef.current();
      if (tick < 360) frameRef.current = requestAnimationFrame(simulate);
    };
    frameRef.current = requestAnimationFrame(simulate);

    const viewport = viewportRef.current;
    if (viewport) {
      const rect = viewport.getBoundingClientRect();
      const k = clamp(430 / (Math.sqrt(count) * 90), 0.3, 0.95);
      setTransform({ x: rect.width / 2, y: rect.height / 2, k });
    }

    return () => {
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, restart]);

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
    const points = Object.values(positionsRef.current);
    if (!viewport || !points.length) return;
    const rect = viewport.getBoundingClientRect();
    const minX = Math.min(...points.map((p) => p.x)) - 60;
    const maxX = Math.max(...points.map((p) => p.x)) + 60;
    const minY = Math.min(...points.map((p) => p.y)) - 60;
    const maxY = Math.max(...points.map((p) => p.y)) + 60;
    const k = clamp(Math.min(rect.width / (maxX - minX), rect.height / (maxY - minY)) * 0.95, 0.25, 1.4);
    setTransform({
      k,
      x: rect.width / 2 - ((minX + maxX) / 2) * k,
      y: rect.height / 2 - ((minY + maxY) / 2) * k,
    });
  };

  fitRef.current = fit;

  const zoomBy = (factor) => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    setTransform((current) => {
      const next = clamp(current.k * factor, 0.2, 2.5);
      const ratio = next / current.k;
      return {
        k: next,
        x: cx - (cx - current.x) * ratio,
        y: cy - (cy - current.y) * ratio,
      };
    });
  };

  const centerNode = (id) => {
    const point = positionsRef.current[id];
    const viewport = viewportRef.current;
    if (!point || !viewport) return;
    const rect = viewport.getBoundingClientRect();
    const current = transformRef.current;
    setTransform({
      ...current,
      x: rect.width / 2 - point.x * current.k,
      y: rect.height / 2 - point.y * current.k,
    });
  };

  useEffect(() => {
    if (!zoomSignal) return;
    if (zoomSignal.type === 'fit' || zoomSignal.type === 'reset') fit();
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
        const next = clamp(current.k * Math.exp(-event.deltaY * 0.0015), 0.2, 2.5);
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

  const beginPan = (event) => {
    if (!event.target.dataset || event.target.dataset.background !== 'true') return;
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* no active pointer */ }
    interactionRef.current = {
      type: 'pan',
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startTransform: { ...transformRef.current },
    };
  };

  const beginNodeDrag = (event, id) => {
    event.stopPropagation();
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* no active pointer */ }
    heldRef.current = id;
    interactionRef.current = { type: 'node', pointerId: event.pointerId, id };
  };

  const onPointerMove = (event) => {
    const action = interactionRef.current;
    if (!action) return;
    if (action.type === 'pan') {
      const dx = event.clientX - action.startX;
      const dy = event.clientY - action.startY;
      setTransform({
        ...action.startTransform,
        x: action.startTransform.x + dx,
        y: action.startTransform.y + dy,
      });
    } else if (action.type === 'node') {
      const point = toWorld(event.clientX, event.clientY);
      const current = positionsRef.current[action.id];
      if (current) {
        current.x = point.x;
        current.y = point.y;
        velocitiesRef.current[action.id] = { x: 0, y: 0 };
        setPositions({ ...positionsRef.current });
      }
    }
  };

  const onPointerUp = () => {
    interactionRef.current = null;
    heldRef.current = null;
  };

  const nodeColor = (node) => {
    if (colorMode === 'card' && Number(node.color)) return COLOR_HEX[node.color] || '#e2e8f0';
    if (node.kind === 'root') return '#ffffff';
    return sourceColor.get(node.source && node.source.sourceId ? node.source.sourceId : 'none') || '#e2e8f0';
  };

  const activeEdges = (edges || []).filter((edge) => positions[edge.from] && positions[edge.to]);

  return (
    <div className="graph-viewport" ref={viewportRef} onPointerDown={beginPan} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
      <div className="graph-panel graph-panel-left">
        <div className="graph-panel-title">◉ Graph view</div>
        <div className="graph-stats">{nodes.length} nodes · {activeEdges.length} links</div>
        <label className="graph-row">
          <span>Colour</span>
          <select value={colorMode} onChange={(event) => setColorMode(event.target.value)}>
            <option value="source">Source</option>
            <option value="card">Card</option>
          </select>
        </label>
        <label className="graph-row">
          <span>Labels</span>
          <input type="checkbox" checked={showLabels} onChange={(event) => setShowLabels(event.target.checked)} />
        </label>
      </div>

      <div className="graph-panel graph-panel-right">
        <button type="button" title="Zoom in" onClick={() => zoomBy(1.25)}>+</button>
        <button type="button" title="Zoom out" onClick={() => zoomBy(0.8)}>−</button>
        <button type="button" title="Fit graph" onClick={fit}>⤢</button>
        <button type="button" title="Re-run layout" onClick={() => setRestart((value) => value + 1)}>↻</button>
      </div>

      <svg className="graph-svg" width="100%" height="100%">
        <rect data-background="true" x="0" y="0" width="100%" height="100%" fill="transparent" />
        <g transform={`translate(${transform.x} ${transform.y}) scale(${transform.k})`}>
          <g className="graph-links">
            {activeEdges.map((edge) => {
              const from = positions[edge.from];
              const to = positions[edge.to];
              const related = hoveredId && (edge.from === hoveredId || edge.to === hoveredId);
              return (
                <line
                  key={edge.id}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  stroke={related ? 'var(--graph-link-strong)' : 'var(--graph-link)'}
                  strokeWidth={related ? 1.8 : 1}
                  strokeOpacity={hoveredId && !related ? 0.25 : 0.7}
                />
              );
            })}
          </g>
          <g className="graph-nodes">
            {nodes.map((node) => {
              const point = positions[node.id];
              if (!point) return null;
              const radius = node.kind === 'root' ? 9 : 4.5 + Math.min(7, (degree.get(node.id) || 0) * 1.1);
              const selected = node.id === selectedId;
              const matched = matches && matches.has(node.id);
              const dimmed = hoveredId && hoveredId !== node.id && !activeEdges.some((edge) => (edge.from === hoveredId && edge.to === node.id) || (edge.to === hoveredId && edge.from === node.id));
              return (
                <g
                  key={node.id}
                  className="graph-node"
                  transform={`translate(${point.x} ${point.y})`}
                  opacity={dimmed ? 0.35 : 1}
                  onPointerDown={(event) => beginNodeDrag(event, node.id)}
                  onClick={() => onSelect(node.id)}
                  onPointerEnter={() => setHoveredId(node.id)}
                  onPointerLeave={() => setHoveredId(null)}
                >
                  {(selected || matched) && (
                    <circle r={radius + 5} fill="none" stroke={matched ? 'var(--warning)' : 'var(--graph-ring)'} strokeWidth="2" />
                  )}
                  <circle r={radius} fill={nodeColor(node)} stroke="var(--graph-node-stroke)" strokeWidth="1" />
                  {showLabels && transform.k > 0.42 && (
                    <text x={radius + 5} y="3" fill="var(--graph-label)" fontSize={10} className="graph-label">
                      {shortLabel(node.label)}
                    </text>
                  )}
                  <title>{node.label || 'Untitled'}</title>
                </g>
              );
            })}
          </g>
        </g>
      </svg>

      <div className="graph-hint">Drag nodes to rearrange · Scroll to zoom · Click a node to see its source</div>
    </div>
  );
}
