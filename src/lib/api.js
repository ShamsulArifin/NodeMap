const API_BASE = String(import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

function apiUrl(path) {
  return `${API_BASE}${path}`;
}

async function request(url, options = {}) {
  let response;
  try {
    response = await fetch(url, options);
  } catch (error) {
    throw new Error(`Could not reach the NodeMap API (${API_BASE || 'same origin'}). Check that the backend is running and VITE_API_URL is set correctly.`);
  }
  const isJson = (response.headers.get('content-type') || '').includes('application/json');
  const payload = isJson ? await response.json() : await response.text();
  if (!response.ok) {
    if (response.status === 404 && !API_BASE) {
      throw new Error('This static deployment has no /api backend. Set VITE_API_URL to a running NodeMap server, or use the desktop app.');
    }
    throw new Error((payload && payload.error) || `Request failed (${response.status})`);
  }
  return payload;
}

export const api = {
  status: () => request(apiUrl('/api/status')),

  parse(file, enhance) {
    const form = new FormData();
    form.append('file', file);
    form.append('enhance', enhance ? 'true' : 'false');
    return request(apiUrl('/api/parse'), { method: 'POST', body: form });
  },

  demo: () => request(apiUrl('/api/demo'), { method: 'POST' }),

  listProjects: () => request(apiUrl('/api/projects')),

  createProject: (name) =>
    request(apiUrl('/api/projects'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    }),

  getProject: (id) => request(apiUrl(`/api/projects/${encodeURIComponent(id)}`)),

  saveProject: (project) =>
    request(apiUrl(`/api/projects/${encodeURIComponent(project.id)}`), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project }),
    }),

  deleteProject: (id) => request(apiUrl(`/api/projects/${encodeURIComponent(id)}`), { method: 'DELETE' }),

  searchVideos: (query) =>
    request(apiUrl('/api/videos/search'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    }),

  listMaps: () => request(apiUrl('/api/maps')),

  saveMap: (mindmap) =>
    request(apiUrl('/api/maps'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mindmap }),
    }),

  getMap: (id) => request(apiUrl(`/api/maps/${encodeURIComponent(id)}`)),

  deleteMap: (id) => request(apiUrl(`/api/maps/${encodeURIComponent(id)}`), { method: 'DELETE' }),

  sourceViewUrl: (sourceId, ref) => {
    const params = new URLSearchParams();
    if (ref) {
      if (ref.blockIndex != null && ref.blockIndex !== '') params.set('block', String(ref.blockIndex));
      if (ref.page != null) params.set('page', String(ref.page));
      if (ref.quote) params.set('quote', ref.quote);
    }
    const query = params.toString();
    return apiUrl(`/api/sources/${encodeURIComponent(sourceId)}/view${query ? `?${query}` : ''}`);
  },

  sourceFileUrl: (sourceId) => apiUrl(`/api/sources/${encodeURIComponent(sourceId)}/file`),
};
