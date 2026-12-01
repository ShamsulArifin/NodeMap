'use strict';

const fs = require('fs');
const mammoth = require('mammoth');
const WordExtractor = require('word-extractor');
const pdfParse = require('pdf-parse');
const cheerio = require('cheerio');

const SUPPORTED = new Set(['.txt', '.md', '.markdown', '.text', '.doc', '.docx', '.pdf']);

function cleanText(value) {
  return String(value || '')
    .replace(/\u00a0/g, ' ')
    .replace(/[\t ]+/g, ' ')
    .replace(/\s+$/, '')
    .trim();
}

function inferHeadingLevel(line) {
  const t = cleanText(line);
  const numbered = t.match(/^(\d+(?:\.\d+)*)\.?\s+/);
  if (numbered) return Math.min(6, numbered[1].split('.').length);
  if (/^(chapter|appendix|part)\b/i.test(t)) return 1;
  if (/^section\b/i.test(t)) return 2;
  if (t === t.toUpperCase()) return 2;
  return 3;
}

function looksLikeHeading(line) {
  const t = cleanText(line);
  if (!t || t.length > 120) return false;
  if (/^#{1,6}\s+\S/.test(t)) return true;
  if (/^\d+(?:\.\d+){0,4}\.?\s+\S/.test(t)) return true;
  if (/^(chapter|section|part|appendix|conclusion|introduction)\b/i.test(t) && t.length < 80) return true;
  if (t === t.toUpperCase() && /[A-Z]/.test(t) && t.length < 70 && !/[.!?,;:]$/.test(t)) return true;
  return false;
}

/**
 * Turn plain text into typed blocks with a stable index and location info.
 * Handles Markdown headings/lists, numbered outlines, ALL-CAPS headings and
 * ordinary paragraphs.
 */
function blocksFromPlainText(text, page = null) {
  const source = String(text || '').replace(/^\uFEFF/, '');
  const lines = source.split(/\r?\n/);
  const rawBlocks = [];
  let paraLines = [];
  let paraStart = 0;
  let cursor = 0;

  const location = () => (page != null ? { page } : {});

  const flushParagraph = () => {
    if (!paraLines.length) return;
    const t = cleanText(paraLines.join(' '));
    if (t) rawBlocks.push({ type: 'paragraph', level: 10, text: t, charStart: paraStart, ...location() });
    paraLines = [];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    const line = rawLine.replace(/[\t ]+$/, '');
    const start = cursor;
    cursor += rawLine.length + 1;

    if (!line.trim()) {
      flushParagraph();
      continue;
    }

    // Setext-style headings: "Title" followed by === or ---
    const nextLine = lines[i + 1] || '';
    if (/^\s*(=+|-{3,})\s*$/.test(nextLine)) {
      flushParagraph();
      const t = cleanText(line);
      if (t) {
        const level = /^=/.test(nextLine.trim()) ? 1 : 2;
        rawBlocks.push({ type: 'heading', level, text: t, charStart: start, ...location() });
      }
      cursor += nextLine.length + 1;
      i += 1;
      continue;
    }

    const mdHeading = line.match(/^\s*(#{1,6})\s+(.+)$/);
    if (mdHeading) {
      flushParagraph();
      const t = cleanText(mdHeading[2]);
      if (t) rawBlocks.push({ type: 'heading', level: mdHeading[1].length, text: t, charStart: start, ...location() });
      continue;
    }

    // A short unpunctuated line immediately followed by a list is a heading
    // (e.g. "Plan" above a numbered list), even without Markdown syntax.
    const nextMeaningful = (() => {
      for (let j = i + 1; j < lines.length; j += 1) {
        if (lines[j].trim()) return lines[j];
      }
      return '';
    })();
    const trimmed = cleanText(line);
    if (
      trimmed &&
      trimmed.length < 60 &&
      !/^(?:[-*+]|\d+[.)])\s/.test(trimmed) &&
      !/[.!?,;:]$/.test(trimmed) &&
      /^\s*(?:[-*+]|\d+[.)])\s+\S/.test(nextMeaningful)
    ) {
      flushParagraph();
      rawBlocks.push({ type: 'heading', level: 3, text: trimmed, charStart: start, ...location() });
      continue;
    }

    const listItem = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.+)$/);
    if (listItem) {
      flushParagraph();
      const indent = Math.floor(listItem[1].replace(/\t/g, '    ').length / 2);
      const t = cleanText(listItem[3]);
      if (t) rawBlocks.push({ type: 'list', level: 20 + indent, text: t, charStart: start, ...location() });
      continue;
    }

    if (looksLikeHeading(line)) {
      flushParagraph();
      const t = cleanText(line);
      if (t) rawBlocks.push({ type: 'heading', level: inferHeadingLevel(line), text: t, charStart: start, ...location() });
      continue;
    }

    if (!paraLines.length) paraStart = start;
    paraLines.push(line.trim());
  }
  flushParagraph();
  return rawBlocks;
}

