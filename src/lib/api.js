async function request(url, options = {}) {
  const response = await fetch(url, options);
  const isJson = (response.headers.get('content-type') || '').includes('application/json');
  const payload = isJson ? await response.json() : await response.text();
  if (!response.ok) {
    throw new Error((payload && payload.error) || `Request failed (${response.status})`);
  }
  return payload;
}

export const api = {
  status: () => request('/api/status'),

  parse(file, enhance) {
    const form = new FormData();
    form.append('file', file);
    form.append('enhance', enhance ? 'true' : 'false');
    return request('/api/parse', { method: 'POST', body: form });
  },

  demo: () => request('/api/demo', { method: 'POST' }),

  listProjects: () => request('/api/projects'),

  createProject: (name) =>
    request('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    }),

  getProject: (id) => request(`/api/projects/${encodeURIComponent(id)}`),

  saveProject: (project) =>
    request(`/api/projects/${encodeURIComponent(project.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project }),
    }),

  deleteProject: (id) => request(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  searchVideos: (query) =>
    request('/api/videos/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    }),

  listMaps: () => request('/api/maps'),

  saveMap: (mindmap) =>
    request('/api/maps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mindmap }),
    }),

  getMap: (id) => request(`/api/maps/${encodeURIComponent(id)}`),

  deleteMap: (id) => request(`/api/maps/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  sourceViewUrl: (sourceId, ref) => {
    const params = new URLSearchParams();
    if (ref) {
      if (ref.blockIndex != null && ref.blockIndex !== '') params.set('block', String(ref.blockIndex));
      if (ref.page != null) params.set('page', String(ref.page));
      if (ref.quote) params.set('quote', ref.quote);
    }
    const query = params.toString();
    return `/api/sources/${encodeURIComponent(sourceId)}/view${query ? `?${query}` : ''}`;
  },

  sourceFileUrl: (sourceId) => `/api/sources/${encodeURIComponent(sourceId)}/file`,
};
