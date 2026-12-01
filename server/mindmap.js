'use strict';

function truncate(text, max) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

function makeSourceRef(source, block) {
  if (!block) return null;
  return {
    sourceId: source.id,
    blockIndex: block.index,
    page: block.page ?? null,
    excerpt: truncate(block.text, 320),
    quote: truncate(block.text, 140),
    charStart: block.charStart ?? null,
    charEnd: block.charEnd ?? null,
  };
}

/**
 * Structure-first tree built purely from detected headings, lists and paragraphs.
 * Runs entirely offline.
 */
function buildHeuristicTree(source, blocks) {
  const first = blocks[0];
  const root = {
    id: 'n0',
    label: truncate(source.name, 60),
    kind: 'root',
    children: [],
    source: makeSourceRef(source, first),
  };

  const stack = [{ level: -1, node: root }];
  let counter = 1;
  const maxNodes = 600;

  for (const block of blocks) {
    if (counter >= maxNodes) break;

    if (block.type === 'paragraph') {
      // Paragraphs are leaves: attach them to the closest heading, not to a list.
      while (stack.length > 1 && stack[stack.length - 1].node.kind !== 'heading') stack.pop();
    } else {
      while (stack.length > 1 && stack[stack.length - 1].level >= block.level) stack.pop();
    }

    const parent = stack[stack.length - 1].node;
    const node = {
      id: `n${counter}`,
      label: truncate(block.text, 100),
      kind: block.type,
      level: block.level,
      children: [],
      source: makeSourceRef(source, block),
    };
    parent.children.push(node);
    counter += 1;

    if (block.type !== 'paragraph') stack.push({ level: block.level, node });
  }

  return root;
}

function normalizeLlmNodes(specNodes, source, blocks, counter, seen = new Set()) {
  const created = [];
  if (!Array.isArray(specNodes)) return created;

  for (const spec of specNodes.slice(0, 200)) {
    if (!spec || created.length >= 400) continue;
    const blockId = Array.isArray(spec.blockIds)
      ? spec.blockIds.find((id) => blocks.some((b) => b.id === id))
      : null;
    const block = blockId ? blocks.find((b) => b.id === blockId) : null;
    const label = truncate(spec.label || (block && block.text) || 'Untitled', 100);
    counter.value += 1;
    const id = `n${counter.value}`;
    const node = {
      id,
      label,
      kind: block ? block.type : 'concept',
      children: [],
      source: makeSourceRef(source, block),
    };
    if (!seen.has(id)) {
      node.children = normalizeLlmNodes(spec.children, source, blocks, counter, new Set([...seen, id]));
    }
    created.push(node);
  }
  return created;
}

function buildLlmTree(spec, source, blocks) {
  const nodes = spec && Array.isArray(spec.nodes) ? spec.nodes : [];
  const rootSpec = nodes.find((n) => n && n.isRoot) || nodes[0];
  const root = {
    id: 'n0',
    label: truncate((rootSpec && rootSpec.label) || source.name, 60),
    kind: 'root',
    children: [],
    source: makeSourceRef(source, blocks[0]),
  };
  const counter = { value: 1 };
  const children = rootSpec
    ? normalizeLlmNodes(rootSpec.children || [], source, blocks, counter)
    : normalizeLlmNodes(nodes, source, blocks, counter);
  root.children = children.length ? children : buildHeuristicTree(source, blocks).children;
  return root;
}

async function enhanceWithLlm(blocks, apiKey, model = 'gpt-4o-mini') {
  if (!apiKey) throw new Error('No AI API key configured.');

  const payloadBlocks = blocks.slice(0, 220).map((b) => ({
    id: b.id,
    type: b.type,
    level: b.level,
    text: truncate(b.text, 260),
  }));

  const prompt = `You build a clean mind map from a document.

You will receive the document's text blocks. Each has an id, a type (heading/list/paragraph), a nesting level and text.

Return ONLY a JSON object with this shape:
{
  "nodes": [
    {
      "label": "Document title",
      "isRoot": true,
      "blockIds": ["b0"],
      "children": [
        { "label": "A concise topic", "blockIds": ["b2", "b3"], "children": [] }
      ]
    }
  ]
}

Rules:
- The single root node (isRoot: true) represents the whole document.
- Group related blocks into concepts. Use short, meaningful labels (2-7 words).
- Every non-root node MUST include at least one block id taken from the input.
- You may omit noisy blocks. Do not invent block ids.
- Aim for 8-40 nodes total. Keep nesting reasonable (max 4 levels).
- Output valid JSON only, no markdown fences, no commentary.

DOCUMENT BLOCKS:
${JSON.stringify(payloadBlocks)}`;

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'You are a precise assistant that outputs only valid JSON.' },
        { role: 'user', content: prompt },
      ],
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`AI request failed (${response.status}): ${detail.slice(0, 180)}`);
  }

  const data = await response.json();
  const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (!content) throw new Error('AI returned an empty response.');
  return JSON.parse(content);
}

function countNodes(node) {
  if (!node) return 0;
  return 1 + (node.children || []).reduce((sum, child) => sum + countNodes(child), 0);
}

function findNode(root, id) {
  if (!root || !id) return null;
  if (root.id === id) return root;
  for (const child of root.children || []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

function pathToNode(root, id, path = []) {
  if (!root) return [];
  const next = [...path, root];
  if (root.id === id) return next;
  for (const child of root.children || []) {
    const found = pathToNode(child, id, next);
    if (found.length) return found;
  }
  return [];
}

module.exports = {
  buildHeuristicTree,
  buildLlmTree,
  enhanceWithLlm,
  countNodes,
  findNode,
  pathToNode,
  truncate,
};
