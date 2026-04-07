/**
 * siteCrawler.js — Crawl an external website and bulk-learn all blog/doc pages
 *
 * Strategy (in order of preference):
 *  1. Fetch /sitemap.xml  → parse all <loc> URLs
 *  2. Fetch /sitemap_index.xml → follow child sitemaps
 *  3. Fetch /robots.txt → find Sitemap: directive
 *  4. Fallback: fetch the base URL + /blog and /docs and extract <a href> links
 *
 * After discovery, filter to content pages (blog/docs/article/guide/tutorial),
 * de-duplicate, cap at maxPages, then call learnFromUrl() on each in batches.
 */

const { learnFromUrl } = require('./urlLearner');

// ── Fetch with timeout helper ────────────────────────────────────
async function safeFetch(url, timeoutMs = 12000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'SmartWriteAI-Crawler/1.0 (content intelligence bot)' },
    });
    clearTimeout(t);
    return res;
  } catch (e) {
    clearTimeout(t);
    throw e;
  }
}

// ── Normalise base URL ───────────────────────────────────────────
function normaliseBase(url) {
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  const u = new URL(url);
  return u.origin; // e.g. https://example.com
}

// ── Extract <loc> values from sitemap XML ────────────────────────
function parseLocFromSitemap(xml) {
  const matches = [...xml.matchAll(/<loc>\s*(https?:\/\/[^\s<]+)\s*<\/loc>/gi)];
  return matches.map(m => m[1].trim());
}

// ── Extract child sitemap URLs from sitemap index ────────────────
function parseSitemapIndex(xml) {
  // <sitemap><loc>…</loc></sitemap>
  const matches = [...xml.matchAll(/<sitemap>[\s\S]*?<loc>\s*(https?:\/\/[^\s<]+)\s*<\/loc>[\s\S]*?<\/sitemap>/gi)];
  return matches.map(m => m[1].trim());
}

// ── Extract <a href> links from HTML ────────────────────────────
function extractLinks(html, baseOrigin) {
  const matches = [...html.matchAll(/href=["']([^"'#?]+)["']/gi)];
  const links = new Set();
  for (const m of matches) {
    let href = m[1].trim();
    if (!href || href.startsWith('mailto:') || href.startsWith('tel:')) continue;
    // Resolve relative URLs
    try {
      const abs = new URL(href, baseOrigin).href;
      if (abs.startsWith(baseOrigin)) links.add(abs);
    } catch { /* skip invalid URLs */ }
  }
  return [...links];
}

// ── URL looks like a content page (blog / docs / article / etc.) ─
const CONTENT_PATTERNS = [
  /\/blog\//i, /\/post\//i, /\/article\//i, /\/articles\//i,
  /\/news\//i, /\/docs\//i, /\/documentation\//i, /\/guide\//i,
  /\/guides\//i, /\/tutorial\//i, /\/tutorials\//i, /\/help\//i,
  /\/knowledge\//i, /\/learn\//i, /\/resources\//i, /\/insights\//i,
  /\/case-stud/i, /\/whitepaper/i, /\/changelog/i,
  // WordPress-style: ?p= or /YYYY/MM/
  /\/\d{4}\/\d{2}\//,
];

const EXCLUDE_PATTERNS = [
  /\/wp-admin\//i, /\/wp-login/i, /\/wp-json\//i,
  /\/feed\//i, /\/tag\//i, /\/tags\//i,
  /\/author\//i, /\/page\/\d+/i, /\/category\//i,
  /\.(jpg|jpeg|png|gif|svg|pdf|zip|xml|css|js)$/i,
  /\/cart\//i, /\/checkout\//i, /\/account\//i, /\/login\//i,
  /\/register\//i, /\/search\//i, /\?/,
];

function isContentUrl(url) {
  if (EXCLUDE_PATTERNS.some(p => p.test(url))) return false;
  return CONTENT_PATTERNS.some(p => p.test(url));
}

