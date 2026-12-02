import { layoutTree } from './layout';
import { collectNodes } from './obsidian';

const CARD_W = 230;
const CARD_H = 108;

function truncate(value, max) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function sourceRef(source, block) {
  if (!block || !source) return null;
  return {
    sourceId: source.id,
    blockIndex: block.index ?? 0,
    page: block.page ?? null,
    excerpt: truncate(block.text, 320),
    quote: truncate(block.text, 140),
  };
}

function treeFromBlocks(source, blocks = []) {
  const root = {
    id: 'tmp',
    label: source.name || 'Document',
    kind: 'document',
    children: [],
    source: sourceRef(source, blocks[0]),
  };
  const stack = [{ level: -1, node: root }];
  let count = 0;

  for (const block of blocks) {
    if (count >= 600) break;
    if (block.type === 'paragraph') {
      while (stack.length > 1 && stack[stack.length - 1].node.kind !== 'heading') stack.pop();
    } else {
      while (stack.length > 1 && stack[stack.length - 1].level >= block.level) stack.pop();
    }
    const parent = stack[stack.length - 1].node;
    const node = {
      id: `b${count}`,
      label: truncate(block.text, 100),
      kind: block.type,
      children: [],
      source: sourceRef(source, block),
    };
    parent.children.push(node);
    count += 1;
    if (block.type !== 'paragraph') stack.push({ level: block.level, node });
  }
  return root;
}

function remapTree(node, counter, source) {
  const id = `n${counter.value}`;
  counter.value += 1;
  return {
    id,
    originId: node.id,
    label: node.label || 'Untitled',
    kind: node.kind || 'idea',
    source: node.source || (source ? sourceRef(source, (source.blocks || [])[0]) : null),
    note: node.note || '',
    tags: node.tags || [],
    color: node.color ?? 0,
    x: 0,
    y: 0,
    width: CARD_W,
    height: CARD_H,
    children: (node.children || []).map((child) => remapTree(child, counter, source)),
  };
}

function mapTree(node, transform) {
  if (!node) return node;
  return { ...node, ...transform(node), children: (node.children || []).map((child) => mapTree(child, transform)) };
}

/** Build a single combined map from the files the user selected in a project. */
export function buildProjectMap(project) {
  const selected = (project.sources || []).filter((source) => (project.activeSourceIds || []).includes(source.id));
  const counter = { value: 1 };
  const branches = selected.map((source) => {
    const base = source.tree || treeFromBlocks(source, source.blocks || []);
    const branch = remapTree(base, counter, source);
    return { ...branch, label: source.name || 'Document', kind: 'document' };
  });

  const root = {
    id: `root-${String(project.id || 'project').replace(/[^a-z0-9_-]/gi, '')}`,
    label: project.name || 'Project',
    kind: 'root',
    source: null,
    note: '',
    tags: [],
    color: 0,
    x: 0,
    y: 0,
    width: CARD_W,
    height: CARD_H,
    children: branches,
  };

  const laid = layoutTree(root, new Set(), { horizontalGap: 300, verticalGap: 125 });
  const positions = new Map(laid.nodes.map((item) => [item.id, { x: item.x, y: item.y }]));
  const placed = mapTree(root, (node) => positions.get(node.id) || { x: 0, y: 0 });

  const edges = [];
  const collectEdges = (node) => {
    (node.children || []).forEach((child) => {
      edges.push({ id: `e-${node.id}-${child.id}`, from: node.id, to: child.id });
      collectEdges(child);
    });
  };
  collectEdges(placed);

  return { root: placed, edges };
}

/** Hidden nodes hide all of their descendants as well. */
export function expandHidden(root, hiddenIds = []) {
  const expanded = new Set();
  const direct = new Set(hiddenIds);
  const visit = (node, ancestorHidden) => {
    const isHidden = ancestorHidden || direct.has(node.id);
    if (isHidden) expanded.add(node.id);
    (node.children || []).forEach((child) => visit(child, isHidden));
  };
  if (root) visit(root, false);
  return expanded;
}

export function visibleNodes(root, hidden) {
  return collectNodes(root).filter((node) => !hidden.has(node.id));
}

export function passesFilter(node, filters) {
  if (!filters) return true;
  if (filters.tags && filters.tags.length && !filters.tags.every((tag) => (node.tags || []).includes(tag))) return false;
  if (filters.sourceId && (!node.source || node.source.sourceId !== filters.sourceId)) return false;
  if (filters.color !== '' && filters.color != null && Number(node.color || 0) !== Number(filters.color)) return false;
  return true;
}

/** Combine all open projects into one graph, keeping project references on nodes. */
export function buildGlobalGraph(projects) {
  const counter = { value: 1 };
  const branches = (projects || []).filter((project) => project && project.root).map((project) => {
    const branch = remapTree(project.root, counter, null);
    return mapTree(branch, (node) => ({ ...node, projectId: project.id }));
  });

  const root = {
    id: 'global-root',
    originId: 'global-root',
    label: 'All projects',
    kind: 'root',
    source: null,
    note: '',
    tags: [],
    color: 0,
    x: 0,
    y: 0,
    width: CARD_W,
    height: CARD_H,
    children: branches,
  };

  const laid = layoutTree(root, new Set(), { horizontalGap: 300, verticalGap: 125 });
  const positions = new Map(laid.nodes.map((item) => [item.id, { x: item.x, y: item.y }]));
  const placed = mapTree(root, (node) => positions.get(node.id) || { x: 0, y: 0 });

  const edges = [];
  const collectEdges = (node) => {
    (node.children || []).forEach((child) => {
      edges.push({ id: `e-${node.id}-${child.id}`, from: node.id, to: child.id });
      collectEdges(child);
    });
  };
  collectEdges(placed);

  return { root: placed, edges };
}

/** Concepts that appear in more than one project. */
export function findSharedConcepts(projects) {
  const index = new Map();
  (projects || []).forEach((project) => {
    if (!project || !project.root) return;
    collectNodes(project.root).forEach((node) => {
      const label = String(node.label || '').trim();
      if (label.length < 3 || /^new idea$/i.test(label)) return;
      const key = label.toLowerCase();
      if (!index.has(key)) index.set(key, { label, occurrences: [] });
      const entry = index.get(key);
      if (!entry.occurrences.some((item) => item.projectId === project.id)) {
        entry.occurrences.push({ projectId: project.id, projectName: project.name || 'Project', nodeId: node.id, label });
      }
    });
  });
  return [...index.values()].filter((entry) => entry.occurrences.length > 1).slice(0, 24);
}
