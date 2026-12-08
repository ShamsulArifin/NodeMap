import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import MindMap from './components/MindMap';
import GraphView from './components/GraphView';
import Inspector from './components/Inspector';
import VideoPanel from './components/VideoPanel';
import ProjectTabs from './components/ProjectTabs';
import ProjectHome from './components/ProjectHome';
import SourceReader from './components/SourceReader';
import { CreateProjectDialog, ProjectsDialog } from './components/Dialogs';
import FiltersDialog from './components/FiltersDialog';
import HistoryDialog from './components/HistoryDialog';
import CommandPalette from './components/CommandPalette';
import GlobalGraph from './components/GlobalGraph';
import { api } from './lib/api';
import { layoutTree } from './lib/layout';
import { buildCanvas, buildObsidianBundle, collectNodes } from './lib/obsidian';
import { buildProjectMap, expandHidden } from './lib/mindmap';
import { buildNotionBundle, exportMapPdf, exportMapPng, buildProjectBundle, readProjectBundle } from './lib/exports';
import { parseLocalFile, localFileId } from './lib/browserParse';
import {
  deleteFileLocal,
  deleteProjectLocal,
  getFileLocal,
  getProjectLocal,
  listProjectsLocal,
  saveFileLocal,
  saveProjectLocal,
} from './lib/localStore';

const STATIC_HOST = typeof window !== 'undefined'
  && import.meta.env.PROD
  && !import.meta.env.VITE_API_URL
  && !['localhost', '127.0.0.1'].includes(window.location.hostname);

const OPEN_KEY = 'nodemap.openProjects';
const ACTIVE_KEY = 'nodemap.activeProject';
const THEME_KEY = 'nodemap.theme';

function walk(node, visitor) {
  if (!node) return;
  visitor(node);
  (node.children || []).forEach((child) => walk(child, visitor));
}

function mapTree(node, transform) {
  if (!node) return node;
  return { ...node, ...transform(node), children: (node.children || []).map((child) => mapTree(child, transform)) };
}

function updateNodeInTree(node, id, patch) {
  if (!node) return node;
  if (node.id === id) return { ...node, ...patch };
  return { ...node, children: (node.children || []).map((child) => updateNodeInTree(child, id, patch)) };
}

