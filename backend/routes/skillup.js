/**
 * skillup.js — Skill Up: learn from URLs
 *
 * POST   /api/skillup/learn       fetch a URL, extract knowledge with GPT-4o, store it
 * GET    /api/skillup/sources     list all learned URL sources
 * GET    /api/skillup/sources/:id single source (with full raw_text)
 * DELETE /api/skillup/sources/:id remove a source
 * GET    /api/skillup/context     preview the combined RAG context text injected into prompts
 */

const express = require('express');
const router  = express.Router();
const db      = require('../database');
const { learnFromUrl }    = require('../services/urlLearner');
const { crawlSite }       = require('../services/siteCrawler');
const { searchAndLearn }  = require('../services/webSearch');

// ── Learn from a URL ─────────────────────────────────
router.post('/learn', async (req, res) => {
  const { url, label, source_type } = req.body;
  if (!url) return res.status(400).json({ error: 'url is required' });

  // Check for duplicate
  const existing = db.getUrlSources().find(s => s.url === url || s.url === (url.replace(/\/$/, '')));
  if (existing) return res.status(409).json({ error: 'This URL has already been learned', existing });

  try {
    const extracted = await learnFromUrl({ url, label, hintType: source_type });
    const source = db.createUrlSource({
      url:         extracted.url,
      label:       extracted.label,
      source_type: extracted.source_type,
      title:       extracted.title,
      summary:     extracted.summary,
      style_notes: extracted.style_notes,
      key_content: extracted.key_content,
      raw_text:    extracted.raw_text,
    });
    res.status(201).json({ source, message: `Learned from "${extracted.title}"` });
  } catch (err) {
    console.error('[skillup/learn]', err);
    res.status(500).json({ error: 'URL learning failed', detail: err.message });
  }
});

// ── List all sources ──────────────────────────────────
router.get('/sources', (_req, res) => {
  // Don't send raw_text in list view (bandwidth)
  const sources = db.getUrlSources().map(({ raw_text, ...s }) => s);
  res.json({ sources, total: sources.length });
});

// ── Single source ──────────────────────────────────────
router.get('/sources/:id', (req, res) => {
  const source = db.getUrlSourceById(req.params.id);
  if (!source) return res.status(404).json({ error: 'Source not found' });
  res.json(source);
});

// ── Delete source ──────────────────────────────────────
router.delete('/sources/:id', (req, res) => {
  if (!db.deleteUrlSource(req.params.id)) return res.status(404).json({ error: 'Source not found' });
  res.json({ message: 'Source removed from Skill Up library' });
});

// ── Preview combined RAG context ───────────────────────
router.get('/context', (_req, res) => {
  const context = db.fetchUrlSourcesContext();
  const sources = db.getUrlSources().length;
  res.json({ sources_count: sources, context_preview: context.slice(0, 1000) + (context.length > 1000 ? '…' : ''), total_chars: context.length });
});

// ── Crawl an entire website (sitemap + link discovery) ──────────
// POST /api/skillup/crawl-site
// body: { url, source_type, max_pages }
// Discovers all blog/docs URLs, learns from each one, bulk-stores in url_sources
router.post('/crawl-site', async (req, res) => {
  const { url, source_type = 'blog', max_pages = 30 } = req.body;
  if (!url) return res.status(400).json({ error: 'url is required' });

  try {
    const result = await crawlSite({ url, sourceType: source_type, maxPages: max_pages });

    // Store all successfully learned pages in url_sources
    const stored = [];
    for (const src of result.sources) {
      // Skip duplicates
      const alreadyExists = db.getUrlSources().find(s => s.url === src.url);
      if (alreadyExists) continue;
      const entry = db.createUrlSource({
        url:         src.url,
        label:       src.label || src.title || src.url,
        source_type: src.source_type || source_type,
        title:       src.title,
        summary:     src.summary,
        style_notes: src.style_notes,
        key_content: src.key_content,
        raw_text:    src.raw_text,
      });
      stored.push(entry);
    }

    res.json({
      success:    true,
      base_url:   result.base_url,
      discovered: result.discovered,
      learned:    result.learned,
      stored:     stored.length,
      skipped:    result.learned - stored.length,  // duplicates
      failed:     result.failed,
      failed_urls: result.failed_urls,
      message:    `Crawled ${result.discovered} pages — learned ${stored.length} new, skipped ${result.learned - stored.length} duplicates, ${result.failed} failed`,
    });
  } catch (err) {
    console.error('[crawl-site]', err);
    res.status(500).json({ error: err.message });
  }
});

// ── Web search + learn (fill knowledge gap) ─────────────────────
// POST /api/skillup/web-search
// body: { query, source_type, max_results }
router.post('/web-search', async (req, res) => {
  const { query, source_type = 'product', max_results = 4 } = req.body;
  if (!query?.trim()) return res.status(400).json({ error: 'query is required' });

  try {
    const result = await searchAndLearn({ query, sourceType: source_type, maxResults: Number(max_results) || 4 });

    // Store learned sources, skip duplicates
    const stored = [];
    for (const src of result.learned) {
      const exists = db.getUrlSources().find(s => s.url === src.url);
      if (exists) continue;
      const entry = db.createUrlSource({
        url: src.url, label: src.label || src.title || src.url,
        source_type: src.source_type || source_type,
        title: src.title, summary: src.summary,
        style_notes: src.style_notes, key_content: src.key_content, raw_text: src.raw_text,
      });
      stored.push(entry);
    }

    res.json({
      success: true, query,
      urls_found: result.urls_found,
      learned: result.learned.length,
      stored: stored.length,
      failed: result.failed.length,
      failed_urls: result.failed,
      message: `Found ${result.urls_found} results — learned ${stored.length} new sources for "${query}"`,
    });
  } catch (err) {
    console.error('[web-search]', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
