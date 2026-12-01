# NodeMap — Project-based Mind Map Generator

Create a project, add study documents, choose which files to include, and generate an interactive **canvas** and **graph**. Each project opens in its own tab, keeps its own files and map, and every node links back to the text it came from. Export the result as a real **Obsidian Canvas** with linked Markdown notes.

## Quick start

```bash
cd mindmap-generator
npm install
npm run dev
```

Open **http://localhost:5173**, or build with `npm run build && npm start` and open **http://localhost:3001**.

## Workflow

1. Click **+ New project** (in the tab bar) and give it a name.
2. In the project home screen click **+ Add documents** — you can select several `.txt`, `.md`, `.doc`, `.docx` or `.pdf` files at once.
3. Tick the documents you want to include. Unticked files stay in the project but are not used in the map.
4. Click **Generate map** — a combined map is built with one branch per selected document.
5. Switch between **Canvas** and **Graph** with the toggle. Each project opens in its own tab; open closed projects again from **Projects** or **All projects**.

## Features

### Projects and tabs
- Every project has its own tab, document list, canvas/graph layout, view choice and hidden nodes.
- Projects are saved on the server and reopened from the **Projects** dialog. Open tabs are remembered in the browser.
- A project can be exported/imported as a self-contained `.mindmap` file (import creates a new project).

### Canvas and Graph
- **Canvas**: dot-grid infinite canvas with draggable/resizable cards, inline titles and notes, colours, connections (drag the blue dot), pan/zoom, fit, add/delete card and auto-arrange.
- **Graph**: Obsidian-style dark force-directed graph. Colour by source or card, toggle labels, drag nodes, re-run layout, zoom/fit.
- Search highlights matching cards in both views.

### Hide and disconnect
- Select a card → **Hide this node** removes it and all its children from both views. The **Hidden nodes** list in the details panel restores them.
- **Disconnect links** removes a card's connections without hiding it. Drag a handle to reconnect it.

### Source-linked cards and video study
- Click a card to see its breadcrumb path and source excerpt; **Open in source** highlights the block in a reader (PDFs open at the right page) and **Download file** gets the original.
- **▶ Find videos for this** searches YouTube for the node's topic and plays results inside the app in a privacy-friendly embed, with **Focus mode** and notes that save back to the card.
- Search works without configuration via YouTube's public search results; set `YOUTUBE_API_KEY` to use the official Data API v3 instead.

### AI and exports
- Tick **Enhance structure with AI** when adding documents to use OpenAI for cleaner labels/groupings (requires `OPENAI_API_KEY`; falls back to offline parsing on failure).
- **Export ▾** offers:
  - **Obsidian Canvas** (`.canvas`)
  - **Obsidian bundle** (`.zip` with the canvas plus one Markdown note per card, `[[wikilinks]]`, frontmatter and source excerpts)
  - **NodeMap file** (`.mindmap`)

## Configuration

Copy `.env.example` values into your environment before starting the server:

- `OPENAI_API_KEY`, `OPENAI_MODEL` — optional AI structuring
- `YOUTUBE_API_KEY` — optional official YouTube search
- `PORT` — server port (default 3001)

## Storage

- Uploaded files: `server/data/uploads/`
- Projects: `server/data/projects/*.json`
- Legacy saved maps: `server/data/maps/*.mindmap`
- Browser: open tab ids and active tab in `localStorage`, theme preference in `nodemap.theme`

## Project structure

```
src/
  App.jsx                 projects, tabs, state, exports
  components/
    ProjectTabs.jsx       per-project tab bar
    ProjectHome.jsx       add/select documents, generate
    MindMap.jsx           infinite canvas editor
    GraphView.jsx         force-directed graph
    Inspector.jsx         source excerpt, hide/disconnect, hidden list
    VideoPanel.jsx        YouTube search + embedded player
    Dialogs.jsx           create-project and projects dialogs
  lib/
    mindmap.js            build a combined map from selected sources
    layout.js             automatic tree layout
    obsidian.js           .canvas / Markdown bundle generation
    api.js                API client
server/
  index.js                API, projects, source viewer
  extractors.js           txt/md/docx/doc/pdf parsing
  mindmap.js              tree building and optional LLM structuring
  youtube.js              YouTube search (official API or public results)
```

## Notes / limitations

- Scanned/image-only PDFs need OCR before import.
- Legacy `.doc` depends on `word-extractor`; re-save as `.docx` if it cannot be read.
- Keyless YouTube search depends on YouTube's public page markup; use an API key for long-term reliability. Some videos disallow embedding.
- Offline structuring caps at 600 cards; AI structuring is capped at 220 blocks / 400 nodes per document.
