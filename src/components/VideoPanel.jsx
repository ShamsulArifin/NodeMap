import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';

function safeVideoId(value) {
  return /^[A-Za-z0-9_-]{11}$/.test(String(value || '')) ? String(value) : null;
}

function extractVideoId(value) {
  const text = String(value || '').trim();
  const match = text.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/);
  return safeVideoId(match ? match[1] : text);
}

export default function VideoPanel({ node, onClose, onSaveNote, offline }) {
  const initialQuery = `${node.label || 'Concept'} explained`.trim().slice(0, 140);
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);
  const [focusMode, setFocusMode] = useState(false);
  const [source, setSource] = useState(null);
  const [pasteId, setPasteId] = useState('');

  const runSearch = useCallback(async (text) => {
    const clean = String(text || '').trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.searchVideos(clean);
      setResults(data.results || []);
      setSource(data.source || null);
      setSelected((data.results || [])[0] || null);
      if (data.warning) setError(data.warning);
    } catch (searchError) {
      setResults([]);
      setError(searchError.message || 'Could not search YouTube.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (offline) {
      setLoading(false);
      setError('Video search needs a backend. Paste a YouTube link below to watch it here.');
      return;
    }
    runSearch(initialQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const playerId = selected && safeVideoId(selected.videoId);

  return (
    <div className="modal-backdrop video-backdrop" onMouseDown={onClose}>
      <div className="video-panel" onMouseDown={(event) => event.stopPropagation()}>
        <header className="video-header">
          <div>
            <span className="eyebrow">Learn this concept</span>
            <h2>{node.label || 'Concept'}</h2>
            <p>Videos matched to this node — played right here so you stay in your study space.</p>
          </div>
          <button type="button" className="icon-button" title="Close" onClick={onClose}>×</button>
        </header>

        {offline ? (
          <form
            className="video-search"
            onSubmit={(event) => {
              event.preventDefault();
              const id = extractVideoId(pasteId);
              if (id) setSelected({ videoId: id, title: 'Pasted video' });
              else setError('Enter a valid YouTube link or 11-character video ID.');
            }}
          >
            <input
              value={pasteId}
              onChange={(event) => setPasteId(event.target.value)}
              placeholder="Paste a YouTube link or video ID…"
            />
            <button type="submit" className="primary-button">Play here</button>
            <a
              className="secondary-button video-search-link"
              href={`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Search on YouTube ↗
            </a>
            <button
              type="button"
              className={`secondary-button ${focusMode ? 'focus-active' : ''}`}
              onClick={() => setFocusMode((value) => !value)}
              title="Hide the results list and focus on the video"
            >
              {focusMode ? 'Exit focus' : 'Focus mode'}
            </button>
          </form>
        ) : (
          <form
            className="video-search"
            onSubmit={(event) => { event.preventDefault(); runSearch(query); }}
          >
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search YouTube for a topic…"
            />
            <button type="submit" className="primary-button" disabled={loading}>{loading ? 'Searching…' : 'Search'}</button>
            <button
              type="button"
              className={`secondary-button ${focusMode ? 'focus-active' : ''}`}
              onClick={() => setFocusMode((value) => !value)}
              title="Hide the results list and focus on the video"
            >
              {focusMode ? 'Exit focus' : 'Focus mode'}
            </button>
          </form>
        )}

        {error && <div className="video-error">{error}</div>}

        <div className={`video-body ${focusMode ? 'is-focused' : ''}`}>
          {!focusMode && (
            <div className="video-results">
              <div className="video-results-label">
                {loading ? 'Searching…' : `${results.length} videos`}
                {source === 'public' && <span className="source-pill">public results</span>}
              </div>
              {!loading && !results.length && <p className="video-empty">No videos found. Try a different search.</p>}
              {results.map((video) => {
                const id = safeVideoId(video.videoId);
                if (!id) return null;
                const active = selected && selected.videoId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    className={`video-result ${active ? 'active' : ''}`}
                    onClick={() => setSelected(video)}
                  >
                    {video.thumbnail && <img src={video.thumbnail} alt="" loading="lazy" />}
                    <span className="video-result-info">
                      <strong>{video.title}</strong>
                      <small>{[video.channel, video.duration, video.views].filter(Boolean).join(' · ')}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="video-main">
            <div className="player-wrap">
              {playerId ? (
                <iframe
                  key={playerId}
                  title={`Video: ${selected.title || playerId}`}
                  src={`https://www.youtube-nocookie.com/embed/${playerId}?autoplay=1&rel=0&modestbranding=1&playsinline=1&iv_load_policy=3`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <div className="player-empty">
                  {loading ? 'Finding videos…' : 'Pick a video from the results to watch it here.'}
                </div>
              )}
            </div>
            {playerId && (
              <a
                className="video-external"
                href={`https://www.youtube.com/watch?v=${playerId}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open on YouTube ↗
              </a>
            )}

            <div className="video-notes">
              <label htmlFor="video-note">Study notes for this concept</label>
              <textarea
                id="video-note"
                value={node.note || ''}
                placeholder="Write down what you learn — this is saved to the card."
                onChange={(event) => onSaveNote(node.id, event.target.value)}
              />
              <small>Saved automatically to the card and included in Obsidian exports.</small>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
