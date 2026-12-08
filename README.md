# NodeMap — Project-based Mind Map Generator

Create a project, add your study documents, choose which files to include, and generate an interactive **canvas** and **graph**. Each project opens in its own tab, keeps its own files and layout, and every card links back to the text it came from. Export results to Obsidian, watch related YouTube videos inside the app, and work offline.

## Highlights

- **Minimal, high-contrast UI** — flat black/white surfaces with a single bright accent; dark and light themes both high contrast.
- **Projects with tabs** — create a project first, then add and select documents, then generate the map.
- **Canvas + Graph** — draggable cards and an Obsidian-style force-directed graph.
- **Source-linked cards** — open a split-source reader, highlight text, and create a card from a selection.
- **Study tools** — tags, filters, hide/disconnect, backlinks, undo/redo, version history, command palette, in-app YouTube with focus mode.
- **Exports** — Obsidian Canvas, Obsidian notes bundle, PNG/PDF map images, Markdown/Logseq/Notion bundle, and re-importable `.mindmap`.
- **Windows desktop app** built with Rust/Tauri — fast startup, small installer, no separate server needed.

## Quick start

```bash
cd mindmap-generator
npm install
npm run dev
```

Open **http://localhost:5173**. `npm run dev` starts both the Vite frontend and the Express API. If you run only `npm run dev:client`, the API will be missing and actions will fail with a fetch error.

For a production-style local run:

```bash
npm run build
npm start
```

Then open **http://localhost:3001**.

## Windows desktop app (Rust / Tauri)

The desktop app uses **Tauri v2** with the system WebView2, so it starts quickly and stays small. The Rust binary launches a bundled Node runtime that serves the same React UI and API locally.

```powershell
npm install

# Development
npm run desktop:dev

# Build the installer
npm run desktop:build
```

- Installer: `src-tauri/target/release/bundle/nsis/NodeMap_1.0.0_x64-setup.exe` (~35 MB).
- `npm run prepare:resources` copies the built UI, server and production-only npm packages into `src-tauri/app-core` for bundling.
- Desktop data lives in `%APPDATA%\com.nodemap.desktop\data`; downloads go to your Windows Downloads folder.
- Requirements: Rust, MSVC build tools and WebView2 (present on most Windows 10/11 systems).
- External links open in the default browser; video playback stays inside the app.

## Deploying to Vercel

Vercel serves only the static React build. It cannot run the Express API, so `/api/*` requests return 404 unless the frontend points at a backend hosted elsewhere.

1. Deploy `server/` as a Node service (Render, Railway, Fly.io, VPS, etc.).
2. Set the Vercel environment variable `VITE_API_URL` to its public URL, without a trailing slash:
   ```
   VITE_API_URL=https://your-nodemap-api.onrender.com
   ```
3. Redeploy. The frontend calls `<VITE_API_URL>/api/...`, and the backend has CORS enabled.

Without `VITE_API_URL`, the site runs in **browser-only local mode** (it is selected automatically on non-localhost hosts). A `LOCAL` badge appears in the header. Everything is stored in your browser's IndexedDB, and you move projects between devices with **Export → Project bundle** and **Import**. See the section below. The desktop app includes the backend and needs no separate deployment.

`vercel.json` sets `no-store` on `index.html`, `sw.js` and the manifest, and the service worker is network-first, so a redeploy should not serve stale HTML pointing at removed JS files. If an older cached version still shows a blank page, hard-refresh once (`Ctrl+Shift+R`) or clear the site's cached data.

## Browser-only local mode

When no API is configured, NodeMap runs entirely in the browser:

- **Documents** are parsed locally: `.txt`, `.md`, `.markdown`, `.text`, `.docx` (Mammoth browser build) and `.pdf` (PDF.js). Legacy `.doc` still needs the desktop app or server.
- **Projects and original files** are saved in IndexedDB (`nodemap-local`) and reopen on the same device/browser.
- **Export → Project bundle** downloads a `.zip` containing the `.mindmap` project plus the original documents. **Import** restores that bundle on another device.
- **Source reading, split view, text-selection cards, canvas, graph, tags, filters, history, shortcuts and exports** all work locally.
- **YouTube search** requires a server because of browser CORS restrictions. In local mode, **Find videos** lets you paste a YouTube link or video ID to play it inside the app, with a link to search on YouTube externally.
- **AI structuring** is unavailable in local mode; documents are structured offline.

Set `VITE_LOCAL_MODE=true` when building if you want to force this mode even on localhost.

## Configuration

Copy values from `.env.example` into your environment before starting the server:

- `OPENAI_API_KEY`, `OPENAI_MODEL` — optional AI structuring of document outlines
- `YOUTUBE_API_KEY` — optional official YouTube Data API v3 instead of public search results
- `PORT` — API port (default `3001`)
- `VITE_API_URL` — external backend URL for static deployments such as Vercel