function blocksFromDocxHtml(html) {
  const $ = cheerio.load(html);
  const rawBlocks = [];
  let charCursor = 0;

  const add = (type, level, text) => {
    const t = cleanText(text);
    if (!t) return;
    rawBlocks.push({ type, level, text: t, charStart: charCursor });
    charCursor += t.length + 1;
  };

  const walkList = ($list, depth) => {
    $list.children('li').each((_, li) => {
      const $li = $(li);
      let own = '';
      $li.contents().each((__, node) => {
        if (node.type === 'tag' && (node.name === 'ul' || node.name === 'ol')) return;
        own += `${$(node).text()} `;
      });
      add('list', 20 + depth, own);
      $li.children('ul, ol').each((__, nested) => walkList($(nested), depth + 1));
    });
  };

  const walk = ($parent) => {
    $parent.children().each((_, node) => {
      const $node = $(node);
      const tag = String(node.name || '').toLowerCase();
      if (/^h[1-6]$/.test(tag)) add('heading', Number(tag[1]), $node.text());
      else if (tag === 'p') add('paragraph', 10, $node.text());
      else if (tag === 'ul' || tag === 'ol') walkList($node, 0);
      else if (tag === 'blockquote') {
        if ($node.children('p').length) walk($node);
        else add('paragraph', 10, $node.text());
      } else if (['div', 'section', 'body', 'main', 'article'].includes(tag)) walk($node);
    });
  };

  walk($('body').length ? $('body') : $.root());
  return rawBlocks;
}

function finalizeBlocks(rawBlocks) {
  const blocks = [];
  let cursor = 0;
  for (const raw of rawBlocks) {
    const text = cleanText(raw.text);
    if (!text) continue;
    blocks.push({
      ...raw,
      text,
      id: `b${blocks.length}`,
      index: blocks.length,
      charStart: cursor,
      charEnd: cursor + text.length,
    });
    cursor += text.length + 2;
  }
  const fullText = blocks.map((b) => b.text).join('\n\n');
  return { blocks, fullText };
}

function fromPlainText(filePath) {
  const text = fs.readFileSync(filePath, 'utf8');
  return Promise.resolve(finalizeBlocks(blocksFromPlainText(text)));
}

async function fromDocx(filePath) {
  const result = await mammoth.convertToHtml({ path: filePath });
  return finalizeBlocks(blocksFromDocxHtml(result.value));
}

async function fromDoc(filePath) {
  const extractor = new WordExtractor();
  const result = await extractor.extract(filePath);
  const body = result && (result.getBody ? result.getBody() : result.body);
  if (!body) throw new Error('Could not read text from this .doc file. Try saving it as .docx first.');
  return finalizeBlocks(blocksFromPlainText(body));
}

async function fromPdf(filePath) {
  const buffer = fs.readFileSync(filePath);
  const pages = [];
  await pdfParse(buffer, {
    pagerender: async (pageData) => {
      const content = await pageData.getTextContent();
      let lastY = null;
      let text = '';
      for (const item of content.items) {
        const y = item.transform && item.transform[5];
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 3) text += '\n';
        text += item.str || '';
        if (item.hasEOL) text += '\n';
        lastY = y;
      }
      pages.push(text);
      return text;
    },
  });
  const raw = pages.flatMap((pageText, index) => blocksFromPlainText(pageText, index + 1));
  return { ...finalizeBlocks(raw), pages };
}

async function extractDocument(filePath, extension) {
  const ext = String(extension || '').toLowerCase();
  if (!SUPPORTED.has(ext)) throw new Error(`Unsupported file type: ${ext}`);
  switch (ext) {
    case '.txt':
    case '.md':
    case '.markdown':
    case '.text':
      return fromPlainText(filePath);
    case '.docx':
      return fromDocx(filePath);
    case '.doc':
      return fromDoc(filePath);
    case '.pdf':
      return fromPdf(filePath);
    default:
      throw new Error(`Unsupported file type: ${ext}`);
  }
}

module.exports = {
  SUPPORTED,
  extractDocument,
  blocksFromPlainText,
  finalizeBlocks,
  cleanText,
};
