'use strict';

const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');

const { SUPPORTED, extractDocument, blocksFromPlainText, finalizeBlocks } = require('./extractors');
const { searchVideos } = require('./youtube');
const {
  buildHeuristicTree,
  buildLlmTree,
  enhanceWithLlm,
  countNodes,
  truncate,
} = require('./mindmap');

const PORT = Number(process.env.PORT || 3001);
const BASE_DIR = __dirname;
const DATA_ROOT = process.env.NODEMAP_DATA_DIR
  ? path.resolve(process.env.NODEMAP_DATA_DIR)
  : path.join(BASE_DIR, 'data');
const UPLOAD_DIR = path.join(DATA_ROOT, 'uploads');
const MAPS_DIR = path.join(DATA_ROOT, 'maps');
const PROJECTS_DIR = path.join(DATA_ROOT, 'projects');
const DIST_DIR = path.join(BASE_DIR, '..', 'dist');

fsp.mkdir(UPLOAD_DIR, { recursive: true });
fsp.mkdir(MAPS_DIR, { recursive: true });
fsp.mkdir(PROJECTS_DIR, { recursive: true });

const app = express();

// Allow a static frontend (e.g. Vercel) to call a separately hosted API.
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  return next();
});

app.use(express.json({ limit: '20mb' }));

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 30 * 1024 * 1024 },
});

const sourceCache = new Map();

async function findSource(id) {
  if (sourceCache.has(id)) return sourceCache.get(id);

  for (const directory of [PROJECTS_DIR, MAPS_DIR]) {
    const entries = await fsp.readdir(directory).catch(() => []);
    for (const entry of entries) {
      if (!entry.endsWith('.json') && !entry.endsWith('.mindmap')) continue;
      try {
        const document = JSON.parse(await fsp.readFile(path.join(directory, entry), 'utf8'));
        const found = (document.sources || []).find((s) => s.id === id);
        if (found) {
          sourceCache.set(id, found);
          return found;
        }
      } catch {
        // Ignore corrupt files while searching.
      }
    }
  }
  return null;
}

async function readProject(id) {
  const safeId = path.basename(id);
  return JSON.parse(await fsp.readFile(path.join(PROJECTS_DIR, `${safeId}.json`), 'utf8'));
}

async function writeProject(project) {
  await fsp.writeFile(
    path.join(PROJECTS_DIR, `${path.basename(project.id)}.json`),
    JSON.stringify(project, null, 2),
    'utf8',
  );
  for (const source of project.sources || []) sourceCache.set(source.id, source);
  return project;
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function highlight(text, quote) {
  const safe = escapeHtml(text);
  if (!quote) return safe;
  const needle = escapeHtml(quote);
  if (!needle) return safe;
  const index = safe.indexOf(needle);
  if (index === -1) return safe;
  return `${safe.slice(0, index)}<mark>${needle}</mark>${safe.slice(index + needle.length)}`;
}

function safeStoredPath(storedPath) {
  if (!storedPath) return null;
  const resolved = path.resolve(UPLOAD_DIR, path.basename(storedPath));
  return resolved.startsWith(path.resolve(UPLOAD_DIR) + path.sep) ? resolved : null;
}

app.get('/api/status', (_req, res) => {
  res.json({
    llmAvailable: Boolean(process.env.OPENAI_API_KEY),
    llmModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    youtubeApi: Boolean(process.env.YOUTUBE_API_KEY),
  });
});

app.post('/api/videos/search', async (req, res) => {
  const query = String((req.body && req.body.query) || '').trim();
  if (!query) return res.status(400).json({ error: 'Enter something to search for.' });
  if (query.length > 180) return res.status(400).json({ error: 'Search query is too long.' });
  try {
    res.json(await searchVideos(query, 8));
  } catch (error) {
    res.status(502).json({ error: error.message || 'YouTube search failed.' });
  }
});

app.post('/api/parse', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file was uploaded.' });

  const ext = path.extname(req.file.originalname).toLowerCase();
  if (!SUPPORTED.has(ext)) {
    await fsp.unlink(req.file.path).catch(() => {});
    return res.status(400).json({ error: `Unsupported file type "${ext}". Use ${[...SUPPORTED].join(', ')}.` });
  }

  try {
    const doc = await extractDocument(req.file.path, ext);
    if (!doc.blocks.length) throw new Error('No readable text was found in this document.');

    const source = {
      id: `src_${crypto.randomUUID()}`,
      name: req.file.originalname,
      type: ext.slice(1),
      storedPath: path.basename(req.file.path),
      size: req.file.size,
      uploadedAt: new Date().toISOString(),
      blocks: doc.blocks,
      fullText: doc.fullText,
      pages: doc.pages || null,
    };
    sourceCache.set(source.id, source);

    const status = { engine: 'heuristic', warning: null, llmAvailable: Boolean(process.env.OPENAI_API_KEY) };
    let root = buildHeuristicTree(source, doc.blocks);

    if (req.body && (req.body.enhance === 'true' || req.body.enhance === true)) {
      if (!process.env.OPENAI_API_KEY) {
        status.warning = 'AI enhancement was requested but no OPENAI_API_KEY is configured.';
      } else {
        try {
          const spec = await enhanceWithLlm(doc.blocks, process.env.OPENAI_API_KEY, process.env.OPENAI_MODEL || 'gpt-4o-mini');
          root = buildLlmTree(spec, source, doc.blocks);
          status.engine = 'ai';
        } catch (error) {
          status.warning = `AI enhancement failed, used offline parsing instead: ${error.message}`;
        }
      }
    }

    const now = new Date().toISOString();
    const mindmap = {
      version: 1,
      id: null,
      title: path.basename(req.file.originalname, ext),
      createdAt: now,
      updatedAt: now,
      engine: status.engine,
      sources: [source],
      root,
    };

    res.json({ mindmap, status });
  } catch (error) {
    await fsp.unlink(req.file.path).catch(() => {});
    res.status(500).json({ error: error.message || 'Failed to parse document.' });
  }
});