## Workflow

1. Click **+ New project** in the tab bar and name it.
2. Click **+ Add documents** and select one or more `.txt`, `.md`, `.markdown`, `.doc`, `.docx` or `.pdf` files.
3. Tick the documents to include, then click **Generate map**.
4. Switch between **Canvas** and **Graph** with the toggle. Each project has its own tab, layout, view choice and hidden nodes.
5. Click a card to inspect its source, watch a related video, tag it, hide/disconnect it, or find connected cards.

## Features

### Canvas and Graph
- Infinite canvas with draggable/resizable cards, inline titles and notes, colours, connections, pan/zoom, fit, add/delete and auto-arrange.
- Obsidian-style dark force-directed graph: colour by source or card, toggle labels, drag nodes, re-run layout.
- Search highlights cards in both views.
- **Global graph** combines every open project, highlights concepts shared between projects, and can merge projects. Clicking a node jumps to its project and card.

### Source reader
- **Open in source (split view)** shows the document beside the map with the relevant block highlighted, instead of opening a new tab.
- Select text in the reader and click **+ Add as card** to create a card carrying that quote as its source excerpt, linked to the document branch.
- PDF blocks are grouped by page, with a link to the original file.

### Hide, disconnect and backlinks
- **Hide this node** removes it and its children from both views; restore them from the **Hidden nodes** list.
- **Disconnect links** removes a card's connections without hiding it.
- The **Connected nodes** panel lists linked cards, cards from the same source block and cards with the same concept.

### Tags and filters
- Add or remove tags on any card.
- **⛃ Filters** filters by tags, source document and card colour in both views, with reusable named filters per project.

### History and shortcuts
- Structural edits are undoable via **↶ / ↷**, `Ctrl+Z` and `Ctrl+Shift+Z`; `Ctrl+S` saves.
- **History** restores earlier versions of a project.
- **Ctrl+K** / `⌘K` opens a command palette for major actions.

### Exports
- **Obsidian Canvas** (`.canvas`) and **Obsidian bundle** (`.zip` with wikilinked Markdown notes).
- **Map image** (`.png`) and **Map PDF** (`.pdf`).
- **Notes bundle** (`.zip`) with a Markdown outline, Logseq pages and a Notion-ready index.
- **NodeMap file** (`.mindmap`) that can be imported as a new project.

### Video study and AI
- **▶ Find videos for this** searches YouTube for a node's topic and plays results inside the app with **Focus mode**. Notes written while watching are saved to the card.
- Keyless search reads YouTube's public search results; `YOUTUBE_API_KEY` switches to the official API.
- Optional AI structuring is available when adding documents and falls back to offline parsing on failure.

### Offline
- Installable PWA with a cached app shell and cached API reads.
- Projects opened in the browser are kept in `localStorage`, so they remain available offline.
- Local-only projects created while the API is unavailable are also restored on reload.

## Storage

- Uploads: `server/data/uploads/`
- Projects: `server/data/projects/*.json`
- Legacy maps: `server/data/maps/`
- Desktop: `%APPDATA%\com.nodemap.desktop\data`
- Browser `localStorage`: `nodemap.openProjects`, `nodemap.activeProject`, `nodemap.theme`, `nodemap.localProjects`, `nodemap.history.<projectId>`

## Project structure

```
src/
  App.jsx                 projects, tabs, editing, shortcuts, exports
  components/
    ProjectTabs.jsx, ProjectHome.jsx, SourceReader.jsx
    MindMap.jsx, GraphView.jsx, GlobalGraph.jsx
    Inspector.jsx, VideoPanel.jsx, FiltersDialog.jsx
    HistoryDialog.jsx, CommandPalette.jsx, Dialogs.jsx
  lib/
    mindmap.js            combined/global maps, hidden nodes, filters
    exports.js            PNG/PDF/outline/Logseq/Notion output
    obsidian.js, layout.js, api.js, browserParse.js, localStore.js
server/
  index.js, extractors.js, mindmap.js, youtube.js
public/
  manifest.webmanifest, icon.svg, sw.js
src-tauri/
  src/main.rs, tauri.conf.json, binaries/node.exe, app-core/
scripts/
  prepare-tauri-resources.mjs
```

## Notes and limitations

- Scanned/image-only PDFs need OCR before import.
- Legacy `.doc` files depend on `word-extractor`; re-save as `.docx` if they cannot be read.
- Keyless YouTube search depends on YouTube's public page markup, and some videos disallow embedding.
- Offline structuring caps at 600 cards; AI structuring is capped at 220 blocks / 400 nodes per document.
- Undo history keeps the most recent 15 versions per project in browser storage.
- The Windows installer is unsigned; Windows SmartScreen may require **More info → Run anyway**.