function removeNodeFromTree(node, id) {
  if (!node) return node;
  return {
    ...node,
    children: (node.children || []).filter((child) => child.id !== id).map((child) => removeNodeFromTree(child, id)),
  };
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

function localDemoMindmap() {
  const blocks = [
    { id: 'b0', index: 0, type: 'heading', level: 1, text: 'Study demo: Photosynthesis' },
    { id: 'b1', index: 1, type: 'heading', level: 2, text: 'Light reactions' },
    { id: 'b2', index: 2, type: 'list', level: 20, text: 'Capture sunlight' },
    { id: 'b3', index: 3, type: 'list', level: 20, text: 'Split water molecules' },
    { id: 'b4', index: 4, type: 'heading', level: 2, text: 'Calvin cycle' },
    { id: 'b5', index: 5, type: 'list', level: 20, text: 'Fix carbon dioxide' },
    { id: 'b6', index: 6, type: 'list', level: 20, text: 'Produce glucose' },
    { id: 'b7', index: 7, type: 'heading', level: 2, text: 'Key terms' },
    { id: 'b8', index: 8, type: 'paragraph', level: 10, text: 'Chlorophyll, ATP, NADPH' },
  ];
  return {
    mindmap: {
      sources: [{
        id: 'src_demo_local',
        name: 'demo-study.md',
        type: 'md',
        blocks,
        fullText: blocks.map((block) => block.text).join('\n\n'),
      }],
    },
  };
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

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function fileBase(name) {
  return String(name || 'mindmap').replace(/[^a-z0-9_-]+/gi, '-').toLowerCase().replace(/^-|-$/g, '') || 'mindmap';
}

export default function App() {
  const fileInputRef = useRef(null);
  const importRef = useRef(null);
  const enhanceRef = useRef(false);
  const historyRef = useRef({});
  const hydratedRef = useRef(false);
  const projectsRef = useRef([]);
  const noteSaveTimerRef = useRef(null);

  const [localMode, setLocalMode] = useState(STATIC_HOST || import.meta.env.VITE_LOCAL_MODE === 'true');
  const [projects, setProjects] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [projectList, setProjectList] = useState([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [globalOpen, setGlobalOpen] = useState(false);
  const [installEvent, setInstallEvent] = useState(null);
  const [filters, setFilters] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [busy, setBusy] = useState(false);

  const [selectedId, setSelectedId] = useState(null);
  const [matches, setMatches] = useState(new Set());
  const [search, setSearch] = useState('');
  const [zoomSignal, setZoomSignal] = useState(null);
  const [videoNodeId, setVideoNodeId] = useState(null);
  const [readerNodeId, setReaderNodeId] = useState(null);
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'dark');
  const [toast, setToast] = useState(null);

  projectsRef.current = projects;
  const activeProject = projects.find((project) => project.id === activeId) || null;
  const view = (activeProject && activeProject.view) || 'canvas';

  useEffect(() => {
    setFilters(null);
    setReaderNodeId(null);
    setVideoNodeId(null);
    setSelectedId(null);
  }, [activeId]);

  const notify = useCallback((message, type = 'info') => setToast({ message, type, stamp: Date.now() }), []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const onPrompt = (event) => {
      event.preventDefault();
      setInstallEvent(event);
    };
    const onInstalled = () => setInstallEvent(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const refreshList = useCallback(() => {
    if (localMode) {
      listProjectsLocal().then((projects) => setProjectList(projects)).catch(() => {});
      return;
    }
    api.listProjects().then((data) => setProjectList(data.projects || [])).catch(() => {});
  }, [localMode]);

  useEffect(() => {
    api.status()
      .then((data) => setLlmAvailable(Boolean(data.llmAvailable)))
      .catch(() => setLocalMode(true));
    refreshList();
    let ids = [];
    try {
      ids = JSON.parse(localStorage.getItem(OPEN_KEY) || '[]');
    } catch {
      ids = [];
    }
    let legacyLocal = [];
    try {
      legacyLocal = JSON.parse(localStorage.getItem('nodemap.localProjects') || '[]');
    } catch {
      legacyLocal = [];
    }

    if (!ids.length && !legacyLocal.length) {
      hydratedRef.current = true;
      return;
    }

    const loaders = ids.filter(Boolean).map((id) => (
      localMode
        ? getProjectLocal(id)
        : api.getProject(id).then((data) => data.project).catch(() => null)
    ));

    Promise.all(loaders).then((loaded) => {
      const opened = loaded.filter(Boolean);
      legacyLocal.forEach((project) => {
        if (project && !opened.some((item) => item.id === project.id)) opened.push(project);
      });
      hydratedRef.current = true;
      if (!opened.length) return;
      setProjects(opened);
      const storedActive = localStorage.getItem(ACTIVE_KEY);
      setActiveId(opened.some((project) => project.id === storedActive) ? storedActive : opened[0].id);
    });
  }, [refreshList]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    try {
      localStorage.setItem(OPEN_KEY, JSON.stringify(projects.map((project) => project.id)));
      localStorage.setItem('nodemap.localProjects', JSON.stringify(projects.filter((project) => String(project.id || '').startsWith('local_'))));
      if (activeId) localStorage.setItem(ACTIVE_KEY, activeId);
    } catch {
      // Ignore storage failures.
    }
  }, [projects, activeId]);

  const isLocalProject = (project) => Boolean(project && String(project.id || '').startsWith('local_'));

  const saveActive = useCallback(async (project) => {
    if (localMode || String(project.id || '').startsWith('local_')) {
      try {
        await saveProjectLocal(project);
      } catch {
        // IndexedDB may be unavailable; the in-memory copy still works.
      }
      setProjects((current) => current.map((item) => (item.id === project.id ? project : item)));
      refreshList();
      return project;
    }
    try {
      const data = await api.saveProject(project);
      setProjects((current) => current.map((item) => (item.id === project.id ? data.project : item)));
      refreshList();
      return data.project;
    } catch (error) {
      notify(error.message || 'Could not save the project.', 'error');
      return null;
    }
  }, [notify, refreshList, localMode]);

  const updateActive = (updater) => {
    if (!activeProject) return null;
    const next = typeof updater === 'function' ? updater(activeProject) : updater;
    setProjects((current) => current.map((item) => (item.id === activeProject.id ? next : item)));
    return next;
  };

  const editAndSave = (updater) => {
    const next = updateActive(updater);
    if (next) saveActive(next);
  };

  const snapshotOf = (project) => (project
    ? structuredClone({
      root: project.root,
      edges: project.edges || [],
      hiddenNodeIds: project.hiddenNodeIds || [],
      savedFilters: project.savedFilters || [],
    })
    : null);

  const loadHistory = (id) => {
    try {
      const stored = JSON.parse(localStorage.getItem(`nodemap.history.${id}`));
      if (stored && Array.isArray(stored.past)) return stored;
    } catch {
      // Ignore invalid history.
    }
    return { past: [], future: [] };
  };

  const persistHistory = (id, history) => {
    try {
      localStorage.setItem(`nodemap.history.${id}`, JSON.stringify({ past: history.past.slice(-15), future: history.future.slice(-15) }));
    } catch {
      // Ignore storage failures.
    }
  };

  const pushHistory = (project) => {
    if (!project) return;
    const history = historyRef.current[project.id] || loadHistory(project.id);
    history.past.push({ at: Date.now(), data: snapshotOf(project) });
    if (history.past.length > 30) history.past.shift();
    history.future = [];
    historyRef.current[project.id] = history;
    persistHistory(project.id, history);
  };

  const commit = (updater) => {
    pushHistory(activeProject);
    editAndSave(updater);
  };

  const undo = () => {
    if (!activeProject || !activeId) return;
    const history = historyRef.current[activeId] || loadHistory(activeId);
    if (!history.past.length) {
      notify('Nothing to undo.', 'warning');
      return;
    }
    const entry = history.past.pop();
    history.future.push({ at: Date.now(), data: snapshotOf(activeProject) });
    historyRef.current[activeId] = history;
    persistHistory(activeId, history);
    const updated = { ...activeProject, ...entry.data };
    setProjects((current) => current.map((project) => (project.id === activeId ? updated : project)));
    saveActive(updated);
    notify('Change undone.', 'success');
  };

  const redo = () => {
    if (!activeProject || !activeId) return;
    const history = historyRef.current[activeId] || loadHistory(activeId);
    if (!history.future.length) {
      notify('Nothing to redo.', 'warning');
      return;
    }
    const entry = history.future.pop();
    history.past.push({ at: Date.now(), data: snapshotOf(activeProject) });
    historyRef.current[activeId] = history;
    persistHistory(activeId, history);
    const updated = { ...activeProject, ...entry.data };
    setProjects((current) => current.map((project) => (project.id === activeId ? updated : project)));
    saveActive(updated);
    notify('Change redone.', 'success');
  };

  const restoreVersion = (index) => {
    if (!activeProject || !activeId) return;
    const history = historyRef.current[activeId] || loadHistory(activeId);
    const entry = history.past[index];
    if (!entry) return;
    pushHistory(activeProject);
    const updated = { ...activeProject, ...entry.data };
    setProjects((current) => current.map((project) => (project.id === activeId ? updated : project)));
    saveActive(updated);
    setHistoryOpen(false);
    notify('Version restored.', 'success');
  };

  const openProject = async (id) => {
    const existing = projects.find((project) => project.id === id);
    if (existing) {
      setActiveId(id);
      return;
    }
    try {
      let project;
      if (localMode) {
        project = await getProjectLocal(id);
        if (!project) throw new Error('Project not found on this device.');
      } else {
        const data = await api.getProject(id);
        project = data.project;
      }
      setProjects((current) => [...current, project]);
      setActiveId(id);
      setSelectedId(null);
      setMatches(new Set());
      setSearch('');
      setVideoNodeId(null);
      setZoomSignal({ type: 'reset', stamp: Date.now() });
    } catch (error) {
      notify(error.message || 'Could not open the project.', 'error');
    }
  };

  const closeTab = (id) => {
    const next = projects.filter((project) => project.id !== id);
    setProjects(next);
    if (activeId === id) {
      setActiveId(next.length ? next[0].id : null);
      setSelectedId(null);
      setVideoNodeId(null);
    }
  };

  const createProject = async (name) => {
    const now = new Date().toISOString();
    const localProject = {
      id: `local_${Date.now().toString(36)}`,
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

    let project = localProject;
    let offline = localMode;
    if (!localMode) {
      try {
        const data = await api.createProject(name);
        project = data.project;
      } catch {
        offline = true;
        project = localProject;
      }
    }
    if (offline) {
      try { await saveProjectLocal(project); } catch { /* storage may be unavailable */ }
    }
    setProjects((current) => [...current, project]);
    setActiveId(project.id);
    setCreateOpen(false);
    setSelectedId(null);
    setSearch('');
    setMatches(new Set());
    refreshList();
    notify(
      offline
        ? `Project “${name}” saved on this device. Export it to move it elsewhere.`
        : `Project “${name}” created. Add your documents now.`,
      offline ? 'warning' : 'success',
    );
  };

  const deleteProject = async (id) => {
    if (localMode || String(id || '').startsWith('local_')) {
      const project = projects.find((item) => item.id === id);
      try {
        await deleteProjectLocal(id);
        if (project) {
          (project.sources || []).forEach((source) => {
            const fileId = localFileId(source);
            if (fileId) deleteFileLocal(fileId).catch(() => {});
          });
        }
      } catch { /* storage may be unavailable */ }
      const next = projects.filter((item) => item.id !== id);
      setProjects(next);
      if (activeId === id) setActiveId(next.length ? next[0].id : null);
      setProjectsOpen(false);
      refreshList();
      notify('Project deleted from this device.', 'success');
      return;
    }
    try {
      await api.deleteProject(id);
      const next = projects.filter((project) => project.id !== id);
      setProjects(next);
      if (activeId === id) setActiveId(next.length ? next[0].id : null);
      setProjectsOpen(false);
      refreshList();
      notify('Project deleted.', 'success');
    } catch (error) {
      notify(error.message, 'error');
    }
  };

  const requestFiles = (enhance) => {
    enhanceRef.current = Boolean(enhance);
    fileInputRef.current && fileInputRef.current.click();
  };

  const handleFiles = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length || !activeProject) return;
    setBusy(true);
    const sources = [];
    for (const file of files) {
      try {
        if (localMode) {
          const parsed = await parseLocalFile(file);
          sources.push({ ...parsed.source, tree: null });
        } else {
          const data = await api.parse(file, enhanceRef.current);
          sources.push({ ...data.mindmap.sources[0], tree: data.mindmap.root });
        }
      } catch (error) {
        notify(`${file.name}: ${error.message}`, 'error');
      }
    }
    if (localMode && enhanceRef.current) {
      notify('AI structuring needs a server; documents were structured offline.', 'warning');
    }
    if (sources.length) {
      editAndSave((project) => ({
        ...project,
        sources: [...(project.sources || []), ...sources],
        activeSourceIds: [...(project.activeSourceIds || []), ...sources.map((source) => source.id)],
      }));
      notify(`${sources.length} document${sources.length === 1 ? '' : 's'} added to the project.`, 'success');
    }
    setBusy(false);
  };

  const toggleSource = (id) => {
    const selected = activeProject.activeSourceIds || [];
    editAndSave((project) => ({
      ...project,
      activeSourceIds: selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id],
    }));
  };

  const removeSource = (id) => {
    const source = (activeProject.sources || []).find((item) => item.id === id);
    const fileId = source && localFileId(source);
    if (fileId) deleteFileLocal(fileId).catch(() => {});
    editAndSave((project) => ({
      ...project,
      sources: (project.sources || []).filter((source) => source.id !== id),
      activeSourceIds: (project.activeSourceIds || []).filter((item) => item !== id),
    }));
    notify('Document removed. Regenerate the map to update it.', 'success');
  };

  const generate = () => {
    if (!activeProject) return;
    setGenerating(true);
    const built = buildProjectMap(activeProject);
    commit((project) => ({ ...project, ...built, hiddenNodeIds: [], view: 'canvas' }));
    setSelectedId(null);
    setMatches(new Set());
    setSearch('');
    setZoomSignal({ type: 'reset', stamp: Date.now() });
    notify(`Canvas and graph generated from ${(activeProject.activeSourceIds || []).length} documents.`, 'success');
    setGenerating(false);
  };

  const hidden = useMemo(
    () => (activeProject && activeProject.root ? expandHidden(activeProject.root, activeProject.hiddenNodeIds || []) : new Set()),
    [activeProject],
  );

  const hiddenNodes = useMemo(() => {
    if (!activeProject || !activeProject.root) return [];
    return collectNodes(activeProject.root)
      .filter((node) => (activeProject.hiddenNodeIds || []).includes(node.id))
      .map((node) => ({ id: node.id, label: node.label }));
  }, [activeProject]);

  const hideNode = (id) => {
    commit((project) => ({ ...project, hiddenNodeIds: [...new Set([...(project.hiddenNodeIds || []), id])] }));
    setSelectedId(null);
    notify('Node and its children hidden. Restore it from the Hidden nodes list.', 'success');
  };

  const restoreNode = (id) => {
    commit((project) => ({ ...project, hiddenNodeIds: (project.hiddenNodeIds || []).filter((item) => item !== id) }));
  };

  const disconnectNode = (id) => {
    commit((project) => ({ ...project, edges: (project.edges || []).filter((edge) => edge.from !== id && edge.to !== id) }));
    notify('Connections removed. Drag a handle to reconnect the card.', 'success');
  };

  const linkedCount = (id) =>
    activeProject ? (activeProject.edges || []).filter((edge) => edge.from === id || edge.to === id).length : 0;

  const selectedNode = useMemo(
    () => (selectedId && activeProject ? findNode(activeProject.root, selectedId) : null),
    [activeProject, selectedId],
  );

  const selectedPath = useMemo(
    () => (selectedId && activeProject ? pathToNode(activeProject.root, selectedId) : []),
    [activeProject, selectedId],
  );

  const selectedSource = useMemo(() => {
    if (!selectedNode || !selectedNode.source || !activeProject) return null;
    return (activeProject.sources || []).find((source) => source.id === selectedNode.source.sourceId) || null;
  }, [activeProject, selectedNode]);

  const backlinks = useMemo(() => {
    if (!selectedNode || !activeProject || !activeProject.root) return [];
    const all = collectNodes(activeProject.root);
    const found = [];
    (activeProject.edges || []).forEach((edge) => {
      if (edge.from !== selectedNode.id && edge.to !== selectedNode.id) return;
      const otherId = edge.from === selectedNode.id ? edge.to : edge.from;
      const other = all.find((node) => node.id === otherId);
      if (other) found.push({ id: other.id, label: other.label, reason: edge.from === selectedNode.id ? 'links to' : 'linked from' });
    });
    const ref = selectedNode.source;
    if (ref) {
      all.forEach((node) => {
        if (node.id !== selectedNode.id && node.source && node.source.sourceId === ref.sourceId && node.source.blockIndex === ref.blockIndex && !found.some((item) => item.id === node.id)) {
          found.push({ id: node.id, label: node.label, reason: 'same block' });
        }
      });
    }
    all.forEach((node) => {
      if (node.id !== selectedNode.id && node.label === selectedNode.label && !found.some((item) => item.id === node.id)) {
        found.push({ id: node.id, label: node.label, reason: 'same concept' });
      }
    });
    return found.slice(0, 20);
  }, [activeProject, selectedNode]);

  const addTag = (tag) => {
    if (!selectedNode) return;
    const tags = selectedNode.tags || [];
    if (!tags.includes(tag)) {
      commit((project) => ({
        ...project,
        root: updateNodeInTree(project.root, selectedNode.id, { tags: [...tags, tag] }),
      }));
    }
  };

  const removeTag = (tag) => {
    if (!selectedNode) return;
    commit((project) => ({
      ...project,
      root: updateNodeInTree(project.root, selectedNode.id, { tags: (selectedNode.tags || []).filter((item) => item !== tag) }),
    }));
  };

  const videoNode = useMemo(
    () => (videoNodeId && activeProject ? findNode(activeProject.root, videoNodeId) : null),
    [activeProject, videoNodeId],
  );

  const readerNode = useMemo(
    () => (readerNodeId && activeProject ? findNode(activeProject.root, readerNodeId) : null),
    [activeProject, readerNodeId],
  );

  const readerSource = useMemo(() => {
    if (!readerNode || !readerNode.source || !activeProject) return null;
    return (activeProject.sources || []).find((source) => source.id === readerNode.source.sourceId) || null;
  }, [activeProject, readerNode]);

  const addCardFromSelection = (text, blockIndex) => {
    if (!activeProject || !readerSource) return;
    const id = `n_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const block = (readerSource.blocks || []).find((item) => item.index === blockIndex) || {};
    const parent = collectNodes(activeProject.root).find(
      (node) => node.kind === 'document' && node.source && node.source.sourceId === readerSource.id,
    );
    const anchor = parent || activeProject.root;
    const node = {
      id,
      label: String(text).replace(/\s+/g, ' ').slice(0, 80),
      kind: 'paragraph',
      children: [],
      source: {
        sourceId: readerSource.id,
        blockIndex,
        page: block.page || null,
        excerpt: String(block.text || text).slice(0, 320),
        quote: String(text).slice(0, 140),
      },
      note: '',
      tags: [],
      color: 4,
      x: Math.round((anchor.x || 0) + 300),
      y: Math.round((anchor.y || 0) + 40),
      width: 230,
      height: 108,
    };
    commit((project) => ({
      ...project,
      root: { ...project.root, children: [...(project.root.children || []), node] },
      edges: [...(project.edges || []), { id: `e_${anchor.id}-${id}`, from: anchor.id, to: id }],
    }));
    setSelectedId(id);
    notify('Card created from your selection and linked to the source.', 'success');
  };

  const handleSearch = (value) => {
    setSearch(value);
    const query = value.trim().toLowerCase();
    if (!query || !activeProject || !activeProject.root) {
      setMatches(new Set());
      return;
    }
    const found = new Set();
    walk(activeProject.root, (node) => {
      if (`${node.label || ''} ${node.note || ''}`.toLowerCase().includes(query)) found.add(node.id);
    });
    setMatches(found);
    if (found.size) setZoomSignal({ type: 'node', id: found.values().next().value, stamp: Date.now() });
  };

  const updateNode = (id, patch) => {
    updateActive((project) => ({ ...project, root: updateNodeInTree(project.root, id, patch) }));
  };

  const saveNodeNote = (id, note) => {
    updateNode(id, { note });
    clearTimeout(noteSaveTimerRef.current);
    noteSaveTimerRef.current = setTimeout(() => {
      const project = projectsRef.current.find((item) => item.id === activeId);
      if (project) saveActive(project);
    }, 500);
  };

  const addNode = (x, y) => {
    const id = `n_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const node = {
      id,
      label: 'New idea',
      kind: 'idea',
      children: [],
      source: null,
      x,
      y,
      width: 230,
      height: 108,
      color: 0,
      note: '',
      tags: [],
    };
    commit((project) => ({ ...project, root: { ...project.root, children: [...(project.root.children || []), node] } }));
    setSelectedId(id);
    setZoomSignal({ type: 'node', id, stamp: Date.now() });
  };

  const deleteNode = (id) => {
    if (!activeProject || id === activeProject.root.id) {
      notify('The root card cannot be deleted.', 'warning');
      return;
    }
    commit((project) => ({
      ...project,
      root: removeNodeFromTree(project.root, id),
      edges: (project.edges || []).filter((edge) => edge.from !== id && edge.to !== id),
    }));
    setSelectedId(null);
  };

  const addEdge = (from, to) => {
    if ((activeProject.edges || []).some((edge) => edge.from === from && edge.to === to)) return;
    const id = `e_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    commit((project) => ({ ...project, edges: [...(project.edges || []), { id, from, to }] }));
    notify('Cards connected.', 'success');
  };

  const deleteEdge = (id) => {
    commit((project) => ({ ...project, edges: (project.edges || []).filter((edge) => edge.id !== id) }));
  };

  const autoArrange = () => {
    if (!activeProject || !activeProject.root) return;
    const laid = layoutTree(activeProject.root, new Set(), { horizontalGap: 300, verticalGap: 125 });
    const positions = new Map(laid.nodes.map((item) => [item.id, { x: item.x, y: item.y }]));
    commit((project) => ({
      ...project,
      root: mapTree(project.root, (node) => positions.get(node.id) || { x: node.x, y: node.y }),
    }));
    setZoomSignal({ type: 'fit', stamp: Date.now() });
  };

  const changeView = (next) => {
    editAndSave((project) => ({ ...project, view: next }));
    setZoomSignal({ type: 'reset', stamp: Date.now() });
  };

  const handleSave = () => {
    if (!activeProject) return;
    saveActive(activeProject);
    notify('Project saved.', 'success');
  };

  const mapForExport = activeProject ? { ...activeProject, title: activeProject.name } : null;

  const exportMindmap = () => {
    if (!mapForExport) return;
    downloadBlob(new Blob([JSON.stringify(mapForExport, null, 2)], { type: 'application/json' }), `${fileBase(activeProject.name)}.mindmap`);
    notify('Exported .mindmap file.', 'success');
  };

  const exportCanvas = () => {
    if (!mapForExport) return;
    downloadBlob(new Blob([JSON.stringify(buildCanvas(mapForExport), null, 2)], { type: 'application/json' }), `${fileBase(activeProject.name)}.canvas`);
    notify('Exported Obsidian Canvas file.', 'success');
  };

  const exportBundle = async () => {
    if (!mapForExport) return;
    try {
      const blob = await buildObsidianBundle(mapForExport);
      downloadBlob(blob, `${fileBase(activeProject.name)}-obsidian.zip`);
      notify('Exported Obsidian bundle (canvas + notes).', 'success');
    } catch (error) {
      notify(error.message, 'error');
    }
  };

  const exportPngFile = async () => {
    if (!mapForExport) return;
    try {
      const blob = await exportMapPng(mapForExport, theme);
      downloadBlob(blob, `${fileBase(activeProject.name)}-map.png`);
      setExportOpen(false);
      notify('Map exported as PNG.', 'success');
    } catch (error) {
      notify(error.message, 'error');
    }
  };

  const exportPdfFile = async () => {
    if (!mapForExport) return;
    try {
      const pdf = await exportMapPdf(mapForExport, theme);
      pdf.save(`${fileBase(activeProject.name)}-map.pdf`);
      setExportOpen(false);
      notify('Map exported as PDF.', 'success');
    } catch (error) {
      notify(error.message, 'error');
    }
  };

  const exportTextBundle = async () => {
    if (!mapForExport) return;
    try {
      const blob = await buildNotionBundle(mapForExport);
      downloadBlob(blob, `${fileBase(activeProject.name)}-notes.zip`);
      setExportOpen(false);
      notify('Markdown / Logseq / Notion bundle exported.', 'success');
    } catch (error) {
      notify(error.message, 'error');
    }
  };

  const exportProjectBundle = async () => {
    if (!activeProject) return;
    try {
      const blob = await buildProjectBundle(activeProject, getFileLocal);
      downloadBlob(blob, `${fileBase(activeProject.name)}-project.zip`);
      setExportOpen(false);
      notify('Project bundle exported (map + original files).', 'success');
    } catch (error) {
      notify(error.message, 'error');
    }
  };

  const handleImport = async (event) => {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      let parsed;
      let bundledFiles = new Map();
      if (file.name.toLowerCase().endsWith('.zip')) {
        const bundle = await readProjectBundle(file);
        parsed = bundle.project;
        bundledFiles = bundle.files;
      } else {
        parsed = JSON.parse(await file.text());
      }
      if (!parsed || !parsed.root || !Array.isArray(parsed.root.children)) {
        throw new Error('This file is not a valid .mindmap or project bundle.');
      }
      const name = parsed.name || parsed.title || file.name.replace(/\.(mindmap|zip)$/, '') || 'Imported project';
      const now = new Date().toISOString();
      let project = {
        ...parsed,
        name,
        createdAt: parsed.createdAt || now,
        updatedAt: now,
        sources: parsed.sources || [],
        activeSourceIds: (parsed.sources || []).map((source) => source.id),
        hiddenNodeIds: parsed.hiddenNodeIds || [],
        edges: parsed.edges || [],
        view: 'canvas',
      };

      for (const source of project.sources) {
        const blob = bundledFiles.get(source.name);
        if (!blob) continue;
        const existing = String(source.storedPath || '').match(/^local:\/\/(.+)$/);
        const fileId = existing ? existing[1] : `src_import_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
        source.storedPath = `local://${fileId}`;
        source.localFile = true;
        try { await saveFileLocal(fileId, blob, source.name); } catch { /* storage may be unavailable */ }
      }

      if (localMode) {
        project.id = `local_${Date.now().toString(36)}`;
        try { await saveProjectLocal(project); } catch { /* ignore */ }
      } else {
        const created = await api.createProject(name);
        project.id = created.project.id;
        const saved = await api.saveProject(project);
        project = saved.project;
      }
      setProjects((current) => [...current, project]);
      setActiveId(project.id);
      refreshList();
      notify('Imported as a new project.', 'success');
    } catch (error) {
      notify(error.message || 'Could not import that file.', 'error');
    }
  };

  const downloadSourceFile = async (source) => {
    const fileId = localFileId(source);
    if (fileId) {
      try {
        const record = await getFileLocal(fileId);
        if (record && record.blob) {
          downloadBlob(record.blob, record.name || source.name || 'document');
          return;
        }
      } catch {
        // Fall through to the server URL.
      }
    }
    if (!localMode && source && source.storedPath) {
      window.open(api.sourceFileUrl(source.id), '_blank', 'noopener');
    } else {
      notify('Original file is not available in this project.', 'warning');
    }
  };

  const loadDemo = async () => {
    let offline = localMode;
    let data;
    try {
      data = offline ? localDemoMindmap() : await api.demo();
    } catch {
      offline = true;
      data = localDemoMindmap();
    }

    const now = new Date().toISOString();
    const base = {
      id: `local_${Date.now().toString(36)}`,
      name: 'Study demo — Aurora launch',
      createdAt: now,
      updatedAt: now,
    };
    let created = { project: base };
    if (!offline) {
      try {
        created = await api.createProject(base.name);
      } catch {
        offline = true;
      }
    }

    const source = { ...data.mindmap.sources[0], tree: data.mindmap.root };
    const temp = { ...created.project, sources: [source], activeSourceIds: [source.id] };
    const built = buildProjectMap(temp);
    const project = { ...temp, ...built, hiddenNodeIds: [], view: 'canvas' };

    if (offline) {
      try { await saveProjectLocal(project); } catch { /* storage may be unavailable */ }
    } else {
      try {
        const saved = await api.saveProject(project);
        project.id = saved.project.id;
      } catch {
        offline = true;
        try { await saveProjectLocal(project); } catch { /* ignore */ }
      }
    }

    setProjects((current) => [...current, project]);
    setActiveId(project.id);
    refreshList();
    notify(
      offline
        ? 'Demo saved on this device. Export it to move it elsewhere.'
        : 'Demo project created in a new tab.',
      offline ? 'warning' : 'success',
    );
  };

  const saveFilter = (name, filter) => {
    commit((project) => ({
      ...project,
      savedFilters: [...(project.savedFilters || []), { id: `f_${Date.now().toString(36)}`, name, filter }],
    }));
  };

  const deleteSavedFilter = (id) => {
    commit((project) => ({ ...project, savedFilters: (project.savedFilters || []).filter((item) => item.id !== id) }));
  };

  useEffect(() => {
    const onKeyDown = (event) => {
      const modifier = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      const typing = ['INPUT', 'TEXTAREA'].includes(event.target && event.target.tagName);

      if (modifier && key === 'k') {
        event.preventDefault();
        setPaletteOpen((value) => !value);
        return;
      }
      if (typing) return;
      if (modifier && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (modifier && key === 'y') {
        event.preventDefault();
        redo();
      } else if (modifier && key === 's') {
        event.preventDefault();
        handleSave();
      } else if (event.key === 'Escape') {
        setPaletteOpen(false);
        setFiltersOpen(false);
        setHistoryOpen(false);
        setExportOpen(false);
        setVideoNodeId(null);
        setReaderNodeId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [redo, undo, handleSave]);

  const navigateToNode = (projectId, nodeId) => {
    if (activeId !== projectId && projects.some((project) => project.id === projectId)) setActiveId(projectId);
    setGlobalOpen(false);
    setSelectedId(nodeId);
    setZoomSignal({ type: 'node', id: nodeId, stamp: Date.now() });
  };

  const mergeProjects = async (sourceId, targetId) => {
    const source = projects.find((project) => project.id === sourceId);
    const target = projects.find((project) => project.id === targetId);
    if (!source || !target || sourceId === targetId) return;
    try {
      const base = {
        ...target,
        sources: [...(target.sources || []), ...(source.sources || [])],
        activeSourceIds: [...(target.activeSourceIds || []), ...(source.activeSourceIds || [])],
      };
      const built = buildProjectMap(base);
      const merged = { ...base, ...built, hiddenNodeIds: [], view: 'canvas' };
      const saved = await api.saveProject(merged);
      await api.deleteProject(sourceId);
      setProjects((current) => current
        .filter((project) => project.id !== sourceId)
        .map((project) => (project.id === targetId ? saved.project : project)));
      if (activeId === sourceId) setActiveId(targetId);
      setGlobalOpen(false);
      refreshList();
      notify(`Merged “${source.name}” into “${target.name}”.`, 'success');
    } catch (error) {
      notify(error.message || 'Could not merge projects.', 'error');
    }
  };

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // Ignore storage failures.
    }
  };

  const commands = [
    { label: 'New project', icon: '+', hint: 'Create a project', action: () => setCreateOpen(true) },
    { label: 'Add documents', icon: '⇪', hint: 'To the active project', action: () => activeProject && requestFiles(false) },
    { label: 'Generate map', icon: '⚡', hint: 'From selected files', action: generate },
    { label: 'Save project', icon: '💾', hint: 'Ctrl+S', action: handleSave },
    { label: 'Switch to Canvas', icon: '▦', action: () => activeProject && changeView('canvas') },
    { label: 'Switch to Graph', icon: '◉', action: () => activeProject && changeView('graph') },
    { label: 'Open source reader', icon: '📄', action: () => selectedNode && setReaderNodeId(selectedNode.id) },
    { label: 'Find videos for selected node', icon: '▶', action: () => selectedNode && setVideoNodeId(selectedNode.id) },
    { label: 'Hide selected node', icon: '⊘', action: () => selectedNode && hideNode(selectedNode.id) },
    { label: 'Undo', icon: '↶', hint: 'Ctrl+Z', action: undo },
    { label: 'Redo', icon: '↷', hint: 'Ctrl+Shift+Z', action: redo },
    { label: 'Open filters', icon: '⛃', action: () => setFiltersOpen(true) },
    { label: 'Open version history', icon: '◷', action: () => setHistoryOpen(true) },
    { label: 'Export Obsidian Canvas', icon: '↗', action: exportCanvas },
    { label: 'Export Obsidian bundle', icon: '↗', action: exportBundle },
    { label: 'Export map PNG', icon: '↗', action: exportPngFile },
    { label: 'Export map PDF', icon: '↗', action: exportPdfFile },
    { label: 'Export notes bundle', icon: '↗', action: exportTextBundle },
    { label: 'Toggle theme', icon: '☀', action: toggleTheme },
    { label: 'Open all projects', icon: '▤', action: () => { refreshList(); setProjectsOpen(true); } },
    { label: 'Open global graph', icon: '◉', hint: 'Across all projects', action: () => setGlobalOpen(true) },
  ];

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark">◈</span>
          <div>
            <strong>NodeMap</strong>
            <small>Project-based mind maps with a path back to the source</small>
          </div>
        </div>

        {localMode && <span className="local-badge" title="Saved only on this device">LOCAL</span>}

        <div className="header-actions">
          <button type="button" className="header-button" onClick={() => { refreshList(); setProjectsOpen(true); }}>Projects</button>
          <button type="button" className="header-button" onClick={() => setGlobalOpen(true)}>Global graph</button>
          <button type="button" className="header-button" onClick={loadDemo}>Demo</button>
          <span className="header-divider" />
          <button type="button" className="header-button" onClick={handleSave} disabled={!activeProject}>Save</button>
          <button type="button" className="header-button" title="Undo (Ctrl+Z)" onClick={undo} disabled={!activeProject}>↶</button>
          <button type="button" className="header-button" title="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={!activeProject}>↷</button>
          <button type="button" className="header-button" title="Version history" onClick={() => setHistoryOpen(true)} disabled={!activeProject}>History</button>
          <button type="button" className="header-button palette-toggle" title="Command palette (Ctrl+K)" onClick={() => setPaletteOpen(true)}>⌘K</button>
        {installEvent && (
          <button type="button" className="header-button" onClick={() => { installEvent.prompt(); setInstallEvent(null); }}>Install app</button>
        )}
          <div className="export-wrap">
            <button type="button" className="header-button export-toggle" onClick={() => setExportOpen((value) => !value)} disabled={!activeProject}>
              Export ▾
            </button>
            {exportOpen && (
              <div className="export-menu">
                <button type="button" onClick={exportCanvas}><strong>Obsidian Canvas</strong><small>.canvas — open directly in Obsidian</small></button>
                <button type="button" onClick={exportBundle}><strong>Obsidian bundle</strong><small>.zip — canvas + linked Markdown notes</small></button>
                <button type="button" onClick={exportMindmap}><strong>NodeMap file</strong><small>.mindmap — import as a new project</small></button>
                <button type="button" onClick={exportPngFile}><strong>Map image</strong><small>.png — high-resolution map picture</small></button>
                <button type="button" onClick={exportPdfFile}><strong>Map PDF</strong><small>.pdf — printable map</small></button>
                <button type="button" onClick={exportTextBundle}><strong>Notes bundle</strong><small>.zip — Markdown outline, Logseq pages, Notion table</small></button>
                <button type="button" onClick={exportProjectBundle}><strong>Project bundle</strong><small>.zip — map plus original documents</small></button>
              </div>
            )}
          </div>
          <button type="button" className="header-button" onClick={() => importRef.current && importRef.current.click()}>Import</button>
        </div>

        <button type="button" className="header-button filter-toggle" onClick={() => setFiltersOpen(true)} disabled={!activeProject || !activeProject.root}>
          ⛃ Filters{filters ? ' ●' : ''}
        </button>

        <button
          type="button"
          className="theme-button"
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          onClick={toggleTheme}
        >
          {theme === 'dark' ? '☀' : '☾'}
        </button>

        <div className="search-box">
          <span className="search-icon">⌕</span>
          <input type="search" placeholder="Find a card…" value={search} onChange={(event) => handleSearch(event.target.value)} disabled={!activeProject || !activeProject.root} />
        </div>
      </header>

      <ProjectTabs
        projects={projects}
        activeId={activeId}
        onSelect={setActiveId}
        onClose={closeTab}
        onNew={() => setCreateOpen(true)}
        onOpenSaved={() => { refreshList(); setProjectsOpen(true); }}
      />

      <main className="workspace">
        <section className={`map-region ${view === 'graph' ? 'is-graph' : ''}`}>
          {!activeProject ? (
            <div className="welcome-screen">
              <div className="welcome-card">
                <div className="placeholder-icon">◈</div>
                <h1>Welcome to NodeMap</h1>
                <p>Create a project first, add your study documents, then generate an interactive canvas and graph.</p>
                <div className="welcome-actions">
                  <button type="button" className="primary-button" onClick={() => setCreateOpen(true)}>Create your first project</button>
                  <button type="button" className="secondary-button" onClick={() => { refreshList(); setProjectsOpen(true); }}>Browse projects</button>
                </div>
              </div>
            </div>
          ) : !activeProject.root ? (
            <ProjectHome
              project={activeProject}
              onAddFiles={requestFiles}
              onToggleSource={toggleSource}
              onRemoveSource={removeSource}
              onGenerate={generate}
              onDeleteProject={() => deleteProject(activeProject.id)}
              generating={generating || busy}
              offline={localMode}
            />
          ) : (
            <>
              <div className="view-switch">
                <button type="button" className={view === 'canvas' ? 'active' : ''} onClick={() => changeView('canvas')}>▦ Canvas</button>
                <button type="button" className={view === 'graph' ? 'active' : ''} onClick={() => changeView('graph')}>◉ Graph</button>
              </div>
              {view === 'canvas' ? (
                <MindMap
                  root={activeProject.root}
                  edges={activeProject.edges || []}
                  sources={activeProject.sources || []}
                  hidden={hidden}
                  filters={filters}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  matches={matches}
                  zoomSignal={zoomSignal}
                  onNodeChange={updateNode}
                  onAddEdge={addEdge}
                  onAddNode={addNode}
                  onDeleteNode={deleteNode}
                  onDeleteEdge={deleteEdge}
                  onAutoArrange={autoArrange}
                />
              ) : (
                <GraphView
                  root={activeProject.root}
                  edges={activeProject.edges || []}
                  sources={activeProject.sources || []}
                  hidden={hidden}
                  filters={filters}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  matches={matches}
                  zoomSignal={zoomSignal}
                />
              )}
              <div className="map-status">
                <span className="status-title">{activeProject.name}</span>
                <span className="status-dot">·</span>
                <span>{collectNodes(activeProject.root).filter((node) => !hidden.has(node.id)).length} visible cards</span>
                <span className="status-dot">·</span>
                <span>{(activeProject.edges || []).length} links</span>
                {hiddenNodes.length > 0 && <span className="hidden-flag">{hiddenNodes.length} hidden</span>}
                <span className={`engine-badge ${activeProject.engine === 'ai' ? 'ai' : ''}`}>
                  {activeProject.engine === 'ai' ? 'AI structured' : 'Offline structured'}
                </span>
              </div>
            </>
          )}
        </section>

        {readerNode && readerSource && (
          <SourceReader
            source={readerSource}
            sourceRef={readerNode.source}
            onClose={() => setReaderNodeId(null)}
            onAddCard={addCardFromSelection}
            offline={localMode}
          />
        )}

        <Inspector
          node={selectedNode}
          path={selectedPath}
          source={selectedSource}
          onClose={() => setSelectedId(null)}
          onFindVideos={(node) => setVideoNodeId(node.id)}
          onOpenSource={(node) => setReaderNodeId(node.id)}
          onDownloadFile={downloadSourceFile}
          hidden={hidden}
          hiddenNodes={hiddenNodes}
          onRestore={restoreNode}
          onHide={hideNode}
          onDisconnect={disconnectNode}
          linkedCount={selectedId ? linkedCount(selectedId) : 0}
          backlinks={backlinks}
          onNavigate={(id) => { setSelectedId(id); setZoomSignal({ type: 'node', id, stamp: Date.now() }); }}
          onAddTag={addTag}
          onRemoveTag={removeTag}
        />
      </main>

      <HistoryDialog
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        history={activeId ? (historyRef.current[activeId] || loadHistory(activeId)) : { past: [], future: [] }}
        onRestore={restoreVersion}
      />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} commands={commands} />
      {globalOpen && (
        <GlobalGraph
          projects={projects}
          onClose={() => setGlobalOpen(false)}
          onNavigate={navigateToNode}
          onMerge={mergeProjects}
        />
      )}
      <FiltersDialog
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        sources={activeProject ? activeProject.sources || [] : []}
        filters={filters}
        savedFilters={activeProject ? activeProject.savedFilters || [] : []}
        onApply={setFilters}
        onSave={saveFilter}
        onDeleteSaved={deleteSavedFilter}
      />
      <CreateProjectDialog open={createOpen} onClose={() => setCreateOpen(false)} onCreate={createProject} busy={busy} />
      <ProjectsDialog
        open={projectsOpen}
        onClose={() => setProjectsOpen(false)}
        projects={projectList}
        onOpen={(id) => { openProject(id); setProjectsOpen(false); }}
        onDelete={deleteProject}
      />

      <input ref={fileInputRef} type="file" accept=".txt,.md,.markdown,.text,.doc,.docx,.pdf" multiple hidden onChange={handleFiles} />
      <input ref={importRef} type="file" accept=".mindmap,.json,.zip" hidden onChange={handleImport} />

      {videoNode && (
        <VideoPanel
          node={videoNode}
          onClose={() => setVideoNodeId(null)}
          onSaveNote={saveNodeNote}
          offline={localMode}
        />
      )}

      {toast && <div className={`toast toast-${toast.type}`}>{toast.message}</div>}
    </div>
  );
}
