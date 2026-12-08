import JSZipLib from 'jszip';
import { collectNodes, wikiName } from './obsidian';
import { wrapLabel } from './layout';

function safeName(value) {
  return String(value || 'Untitled')
    .replace(/[\\/:*?"<>|#^\[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 70) || 'Untitled';
}

function escapeXml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function palette(theme) {
  if (theme === 'light') {
    return {
      bg: '#ffffff', card: '#ffffff', stroke: '#000000', text: '#000000', muted: '#555555',
      edge: '#444444', root: '#0047ff', project: '#007a33',
      levels: ['#0047ff', '#007a33', '#7a5200', '#ffffff'],
      levelText: ['#ffffff', '#ffffff', '#ffffff', '#000000'],
    };
  }
  return {
    bg: '#000000', card: '#080808', stroke: '#707070', text: '#ffffff', muted: '#9a9a9a',
    edge: '#7a7a7a', root: '#00d9ff', project: '#30d158',
    levels: ['#00d9ff', '#30d158', '#ffd60a', '#080808'],
    levelText: ['#000000', '#000000', '#000000', '#ffffff'],
  };
}

export function buildMapSvg(project, theme = 'dark') {
  const colors = palette(theme);
  const nodes = collectNodes(project.root);
  const depthById = new Map();
  const measure = (node, depth) => {
    depthById.set(node.id, depth);
    (node.children || []).forEach((child) => measure(child, depth + 1));
  };
  measure(project.root, 0);

  const minX = Math.min(...nodes.map((node) => node.x || 0)) - 60;
  const minY = Math.min(...nodes.map((node) => node.y || 0)) - 60;
  const maxX = Math.max(...nodes.map((node) => (node.x || 0) + (node.width || 230))) + 60;
  const maxY = Math.max(...nodes.map((node) => (node.y || 0) + (node.height || 108))) + 60;
  const width = Math.max(600, maxX - minX);
  const height = Math.max(400, maxY - minY);
  const byId = new Map(nodes.map((node) => [node.id, node]));

  const lines = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(width)}" height="${Math.round(height)}" viewBox="${minX} ${minY} ${width} ${height}">`,
    `<rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="${colors.bg}"/>`,
    `<text x="${minX + 24}" y="${minY + 34}" font-family="Segoe UI, sans-serif" font-size="20" font-weight="700" fill="${colors.text}">${escapeXml(project.name || 'Mind map')}</text>`,
    `<text x="${minX + 24}" y="${minY + 56}" font-family="Segoe UI, sans-serif" font-size="12" fill="${colors.muted}">${nodes.length} cards · ${(project.edges || []).length} links</text>`,
  ];

  (project.edges || []).forEach((edge) => {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    if (!from || !to) return;
    const x1 = (from.x || 0) + (from.width || 230);
    const y1 = (from.y || 0) + (from.height || 108) / 2;
    const x2 = to.x || 0;
    const y2 = (to.y || 0) + (to.height || 108) / 2;
    const bend = x1 + Math.max(50, Math.abs(x2 - x1) * 0.45);
    lines.push(`<path d="M ${x1} ${y1} C ${bend} ${y1}, ${bend} ${y2}, ${x2} ${y2}" fill="none" stroke="${colors.edge}" stroke-width="2"/>`);
  });

  nodes.forEach((node) => {
    const depth = depthById.get(node.id) || 0;
    const cardWidth = node.width || 230;
    const cardHeight = node.height || 108;
    const x = node.x || 0;
    const y = node.y || 0;
    const levelIndex = depth === 0 ? 0 : Math.min(depth - 1, colors.levels.length - 1);
    const fill = node.kind === 'project' ? colors.project : colors.levels[levelIndex];
    const textColor = levelIndex === 3 ? colors.levelText[3] : colors.levelText[levelIndex];
    lines.push(`<g transform="translate(${x} ${y})">`);
    lines.push(`<rect width="${cardWidth}" height="${cardHeight}" rx="11" fill="${fill === colors.levels[3] ? colors.card : fill}" stroke="${colors.stroke}"/>`);
    wrapLabel(node.label, 28, 2).forEach((line, index) => {
      lines.push(`<text x="14" y="${26 + index * 17}" font-family="Segoe UI, sans-serif" font-size="13" font-weight="${depth <= 1 ? 650 : 500}" fill="${textColor}">${escapeXml(line)}</text>`);
    });
    if (node.note) {
      lines.push(`<text x="14" y="${cardHeight - 22}" font-family="Segoe UI, sans-serif" font-size="11" fill="${textColor}" opacity="0.75">${escapeXml(wrapLabel(node.note, 32, 1)[0] || '')}</text>`);
    }
    lines.push('</g>');
  });

  lines.push('</svg>');
  return lines.join('\n');
}

function svgToCanvas(svg) {
  return new Promise((resolve, reject) => {
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      const scale = 2;
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not render the map image.'));
    };
    image.src = url;
  });
}

export async function exportMapPng(project, theme) {
  const canvas = await svgToCanvas(buildMapSvg(project, theme));
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return blob;
}

export async function exportMapPdf(project, theme) {
  const canvas = await svgToCanvas(buildMapSvg(project, theme));
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({
    orientation: canvas.width >= canvas.height ? 'landscape' : 'portrait',
    unit: 'px',
    format: [canvas.width / 2, canvas.height / 2],
  });
  pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, canvas.width / 2, canvas.height / 2);
  return pdf;
}