app.post('/api/demo', async (_req, res) => {
  const sample = `# Aurora Product Launch

## Goals
- Grow trial signups by 30% in Q1
- Improve activation rate for new teams
- Reduce onboarding drop-off

## Plan
1. Rewrite the onboarding checklist
2. Ship in-product guides
3. Launch a referral program

## Audience
- Startup teams
- Product leads
- Remote-first companies

### Startup teams
- Need fast setup
- Value clear templates

### Product leads
- Want shared workspaces
- Care about analytics

## Timeline
- January: research and interviews
- February: prototype and test
- March: public launch

## Success metrics
- Trial to paid conversion
- Weekly active teams
- Time to first mind map

## Risks
- Limited engineering capacity
- Messaging may be too broad
- Existing users need migration help`;

  const { blocks, fullText } = finalizeBlocks(blocksFromPlainText(sample));
  const source = {
    id: 'src_demo',
    name: 'aurora-launch.md',
    type: 'md',
    storedPath: null,
    size: Buffer.byteLength(sample),
    uploadedAt: new Date().toISOString(),
    blocks,
    fullText,
    pages: null,
  };
  sourceCache.set(source.id, source);
  const now = new Date().toISOString();
  res.json({
    mindmap: {
      version: 1,
      id: null,
      title: 'Aurora Product Launch (demo)',
      createdAt: now,
      updatedAt: now,
      engine: 'heuristic',
      sources: [source],
      root: buildHeuristicTree(source, blocks),
    },
    status: { engine: 'heuristic', warning: null, llmAvailable: Boolean(process.env.OPENAI_API_KEY) },
  });
});

app.get('/api/sources/:id/file', async (req, res) => {
  const source = await findSource(req.params.id);
  if (!source) return res.status(404).send('Source not found.');
  const filePath = safeStoredPath(source.storedPath);
  if (!filePath || !fs.existsSync(filePath)) return res.status(404).send('Original file is no longer available.');
  res.download(filePath, source.name);
});