// ── Discover all content URLs from a site ───────────────────────
async function discoverUrls(baseUrl, maxDiscover = 100) {
  const origin = normaliseBase(baseUrl);
  const discovered = new Set();

  // 1. Try robots.txt for Sitemap: directive
  let sitemapUrls = [`${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`];
  try {
    const robotsRes = await safeFetch(`${origin}/robots.txt`);
    if (robotsRes.ok) {
      const robotsTxt = await robotsRes.text();
      const robotsSitemaps = [...robotsTxt.matchAll(/^Sitemap:\s*(https?:\/\/.+)$/gim)].map(m => m[1].trim());
      if (robotsSitemaps.length) sitemapUrls = [...robotsSitemaps, ...sitemapUrls];
    }
  } catch { /* ignore */ }

  // 2. Try sitemaps
  for (const sitemapUrl of sitemapUrls) {
    if (discovered.size >= maxDiscover) break;
    try {
      const res = await safeFetch(sitemapUrl);
      if (!res.ok) continue;
      const xml = await res.text();

      // Sitemap index → recurse into child sitemaps
      if (xml.includes('<sitemapindex') || xml.includes('<sitemap>')) {
        const childUrls = parseSitemapIndex(xml);
        for (const childUrl of childUrls.slice(0, 8)) {
          try {
            const childRes = await safeFetch(childUrl);
            if (childRes.ok) {
              const childXml = await childRes.text();
              parseLocFromSitemap(childXml).forEach(u => {
                if (u.startsWith(origin)) discovered.add(u);
              });
            }
          } catch { /* ignore individual failures */ }
          if (discovered.size >= maxDiscover) break;
        }
      } else {
        // Regular sitemap
        parseLocFromSitemap(xml).forEach(u => {
          if (u.startsWith(origin)) discovered.add(u);
        });
      }
      if (discovered.size > 0) break; // Got URLs from sitemap — done
    } catch { /* try next */ }
  }

  // 3. Fallback: scrape homepage + /blog + /docs for <a href> links
  if (discovered.size === 0) {
    const seedUrls = [origin, `${origin}/blog`, `${origin}/docs`, `${origin}/documentation`, `${origin}/articles`];
    for (const seed of seedUrls) {
      try {
        const res = await safeFetch(seed);
        if (!res.ok) continue;
        const html = await res.text();
        extractLinks(html, origin).forEach(u => discovered.add(u));
      } catch { /* ignore */ }
    }
  }

  // 4. Filter to content pages only
  const contentUrls = [...discovered].filter(isContentUrl).slice(0, maxDiscover);

  // If sitemap had all pages but none matched content patterns, relax filter
  // (some sites don't use /blog/ in paths — use all same-origin non-excluded URLs)
  if (contentUrls.length === 0 && discovered.size > 0) {
    return [...discovered]
      .filter(u => !EXCLUDE_PATTERNS.some(p => p.test(u)))
      .filter(u => u !== origin && u !== origin + '/')
      .slice(0, maxDiscover);
  }

  return contentUrls;
}

// ── Batch learn with concurrency control ────────────────────────
async function batchLearn(urls, sourceType, onProgress) {
  const BATCH = 3; // 3 concurrent fetches at a time (polite crawling)
  const results = { learned: [], failed: [] };

  for (let i = 0; i < urls.length; i += BATCH) {
    const batch = urls.slice(i, i + BATCH);
    const settled = await Promise.allSettled(
      batch.map(url => learnFromUrl({ url, hintType: sourceType }))
    );
    for (let j = 0; j < settled.length; j++) {
      const s = settled[j];
      if (s.status === 'fulfilled') {
        results.learned.push({ url: batch[j], data: s.value });
      } else {
        results.failed.push({ url: batch[j], error: s.reason?.message || 'Unknown error' });
      }
      if (onProgress) onProgress({ done: results.learned.length + results.failed.length, total: urls.length });
    }
    // Small delay between batches to be a polite crawler
    if (i + BATCH < urls.length) await new Promise(r => setTimeout(r, 500));
  }
  return results;
}

// ── Main export ──────────────────────────────────────────────────
/**
 * crawlSite({ url, sourceType, maxPages })
 * Returns { discovered, learned, failed, sources }
 */
async function crawlSite({ url, sourceType = 'blog', maxPages = 30 }) {
  if (!url) throw new Error('url is required');
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;

  const MAX = Math.min(Number(maxPages) || 30, 60); // hard cap at 60

  // Discover content URLs
  const contentUrls = await discoverUrls(url, MAX);
  if (!contentUrls.length) throw new Error(`No blog or documentation pages found on ${url}. Try adding the site to Skill Up as a single URL instead.`);

  // Learn from each URL
  const { learned, failed } = await batchLearn(contentUrls, sourceType, null);

  return {
    base_url:   url,
    discovered: contentUrls.length,
    learned:    learned.length,
    failed:     failed.length,
    failed_urls: failed.map(f => ({ url: f.url, error: f.error })),
    sources:    learned.map(l => l.data),
  };
}

module.exports = { crawlSite, discoverUrls };
