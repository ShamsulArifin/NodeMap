export const CARD_WIDTH = 196;
export const CARD_HEIGHT = 52;

/**
 * Tidy left-to-right tree layout. `collapsed` is a Set of node ids whose
 * children should be hidden. Returns positioned nodes and bezier links.
 */
export function layoutTree(root, collapsed = new Set(), options = {}) {
  const horizontalGap = options.horizontalGap ?? 280;
  const verticalGap = options.verticalGap ?? 68;
  const nodes = [];
  const links = [];
  const visibleChildren = new Map();
  const yById = new Map();
  let cursorY = 0;

  const visit = (node) => {
    const children = collapsed.has(node.id) ? [] : node.children || [];
    visibleChildren.set(node.id, children);
    if (!children.length) {
      yById.set(node.id, cursorY);
      cursorY += verticalGap;
    } else {
      children.forEach(visit);
      const first = yById.get(children[0].id);
      const last = yById.get(children[children.length - 1].id);
      yById.set(node.id, (first + last) / 2);
    }
  };
  visit(root);

  const emit = (node, depth) => {
    const x = depth * horizontalGap;
    const y = yById.get(node.id) || 0;
    nodes.push({
      node,
      id: node.id,
      x,
      y,
      depth,
      childCount: (node.children || []).length,
      isCollapsed: collapsed.has(node.id),
    });
    for (const child of visibleChildren.get(node.id) || []) {
      const childX = (depth + 1) * horizontalGap;
      const childY = yById.get(child.id) || 0;
      const startX = x + CARD_WIDTH;
      const startY = y;
      const bend = startX + (childX - startX) * 0.5;
      links.push({
        id: `${node.id}-${child.id}`,
        from: node.id,
        to: child.id,
        depth,
        path: `M ${startX} ${startY} C ${bend} ${startY}, ${bend} ${childY}, ${childX} ${childY}`,
      });
      emit(child, depth + 1);
    }
  };
  emit(root, 0);

  const maxX = nodes.reduce((max, n) => Math.max(max, n.x), 0);
  const maxY = nodes.reduce((max, n) => Math.max(max, n.y), 0);
  const minY = nodes.reduce((min, n) => Math.min(min, n.y), 0);

  return {
    nodes,
    links,
    bounds: {
      minX: -40,
      maxX: maxX + CARD_WIDTH + 40,
      minY: minY - CARD_HEIGHT - 30,
      maxY: maxY + CARD_HEIGHT + 30,
    },
    depth: nodes.reduce((max, n) => Math.max(max, n.depth), 0),
  };
}

export function wrapLabel(label, maxChars = 26, maxLines = 2) {
  const words = String(label || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > maxChars && current) {
      lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    } else {
      current = candidate;
    }
  }
  if (lines.length < maxLines && current) lines.push(current);
  if (lines.length === maxLines) {
    const consumed = lines.join(' ').length;
    if (consumed < String(label || '').length) {
      let last = lines[maxLines - 1];
      if (last.length > maxChars - 1) last = `${last.slice(0, maxChars - 2).trimEnd()}…`;
      else last = `${last}…`;
      lines[maxLines - 1] = last;
    }
  }
  return lines.slice(0, maxLines);
}