export function buildMarkdownOutline(project) {
  const sources = new Map((project.sources || []).map((source) => [source.id, source]));
  const lines = [`# ${project.name || 'Mind map'}`, '', `> Generated by NodeMap · ${collectNodes(project.root).length} cards`, ''];

  const visit = (node, depth) => {
    const indent = '  '.repeat(depth);
    const source = node.source && sources.get(node.source.sourceId);
    const meta = [];
    if (source) {
      const location = [node.source.page ? `page ${node.source.page}` : null, node.source.blockIndex != null ? `block ${node.source.blockIndex + 1}` : null].filter(Boolean).join(', ');
      meta.push(`source: ${source.name}${location ? ` (${location})` : ''}`);
    }
    if (node.tags && node.tags.length) meta.push(`tags: ${node.tags.map((tag) => `#${tag}`).join(' ')}`);
    lines.push(`${indent}- **${node.label || 'Untitled'}**${meta.length ? ` — ${meta.join(' · ')}` : ''}`);
    if (node.note) String(node.note).split('\n').forEach((line) => lines.push(`${indent}  > ${line}`));
    (node.children || []).forEach((child) => visit(child, depth + 1));
  };
  visit(project.root, 0);
  return lines.join('\n');
}

export async function buildProjectBundle(project, getFile) {
  const zip = new JSZipLib();
  const base = safeName(project.name || 'mindmap');
  zip.file(`${base}.mindmap`, JSON.stringify(project, null, 2));

  const files = zip.folder('files');
  for (const source of project.sources || []) {
    const match = String(source.storedPath || '').match(/^local:\/\/(.+)$/);
    if (!match || !getFile) continue;
    const record = await getFile(match[1]);
    if (record && record.blob) files.file(source.name || match[1], record.blob);
  }
  return zip.generateAsync({ type: 'blob' });
}

export async function readProjectBundle(file) {
  const zip = await JSZipLib.loadAsync(await file.arrayBuffer());
  const entry = Object.keys(zip.files).find((name) => name.endsWith('.mindmap') && !name.startsWith('files/'));
  if (!entry) throw new Error('This zip does not contain a .mindmap project file.');
  const project = JSON.parse(await zip.file(entry).async('string'));
  const files = new Map();
  const folder = zip.folder('files');
  if (folder) {
    for (const source of project.sources || []) {
      const item = zip.file(`files/${source.name}`);
      if (item) files.set(source.name, await item.async('blob'));
    }
  }
  return { project, files };
}

export async function buildNotionBundle(project) {
  const zip = new JSZipLib();
  const sources = new Map((project.sources || []).map((source) => [source.id, source]));
  const nodes = collectNodes(project.root);
  const edges = project.edges || [];
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const nameById = new Map(nodes.map((node) => [node.id, wikiName(node)]));

  zip.file('outline.md', buildMarkdownOutline(project));
  const logseq = zip.folder('logseq');

  nodes.forEach((node) => {
    const source = node.source && sources.get(node.source.sourceId);
    const outgoing = edges.filter((edge) => edge.from === node.id).map((edge) => nameById.get(edge.to)).filter(Boolean);
    const incoming = edges.filter((edge) => edge.to === node.id).map((edge) => nameById.get(edge.from)).filter(Boolean);
    const blocks = [
      `- [[${node.label || 'Untitled'}]]`,
      `  - Source:: ${source ? source.name : '—'}`,
      `  - Tags:: ${(node.tags || []).join(', ') || '—'}`,
      `  - Connections:: ${[...outgoing, ...incoming].map((name) => `[[${name}]]`).join(' ') || '—'}`,
    ];
    if (node.note) blocks.push(`  - Notes:: ${String(node.note).replace(/\n/g, '\n    ')}`);
    if (node.source && node.source.excerpt) blocks.push(`  - Excerpt:: ${String(node.source.excerpt).replace(/\n/g, '\n    ')}`);
    logseq.file(`${wikiName(node)}.md`, `${blocks.join('\n')}\n`);
  });

  const notion = [
    `# ${project.name || 'Mind map'}`,
    '',
    '## Card index',
    '',
    '| Card | Source | Tags | Connections |',
    '| --- | --- | --- | --- |',
    ...nodes.map((node) => {
      const source = node.source && sources.get(node.source.sourceId);
      const links = edges.filter((edge) => edge.from === node.id || edge.to === node.id).length;
      return `| ${node.label || 'Untitled'} | ${source ? source.name : '—'} | ${(node.tags || []).join(', ') || '—'} | ${links} |`;
    }),
    '',
    '## Details',
    '',
  ];
  nodes.forEach((node) => {
    const source = node.source && sources.get(node.source.sourceId);
    notion.push(`### ${node.label || 'Untitled'}`);
    notion.push('');
    if (node.note) notion.push(String(node.note), '');
    if (node.source && node.source.excerpt) notion.push(`> ${String(node.source.excerpt).replace(/\n/g, '\n> ')}`, '');
    if (source) notion.push(`Source: ${source.name}`, '');
  });

  zip.file('notion.md', notion.join('\n'));
  return zip.generateAsync({ type: 'blob' });
}