app.get('/api/sources/:id/view', async (req, res) => {
  const source = await findSource(req.params.id);
  if (!source) return res.status(404).send('Source not found.');

  const blockIndex = Number.parseInt(req.query.block, 10);
  const page = Number.parseInt(req.query.page, 10);
  const quote = typeof req.query.quote === 'string' ? req.query.quote : '';
  const blocks = source.blocks || [];

  const style = `
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    body { margin:0; font-family: 'Segoe UI', system-ui, sans-serif; background:#f4f6f8; color:#1c2430; }
    header { position:sticky; top:0; z-index:2; display:flex; align-items:center; gap:14px;
      padding:14px 22px; background:#fff; border-bottom:1px solid #e3e7ec; box-shadow:0 1px 4px rgba(20,30,50,.05); }
    header h1 { font-size:15px; margin:0; flex:1; }
    .badge { font-size:12px; background:#eef2ff; color:#4338ca; padding:4px 9px; border-radius:999px; }
    a.button { font-size:13px; text-decoration:none; color:#fff; background:#4f46e5; padding:8px 13px; border-radius:8px; }
    main { max-width:860px; margin:26px auto; padding:0 20px 60px; }
    .block { padding:13px 17px; border-radius:10px; margin-bottom:8px; line-height:1.6; white-space:pre-wrap;
      border:1px solid transparent; font-size:14px; }
    .block.heading { font-weight:700; font-size:17px; background:#fff; border-color:#e6e9ee; }
    .block.list { padding-left:30px; background:#fff; border-color:#edf0f3; }
    .block.paragraph { background:#fff; border-color:#edf0f3; }
    .block.target { border-color:#6366f1; background:#eef2ff; box-shadow:0 0 0 3px rgba(99,102,241,.14); }
    .pageno { font-size:11px; letter-spacing:.06em; text-transform:uppercase; color:#8a94a6; margin:24px 0 8px; }
    mark { background:#fde68a; padding:1px 3px; border-radius:3px; }
    .pdf-frame { width:100%; height:calc(100vh - 90px); border:1px solid #dfe4ea; border-radius:10px; background:#fff; }
    .note { font-size:13px; color:#677287; }
  `;

  let body;
  if (source.type === 'pdf') {
    const targetPage = Number.isFinite(page) && page > 0 ? page : 1;
    body = `
      <header>
        <h1>${escapeHtml(source.name)}</h1>
        <span class="badge">Page ${targetPage}</span>
        <a class="button" href="/api/sources/${encodeURIComponent(source.id)}/file">Download original</a>
      </header>
      <main style="max-width:none;margin:0;padding:18px;">
        <iframe class="pdf-frame" title="Source PDF" src="/api/sources/${encodeURIComponent(source.id)}/file#page=${targetPage}"></iframe>
        <p class="note" style="margin-top:10px;">Opened at page ${targetPage}. Use your browser's PDF viewer to search for: ${escapeHtml(quote || 'the highlighted concept')}.</p>
      </main>`;
  } else {
    const target = Number.isFinite(blockIndex) ? blockIndex : -1;
    let lastPage = null;
    const rendered = blocks.map((block) => {
      let pageLabel = '';
      if (block.page && block.page !== lastPage) {
        lastPage = block.page;
        pageLabel = `<div class="pageno">Page ${block.page}</div>`;
      }
      const classes = ['block', block.type || 'paragraph', block.index === target ? 'target' : ''].join(' ');
      return `${pageLabel}<div class="${classes}" data-index="${block.index}">${highlight(block.text, block.index === target ? quote : '')}</div>`;
    }).join('\n');
    body = `
      <header>
        <h1>${escapeHtml(source.name)}</h1>
        <span class="badge">${blocks.length} blocks</span>
        <a class="button" href="/api/sources/${encodeURIComponent(source.id)}/file">Download original</a>
      </header>
      <main>${rendered || '<p class="note">No text blocks available.</p>'}</main>
      <script>
        window.addEventListener('load', () => {
          const target = document.querySelector('.block.target');
          if (target) target.scrollIntoView({ block: 'center' });
        });
      </script>`;
  }

  res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Source — ${escapeHtml(source.name)}</title><style>${style}</style></head>
    <body>${body}</body></html>`);
});

app.get('/api/projects', async (_req, res) => {
  const entries = await fsp.readdir(PROJECTS_DIR).catch(() => []);
  const projects = [];
  for (const entry of entries) {
    if (!entry.endsWith('.json')) continue;
    try {
      const project = JSON.parse(await fsp.readFile(path.join(PROJECTS_DIR, entry), 'utf8'));
      projects.push({
        id: project.id,
        name: project.name || 'Untitled project',
        createdAt: project.createdAt || null,
        updatedAt: project.updatedAt || null,
        sourceCount: (project.sources || []).length,
        nodeCount: project.root ? countNodes(project.root) : 0,
      });
    } catch {
      // Skip invalid project files.
    }
  }
  projects.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  res.json({ projects });
});

app.post('/api/projects', async (req, res) => {
  const name = String((req.body && req.body.name) || '').trim() || 'Untitled project';
  const now = new Date().toISOString();
  const project = {
    id: `prj_${crypto.randomUUID()}`,
    name,
    createdAt: now,
    updatedAt: now,
    sources: [],
    activeSourceIds: [],
    root: null,
    edges: [],
    hiddenNodeIds: [],
    view: 'canvas',
  };
  await writeProject(project);
  res.json({ project });
});

app.get('/api/projects/:id', async (req, res) => {
  try {
    const project = await readProject(req.params.id);
    for (const source of project.sources || []) sourceCache.set(source.id, source);
    res.json({ project });
  } catch {
    res.status(404).json({ error: 'Project not found.' });
  }
});

app.put('/api/projects/:id', async (req, res) => {
  const incoming = req.body && req.body.project;
  if (!incoming || !incoming.name) return res.status(400).json({ error: 'Invalid project payload.' });
  const project = {
    ...incoming,
    id: path.basename(req.params.id),
    updatedAt: new Date().toISOString(),
  };
  try {
    await writeProject(project);
    res.json({ project });
  } catch {
    res.status(500).json({ error: 'Could not save the project.' });
  }
});

app.delete('/api/projects/:id', async (req, res) => {
  try {
    await fsp.unlink(path.join(PROJECTS_DIR, `${path.basename(req.params.id)}.json`));
    res.json({ ok: true });
  } catch {
    res.status(404).json({ error: 'Project not found.' });
  }
});

app.get('/api/maps', async (_req, res) => {
  const entries = await fsp.readdir(MAPS_DIR).catch(() => []);
  const maps = [];
  for (const entry of entries) {
    if (!entry.endsWith('.mindmap')) continue;
    try {
      const map = JSON.parse(await fsp.readFile(path.join(MAPS_DIR, entry), 'utf8'));
      maps.push({
        id: map.id || entry.replace(/\.mindmap$/, ''),
        title: map.title || 'Untitled map',
        updatedAt: map.updatedAt || null,
        nodeCount: countNodes(map.root),
        sourceNames: (map.sources || []).map((s) => s.name),
      });
    } catch {
      // Skip invalid files.
    }
  }
  maps.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  res.json({ maps });
});

app.post('/api/maps', async (req, res) => {
  const incoming = req.body && req.body.mindmap;
  if (!incoming || !incoming.root) return res.status(400).json({ error: 'Invalid mind map payload.' });

  const now = new Date().toISOString();
  const mindmap = {
    ...incoming,
    version: 1,
    id: incoming.id || `map_${crypto.randomUUID()}`,
    createdAt: incoming.createdAt || now,
    updatedAt: now,
  };
  for (const source of mindmap.sources || []) sourceCache.set(source.id, source);

  await fsp.writeFile(path.join(MAPS_DIR, `${mindmap.id}.mindmap`), JSON.stringify(mindmap, null, 2), 'utf8');
  res.json({ id: mindmap.id, mindmap });
});

app.get('/api/maps/:id', async (req, res) => {
  const id = path.basename(req.params.id);
  try {
    const map = JSON.parse(await fsp.readFile(path.join(MAPS_DIR, `${id}.mindmap`), 'utf8'));
    for (const source of map.sources || []) sourceCache.set(source.id, source);
    res.json({ mindmap: map });
  } catch {
    res.status(404).json({ error: 'Saved map not found.' });
  }
});

app.delete('/api/maps/:id', async (req, res) => {
  const id = path.basename(req.params.id);
  try {
    await fsp.unlink(path.join(MAPS_DIR, `${id}.mindmap`));
    res.json({ ok: true });
  } catch {
    res.status(404).json({ error: 'Saved map not found.' });
  }
});

if (process.env.NODE_ENV === 'production' && fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(DIST_DIR, 'index.html')));
}

app.use((error, _req, res, _next) => {
  console.error(error);
  const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 500;
  res.status(status).json({ error: error.message || 'Unexpected server error.' });
});

app.listen(PORT, () => {
  console.log(`NodeMap API listening on http://localhost:${PORT}`);
  console.log(`Uploads: ${UPLOAD_DIR}`);
  console.log(`Maps:    ${MAPS_DIR}`);
  if (process.env.OPENAI_API_KEY) console.log('AI enhancement: enabled');
  else console.log('AI enhancement: disabled (set OPENAI_API_KEY to enable)');
});
