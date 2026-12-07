# NodeMap — Project-based Mind Map Generator

Create a project, add study documents, choose which files to include, and generate an interactive **canvas** and **graph**. Each project opens in its own tab. Every node links back to its source, can be hidden or disconnected, and can be explored with related YouTube videos played inside the app.

## Windows desktop app (Rust / Tauri)

The desktop build uses **Tauri v2** with a native WebView2 window, so it starts quickly and stays small. The Rust binary launches a bundled Node runtime that serves the existing React UI and API locally.

```powershell
npm install

# Run the desktop app in development
npm run desktop:dev

# Build the Windows installer
npm run desktop:build
```

- `npm run desktop:build` creates `src-tauri/target/release/bundle/nsis/NodeMap_1.0.0_x64-setup.exe`.
- `npm run prepare:resources` copies the built UI, server and production-only npm packages into `src-tauri/app-core` for bundling.
- Desktop data (projects, uploads) lives in `%APPDATA%\com.nodemap.desktop\data` and downloads go to your Windows Downloads folder.
- Requirements: Rust, MSVC build tools and the WebView2 runtime (already present on most Windows 11/10 systems).
- External links (YouTube, standalone source view) open in your default browser; video playback stays inside the app.

## Quick start (browser)

```bash
cd mindmap-generator
npm install
npm run dev
```

Open **http://localhost:5173**, or `npm run build && npm start` and open **http://localhost:3001**.

## Workflow

1. **+ New project** in the tab bar → name it.
2. **+ Add documents** — select several `.txt`, `.md`, `.doc`, `.docx` or `.pdf` files.
3. Tick the documents to include, then **Generate map**.
4. Switch between **Canvas** and **Graph**; each project has its own tab, layout and state. Closed projects reopen from **Projects** / **All projects**.
5. Select a card to inspect it, hide/disconnect it, tag it, or find a related video.

## Features

### Interface
- Minimal, high-contrast styling: flat black surfaces, white text and one cyan accent, with no gradients or shadows.
- Dark and light themes are both high contrast; toggle with the sun/moon button, and the choice is remembered.
- If the local API is unavailable, creating a project and loading the demo still work in a local-only mode, and the app shows a warning instead of failing.

### Canvas and Graph
- Draggable/resizable cards, inline titles and notes, colours, connections, pan/zoom, fit, add/delete, auto-arrange.
- Obsidian-style dark force-directed graph with colours by source or card, labels toggle, node dragging and re-run layout.
- Search highlights cards in both views.
- **Global graph** combines every open project, highlights concepts shared across projects, and lets you merge projects.
- Click a global node to jump straight to its project and card.

### Source reader (8, 9)
- **Open in source (split view)** opens the original text beside the map instead of a new tab, with the relevant block highlighted.
- Select any text in the reader and click **+ Add as card** — a new card is created with that quote as its source excerpt and linked to the document branch.
- PDF sources group blocks by page and offer a link to the original file.

### Hide, disconnect and backlinks (10, 11)
- **Hide this node** excludes it and its children from both views; restore from the **Hidden nodes** list.
- **Disconnect links** removes a card's connections without hiding it.
- The **Connected nodes** panel lists linked cards, cards from the same source block, and cards with the same concept.

### Tags and filters (12)
- Add/remove tags on any card.
- **⛃ Filters** filters by tags, source document and card colour across both views. Save and reuse named filters per project.

### History and shortcuts (13, 14)
- Structural edits are undoable with **↶ / ↷** or `Ctrl+Z` / `Ctrl+Shift+Z`; `Ctrl+S` saves.
- **History** dialog restores earlier versions of a project.
- **⌘K** / `Ctrl+K` opens a command palette for every major action.

### Exports (15)
- **Obsidian Canvas** (`.canvas`) and **Obsidian bundle** (`.zip` with wikilinked Markdown notes).
- **Map image** (`.png`) and **Map PDF** (`.pdf`) from the current map.
- **Notes bundle** (`.zip`) with a Markdown outline, Logseq pages and a Notion-ready index.
- **NodeMap file** (`.mindmap`) to import the project again.

### Video study and AI
- **▶ Find videos for this** searches YouTube for a node's topic and plays results in-app with **Focus mode**; notes written while watching are saved to the card.
- Search uses YouTube's public results by default; set `YOUTUBE_API_KEY` for the official API.
- Optionally enable AI structuring when adding documents (`OPENAI_API_KEY`); falls back to offline parsing on failure.

### Offline (16)
- Installable PWA with an offline app shell and cached reads. Open projects are restored from the server when online; the current project data is kept in the browser, so previously opened maps remain available offline.

## Storage

- Uploads: `server/data/uploads/` · Projects: `server/data/projects/*.json` · Legacy maps: `server/data/maps/`
- Browser: `localStorage` keys `nodemap.openProjects`, `nodemap.activeProject`, `nodemap.theme`, `nodemap.history.<projectId>`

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
    obsidian.js, layout.js, api.js
server/
  index.js, extractors.js, mindmap.js, youtube.js
public/
  manifest.webmanifest, icon.svg, sw.js
```

## Notes / limitations

- Scanned PDFs need OCR. Legacy `.doc` may need re-saving as `.docx`.
- Keyless YouTube search depends on YouTube's public page markup; some videos disallow embedding.
- Undo history keeps the most recent 15 versions per project in browser storage.
