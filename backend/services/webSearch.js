/**
 * webSearch.js — Free web search using DuckDuckGo (no API key required)
 *
 * Strategy:
 *  1. Call DuckDuckGo Lite HTML search → extract result URLs
 *  2. Filter to non-DDG, non-social URLs
 *  3. Return top N URLs for the caller to learn from (via learnFromUrl)
 *
 * Also exports searchAndLearn() — full pipeline: search → fetch → extract → store.
 */

const { learnFromUrl } = require('./urlLearner');

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; SmartWriteAI/1.0; +https://smartwrite.ai)',
  'Accept': 'text/html,application/xhtml+xml',
  'Accept-Language': 'en-US,en;q=0.9',
};

// ── DDG link extraction ───────────────────────────────────────────
const SKIP_DOMAINS = [
  'duckduckgo.com', 'google.com', 'bing.com', 'yahoo.com',
  'facebook.com', 'twitter.com', 'x.com', 'instagram.com',
  'youtube.com', 'tiktok.com', 'reddit.com', 'pinterest.com',
  'linkedin.com', 'amazon.com',
];

function isUsableUrl(url) {
  try {
    const u = new URL(url);
    if (!['http:', 'https:'].includes(u.protocol)) return false;
    return !SKIP_DOMAINS.some(d => u.hostname.includes(d));
  } catch { return false; }
}

async function searchDDG(query, maxResults = 6) {
  const encoded = encodeURIComponent(query);
  const urls = [];

  // Try DuckDuckGo API for instant answers first (fast, no scraping)
  try {
    const apiUrl = `https://api.duckduckgo.com/?q=${encoded}&format=json&no_html=1&skip_disambig=1&t=smartwrite`;
    const ctrl   = new AbortController();
    const t      = setTimeout(() => ctrl.abort(), 8000);
    const res    = await fetch(apiUrl, { signal: ctrl.signal, headers: HEADERS });
    clearTimeout(t);
    if (res.ok) {
      const data = await res.json();
      if (data.AbstractURL && isUsableUrl(data.AbstractURL)) urls.push(data.AbstractURL);
      for (const topic of (data.RelatedTopics || []).slice(0, 10)) {
        const u = topic.FirstURL || topic.Result?.match(/href="([^"]+)"/)?.[1];
        if (u && isUsableUrl(u)) urls.push(u);
        if (urls.length >= maxResults) break;
      }
    }
  } catch { /* fall through to HTML scrape */ }

  // Fallback: scrape DuckDuckGo Lite HTML
  if (urls.length < 3) {
    try {
      const liteUrl = `https://lite.duckduckgo.com/lite/?q=${encoded}`;
      const ctrl    = new AbortController();
      const t       = setTimeout(() => ctrl.abort(), 10000);
      const res     = await fetch(liteUrl, { signal: ctrl.signal, headers: HEADERS });
      clearTimeout(t);
      if (res.ok) {
        const html  = await res.text();
        const links = [...html.matchAll(/href="(https?:\/\/[^"]+)"/g)].map(m => m[1]);
        for (const link of links) {
          if (isUsableUrl(link) && !urls.includes(link)) urls.push(link);
          if (urls.length >= maxResults) break;
        }
      }
    } catch { /* ignore */ }
  }

  return [...new Set(urls)].slice(0, maxResults);
}

// ── Full search + learn pipeline ──────────────────────────────────
async function searchAndLearn({ query, sourceType = 'product', maxResults = 4 }) {
  if (!query?.trim()) throw new Error('query is required');

  const urls = await searchDDG(query, maxResults + 2); // fetch a few extra for failures
  if (!urls.length) throw new Error(`No search results found for: "${query}"`);

  const learned = [];
  const failed  = [];

  for (const url of urls.slice(0, maxResults)) {
    try {
      const result = await learnFromUrl({ url, hintType: sourceType });
      learned.push(result);
    } catch (e) {
      failed.push({ url, error: e.message });
    }
  }

  return { query, urls_found: urls.length, learned, failed };
}

module.exports = { searchDDG, searchAndLearn };
