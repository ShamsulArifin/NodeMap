'use strict';

const cache = new Map();
const CACHE_TTL = 15 * 60 * 1000;

function normalizeText(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value.runs)) return value.runs.map((run) => run.text || '').join('');
  if (value.simpleText) return value.simpleText;
  return '';
}

function resultsFromApi(items) {
  return items
    .filter((item) => item.id && item.id.videoId)
    .map((item) => ({
      videoId: item.id.videoId,
      title: normalizeText(item.snippet && item.snippet.title),
      channel: normalizeText(item.snippet && item.snippet.channelTitle),
      description: normalizeText(item.snippet && item.snippet.description).slice(0, 240),
      thumbnail: item.snippet && item.snippet.thumbnails
        ? (item.snippet.thumbnails.medium || item.snippet.thumbnails.default || {}).url
        : null,
      published: item.snippet && item.snippet.publishTime ? item.snippet.publishTime : '',
      duration: '',
      views: '',
    }));
}

function collectRenderers(node, found) {
  if (!node || typeof node !== 'object') return;
  if (node.videoRenderer) found.push(node.videoRenderer);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach((item) => collectRenderers(item, found));
    else if (value && typeof value === 'object') collectRenderers(value, found);
  }
}

function extractInitialData(html) {
  const patterns = [
    /var ytInitialData = (\{[\s\S]*?\});<\/script>/,
    /ytInitialData"\]\s*=\s*(\{[\s\S]*?\});/,
    /var ytInitialData\s*=\s*(\{[\s\S]*?\});/,
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (!match) continue;
    try {
      return JSON.parse(match[1]);
    } catch {
      // Try the next pattern.
    }
  }
  return null;
}

function resultsFromScrape(html) {
  const data = extractInitialData(html);
  if (!data) return [];
  const renderers = [];
  collectRenderers(data, renderers);

  const seen = new Set();
  return renderers
    .filter((renderer) => renderer && renderer.videoId && !seen.has(renderer.videoId))
    .map((renderer) => {
      seen.add(renderer.videoId);
      const thumbnails = (renderer.thumbnail && renderer.thumbnail.thumbnails) || [];
      return {
        videoId: renderer.videoId,
        title: normalizeText(renderer.title),
        channel: normalizeText(renderer.ownerText || renderer.longBylineText || renderer.shortBylineText),
        description: '',
        thumbnail: thumbnails.length ? thumbnails[thumbnails.length - 1].url : null,
        published: normalizeText(renderer.publishedTimeText),
        duration: normalizeText(renderer.lengthText),
        views: normalizeText(renderer.viewCountText),
      };
    })
    .filter((video) => video.title);
}

async function searchWithApi(query, maxResults) {
  const url = new URL('https://www.googleapis.com/youtube/v3/search');
  url.searchParams.set('part', 'snippet');
  url.searchParams.set('type', 'video');
  url.searchParams.set('maxResults', String(Math.min(10, maxResults)));
  url.searchParams.set('q', query);
  url.searchParams.set('key', process.env.YOUTUBE_API_KEY);

  const response = await fetch(url.toString());
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`YouTube API ${response.status}: ${detail.slice(0, 160)}`);
  }
  const data = await response.json();
  return resultsFromApi(data.items || []);
}

async function searchWithScrape(query, maxResults) {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  if (!response.ok) throw new Error(`YouTube search returned ${response.status}`);
  const html = await response.text();
  const results = resultsFromScrape(html);
  if (!results.length) throw new Error('No videos could be read from YouTube search.');
  return results.slice(0, maxResults);
}

async function searchVideos(query, maxResults = 8) {
  const clean = String(query || '').trim();
  if (!clean) throw new Error('A search query is required.');

  const key = `${process.env.YOUTUBE_API_KEY ? 'api' : 'scrape'}:${clean.toLowerCase()}:${maxResults}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL) {
    return { ...cached.value, cached: true };
  }

  let results;
  let source;
  let warning = null;
  if (process.env.YOUTUBE_API_KEY) {
    try {
      results = await searchWithApi(clean, maxResults);
      source = 'api';
    } catch (error) {
      warning = `Official YouTube API failed (${error.message}); used public search results instead.`;
    }
  }
  if (!results) {
    results = await searchWithScrape(clean, maxResults);
    source = 'public';
  }

  const value = { results, source, warning, query: clean };
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  return value;
}

module.exports = { searchVideos };
