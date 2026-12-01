import JSZip from 'jszip';

// Obsidian canvas colour codes: 0 = default, 1 = red, 2 = orange,
// 3 = yellow, 4 = green, 5 = cyan, 6 = purple, 7 = pink.
export const CARD_COLORS = [0, 1, 2, 3, 4, 5, 6, 7];

export const COLOR_HEX = {
  0: '#e5e7eb',
  1: '#f87171',
  2: '#fb923c',
  3: '#fbbf24',
  4: '#34d399',
  5: '#22d3ee',
  6: '#a78bfa',
  7: '#f472b6',
};

function safeName(value) {
  return String(value || 'Untitled')
    .replace(/[\\/:*?"<>|#^\[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 70) || 'Untitled';
}

export function wikiName(node) {
  const suffix = String(node.id || '').replace(/[^a-z0-9]/gi, '').slice(-5);
  return `${safeName(node.label)}${suffix ? `-${suffix}` : ''}`;
}

function noteName(node) {
  return `${wikiName(node)}.md`;
}

function noteText(node, source) {
  const lines = [`# ${node.label || 'Untitled'}`, '', node.note && String(node.note).trim() ? String(node.note).trim() : '_No notes yet._', ''];

  if (source) {
    const ref = node.source || {};
    const location = [ref.page ? `page ${ref.page}` : null, ref.blockIndex != null ? `block ${ref.blockIndex + 1}` : null]
      .filter(Boolean)
      .join(', ');
    lines.push('## Source', '', `From **${source.name}**${location ? ` (${location})` : ''}.`, '');
    if (ref.excerpt) {
      lines.push('> ', ...String(ref.excerpt).split('\n').map((line) => `> ${line}`), '');
    }
  }
  return lines.join('\n');
}

function frontmatter(node, map) {
  const source = (map.sources || []).find((s) => s.id && s.id === (node.source && node.source.sourceId));
  const quote = (value) => `"${String(value == null ? '' : value).replace(/"/g, '\\"')}"`;
  return [
    '---',
    `title: ${quote(node.label)}`,
    `mindmap: ${quote(map.title || 'Mind map')}`,
    `source: ${quote(source ? source.name : '')}`,
    `source_block: ${node.source && node.source.blockIndex != null ? node.source.blockIndex : ''}`,
    `source_page: ${node.source && node.source.page ? node.source.page : ''}`,
    'tags: [mindmap]',
    '---',
    '',
  ].join('\n');
}

function canvasNode(node, source) {
  const ref = node.source || {};
  const text = [
    `**${node.label || 'Untitled'}**`,
    '',
    node.note && String(node.note).trim() ? String(node.note).trim() : '',
    source ? `\n📄 ${source.name}${ref.blockIndex != null ? ` · block ${ref.blockIndex + 1}` : ''}` : '',
  ]
    .join('\n')
    .trim();

  return {
    id: String(node.id),
    type: 'text',
    text,
    x: Math.round(node.x || 0),
    y: Math.round(node.y || 0),
    width: Math.round(node.width || 230),
    height: Math.round(node.height || 108),
    color: Number(node.color || 0),
  };
}

export function collectNodes(root, acc = []) {
  if (!root) return acc;
  acc.push(root);
  (root.children || []).forEach((child) => collectNodes(child, acc));
  return acc;
}

export function buildCanvas(map) {
  const nodes = collectNodes(map.root);
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const sources = new Map((map.sources || []).map((source) => [source.id, source]));
  const edges = (map.edges || []).filter((edge) => byId.has(edge.from) && byId.has(edge.to));

  const files = [
    ...nodes.map((node) => canvasNode(node, sources.get(node.source && node.source.sourceId))),
    ...edges.map((edge) => ({
      id: String(edge.id),
      type: 'edge',
      fromNode: String(edge.from),
      fromSide: 'right',
      toNode: String(edge.to),
      toSide: 'left',
      ...(edge.label ? { label: String(edge.label) } : {}),
    })),
  ];

  const xs = nodes.map((node) => node.x || 0);
  const ys = nodes.map((node) => node.y || 0);
  const zoom = 0.85;
  return {
    files,
    viewport: {
      x: Math.round((Math.min(...xs) - 80) * zoom),
      y: Math.round((Math.min(...ys) - 80) * zoom),
      zoom,
    },
  };
}

export async function buildObsidianBundle(map) {
  const zip = new JSZip();
  const base = safeName(map.title || 'mindmap');
  const nodes = collectNodes(map.root);
  const sources = new Map((map.sources || []).map((source) => [source.id, source]));
  const edges = map.edges || [];
  const nameById = new Map(nodes.map((node) => [node.id, wikiName(node)]));

  zip.file(
    `${base}.canvas`,
    JSON.stringify(buildCanvas(map), null, 2),
  );

  const notes = zip.folder('notes');
  for (const node of nodes) {
    const source = sources.get(node.source && node.source.sourceId);
    const outgoing = edges.filter((edge) => edge.from === node.id).map((edge) => nameById.get(edge.to)).filter(Boolean);
    const incoming = edges.filter((edge) => edge.to === node.id).map((edge) => nameById.get(edge.from)).filter(Boolean);

    const connections = [
      '## Connections',
      '',
      '### Links to',
      ...(outgoing.length ? outgoing.map((name) => `- [[${name}]]`) : ['- _none_']),
      '',
      '### Linked from',
      ...(incoming.length ? incoming.map((name) => `- [[${name}]]`) : ['- _none_']),
      '',
    ].join('\n');

    notes.file(noteName(node), `${frontmatter(node, map)}\n${noteText(node, source)}\n\n${connections}`);
  }

  zip.file(
    'README.md',
    [
      `# ${map.title || 'Mind map'}`,
      '',
      'Generated by NodeMap.',
      '',
      `- Open \`${base}.canvas\` in Obsidian to see the interactive canvas.`,
      '- Copy the `notes` folder into the same vault to get clickable `[[wikilinks]]` and backlinks.',
      '- Each note includes the source excerpt and where it came from.',
      '',
    ].join('\n'),
  );

  return zip.generateAsync({ type: 'blob' });
}
