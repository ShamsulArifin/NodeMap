import { saveFileLocal } from './localStore';

function clean(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

export function blocksFromText(text) {
  const source = String(text || '').replace(/^\uFEFF/, '');
  const lines = source.split(/\r?\n/);
  const blocks = [];
  let paragraph = [];

  const flush = () => {
    const value = clean(paragraph.join(' '));
    if (value) blocks.push({ type: 'paragraph', level: 10, text: value });
    paragraph = [];
  };

  lines.forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed) {
      flush();
      return;
    }
    const heading = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      flush();
      blocks.push({ type: 'heading', level: heading[1].length, text: clean(heading[2]) });
      return;
    }
    const list = trimmed.match(/^(?:[-*+]|\d+[.)])\s+(.+)$/);
    if (list) {
      flush();
      blocks.push({ type: 'list', level: 20, text: clean(list[1]) });
      return;
    }
    const numbered = trimmed.match(/^(\d+(?:\.\d+)*)\.?\s+(.+)$/);
    if (numbered && trimmed.length < 120) {
      flush();
      blocks.push({ type: 'heading', level: Math.min(6, numbered[1].split('.').length), text: clean(numbered[2]) });
      return;
    }
    if (trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed) && trimmed.length < 70) {
      flush();
      blocks.push({ type: 'heading', level: 2, text: clean(trimmed) });
      return;
    }
    paragraph.push(trimmed);
  });
  flush();

  return blocks.filter((block) => block.text).map((block, index) => ({ ...block, id: `b${index}`, index }));
}

function blocksFromHtml(html) {
  const documentObject = new DOMParser().parseFromString(html, 'text/html');
  const blocks = [];

  const add = (type, level, text) => {
    const value = clean(text);
    if (value) blocks.push({ type, level, text: value });
  };

  const walkList = (element, depth) => {
    Array.from(element.children).filter((child) => child.tagName === 'LI').forEach((item) => {
      let own = '';
      Array.from(item.childNodes).forEach((node) => {
        if (node.nodeType === 1 && ['UL', 'OL'].includes(node.tagName)) return;
        own += `${node.textContent || ''} `;
      });
      add('list', 20 + depth, own);
      Array.from(item.children).filter((child) => ['UL', 'OL'].includes(child.tagName)).forEach((nested) => walkList(nested, depth + 1));
    });
  };

  const walk = (element) => {
    Array.from(element.children).forEach((child) => {
      const tag = child.tagName;
      if (/^H[1-6]$/.test(tag)) add('heading', Number(tag[1]), child.textContent);
      else if (tag === 'P') add('paragraph', 10, child.textContent);
      else if (['UL', 'OL'].includes(tag)) walkList(child, 0);
      else if (['DIV', 'BODY', 'MAIN', 'SECTION', 'BLOCKQUOTE'].includes(tag)) walk(child);
    });
  };

  walk(documentObject.body);
  return blocks.map((block, index) => ({ ...block, id: `b${index}`, index }));
}

async function parseDocx(file) {
  const mammoth = await import('mammoth/mammoth.browser');
  const result = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
  return blocksFromHtml(result.value);
}

async function parsePdf(file) {
  const pdfjs = await import('pdfjs-dist/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const blocks = [];
  const pages = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    let text = '';
    let lastY = null;
    content.items.forEach((item) => {
      const y = item.transform && item.transform[5];
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 3) text += '\n';
      text += item.str || '';
      if (item.hasEOL) text += '\n';
      lastY = y;
    });
    pages.push(text);
    blocksFromText(text).forEach((block) => blocks.push({ ...block, page: pageNumber }));
  }

  return { blocks: blocks.map((block, index) => ({ ...block, id: `b${index}`, index })), pages };
}

export async function parseLocalFile(file) {
  const name = String(file.name || 'document');
  const extension = name.slice(name.lastIndexOf('.')).toLowerCase();
  const supported = ['.txt', '.md', '.markdown', '.text', '.docx', '.pdf'];
  if (!supported.includes(extension)) {
    throw new Error(`Browser-only mode supports ${supported.join(', ')}. Legacy .doc needs the desktop app or server.`);
  }

  let blocks = [];
  let pages = null;
  if ('.pdf' === extension) {
    const result = await parsePdf(file);
    blocks = result.blocks;
    pages = result.pages;
  } else if ('.docx' === extension) {
    blocks = await parseDocx(file);
  } else {
    blocks = blocksFromText(await file.text());
  }

  if (!blocks.length) throw new Error(`No readable text was found in ${name}.`);

  const id = `src_local_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  await saveFileLocal(id, file, name);

  return {
    source: {
      id,
      name,
      type: extension.slice(1),
      storedPath: `local://${id}`,
      localFile: true,
      size: file.size,
      uploadedAt: new Date().toISOString(),
      blocks,
      fullText: blocks.map((block) => block.text).join('\n\n'),
      pages,
    },
  };
}

export function localFileId(source) {
  if (!source || !source.localFile) return null;
  const match = String(source.storedPath || '').match(/^local:\/\/(.+)$/);
  return match ? match[1] : null;
}
