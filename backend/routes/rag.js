/**
 * rag.js — RAG Learning System routes
 *
 * POST /api/rag/scan-site   Crawl an entire website, extract product+doc KB entries
 * POST /api/rag/learn-url   Learn from a single URL (deep extraction → KB + url_sources)
 * GET  /api/rag/status      Current RAG stats: sources count, KB entries, breakdown
 * GET  /api/rag/sources     Paginated list of learned URL sources
 * DELETE /api/rag/sources/:id   Remove a single URL source + its KB entries
 * DELETE /api/rag/reset     Reset ALL learned RAG data (url_sources + [RAG] KB entries)
 */

const express  = require('express');
const router   = express.Router();
const db       = require('../database');
const { learnUrlForRAG, scanHomepage, getPriorityUrls, detectPageType } = require('../services/ragExtractor');
const { discoverUrls } = require('../services/siteCrawler');

// ── POST /api/rag/scan-site ───────────────────────────────────────
// Full website RAG scan: homepage → priority pages → crawled content pages
// body: { url, maxPages (default 30), includeBlog (default true), includeDocs (default true) }
router.post('/scan-site', async (req, res) => {
  try {
    const { url, maxPages = 30, includeBlog = true, includeDocs = true } = req.body;
    if (!url?.trim()) return res.status(400).json({ error: 'url is required' });

    let baseUrl = url.trim();
    if (!/^https?:\/\//i.test(baseUrl)) baseUrl = 'https://' + baseUrl;

    // Validate URL before proceeding
    let origin;
    try {
      origin = new URL(baseUrl).origin;
    } catch {
      return res.status(400).json({ error: `Invalid URL: ${baseUrl}` });
    }

    const MAX   = Math.min(Number(maxPages) || 30, 60);
    const stats = { discovered: 0, learned: 0, kb_entries: 0, failed: 0, skipped: 0, pages: [] };

    // Helper: learn one URL and record result
    async function learnOne(pageUrl, label) {
      try {
        const existing = (db.getUrlSources() || []).find(s => s.url === pageUrl);
        if (existing) { stats.skipped++; return; }
        const result = await learnUrlForRAG({ url: pageUrl, label });
        stats.learned++;
        stats.kb_entries += (result.kb_entries_saved || 0);
        stats.pages.push({ url: pageUrl, type: result.page_type, kb: result.kb_entries_saved });
      } catch(e) {
        console.warn(`[rag/scan-site] failed ${pageUrl}:`, e.message);
        stats.failed++;
        stats.pages.push({ url: pageUrl, type: 'error', error: e.message });
      }
    }

    // Step 1: Always scan homepage first (product identity)
    await learnOne(origin, 'Homepage');

    // Step 2: Scan known priority paths (about, pricing, features, docs)
    const priorityUrls = getPriorityUrls(origin);
    for (const pUrl of priorityUrls) {
      if (stats.learned + stats.skipped >= MAX) break;
      await learnOne(pUrl, null);
    }

    // Step 3: Discover and crawl content pages (blog, docs, articles)
    try {
      const contentUrls = await discoverUrls(baseUrl, MAX * 2);
      stats.discovered = contentUrls.length;

      const filtered = contentUrls.filter(u => {
        if (!includeBlog && /\/(blog|post|article|news)/i.test(u)) return false;
        if (!includeDocs && /\/(doc|guide|tutorial|help|support)/i.test(u)) return false;
        return true;
      });

      const BATCH = 3;
      for (let i = 0; i < filtered.length && (stats.learned + stats.skipped) < MAX; i += BATCH) {
        const batch = filtered.slice(i, i + BATCH);
        await Promise.allSettled(batch.map(u => learnOne(u, null)));
        if (i + BATCH < filtered.length) await new Promise(r => setTimeout(r, 600));
      }
    } catch(e) {
      console.warn('[rag/scan-site] URL discovery failed:', e.message);
      // Not fatal — homepage and priority pages may already have been learned
    }

    res.json({
      base_url: origin,
      ...stats,
      message: `Scanned ${stats.learned + stats.skipped} pages from ${origin}. Added ${stats.learned} new sources and ${stats.kb_entries} KB entries.`,
    });

  } catch(err) {
    console.error('[rag/scan-site] unexpected error:', err);
    res.status(500).json({ error: err.message || 'Scan failed unexpectedly' });
  }
});

// ── POST /api/rag/learn-url ───────────────────────────────────────
// Deep-extract a single URL into both url_sources and KB entries
router.post('/learn-url', async (req, res) => {
  try {
    const { url, label, forceType } = req.body;
    if (!url?.trim()) return res.status(400).json({ error: 'url is required' });

    let trimmed = url.trim();
    if (!/^https?:\/\//i.test(trimmed)) trimmed = 'https://' + trimmed;

    // Duplicate check
    const existing = (db.getUrlSources() || []).find(s => s.url === trimmed);
    if (existing) return res.status(409).json({ error: 'This URL has already been learned', existing });

    const result = await learnUrlForRAG({ url: trimmed, label, forceType });
    res.status(201).json({
      ...result,
      message: `Learned "${result.source_record?.title || trimmed}" — added ${result.kb_entries_saved} KB entries`,
    });
  } catch(err) {
    console.error('[rag/learn-url]', err);
    res.status(500).json({ error: err.message || 'Failed to learn URL' });
  }
});

// ── GET /api/rag/status ───────────────────────────────────────────
// Current RAG system stats
router.get('/status', (req, res) => {
  const sources   = db.getUrlSources();
  const knowledge = db.getKnowledge();
  const ragKb     = knowledge.filter(k => k.tags?.includes('rag-learned'));

  // Break down sources by type
  const byType = {};
  for (const s of sources) {
    byType[s.source_type] = (byType[s.source_type] || 0) + 1;
  }

  // Break down KB by type
  const kbByType = {};
  for (const k of ragKb) {
    kbByType[k.type] = (kbByType[k.type] || 0) + 1;
  }

  // Detect what product is known (look for a homepage source)
  const homepage = sources.find(s => s.source_type === 'homepage');
  const product  = db.getProductConfig();

  // Recent activity
  const recent = sources.slice(0, 5).map(s => ({
    id: s.id, url: s.url, title: s.title, source_type: s.source_type,
    created_at: s.created_at,
  }));

  res.json({
    total_sources:    sources.length,
    total_kb_entries: knowledge.length,
    rag_kb_entries:   ragKb.length,
    sources_by_type:  byType,
    kb_by_type:       kbByType,
    detected_product: homepage?.summary || product?.description || null,
    product_name:     homepage?.title || product?.name || null,
    recent_sources:   recent,
    is_ready:         sources.length > 0,
    setup_complete:   sources.length >= 3 && ragKb.length >= 2,
  });
});

// ── GET /api/rag/sources ──────────────────────────────────────────
// Paginated source list with optional type filter
router.get('/sources', (req, res) => {
  const { type, search, limit = 50, offset = 0 } = req.query;
  let sources = db.getUrlSources();
  if (type) sources = sources.filter(s => s.source_type === type);
  if (search) {
    const q = search.toLowerCase();
    sources = sources.filter(s =>
      s.url.toLowerCase().includes(q) ||
      (s.title || '').toLowerCase().includes(q) ||
      (s.summary || '').toLowerCase().includes(q)
    );
  }
  const total = sources.length;
  const page  = sources.slice(Number(offset), Number(offset) + Number(limit))
    .map(({ raw_text, ...s }) => s); // exclude raw_text from list

  res.json({ sources: page, total, has_more: Number(offset) + Number(limit) < total });
});

// ── DELETE /api/rag/sources/:id ───────────────────────────────────
router.delete('/sources/:id', (req, res) => {
  const source = db.getUrlSourceById(req.params.id);
  if (!source) return res.status(404).json({ error: 'Source not found' });

  db.deleteUrlSource(req.params.id);

  // Also remove KB entries that were tagged with this URL
  const knowledge = db.getKnowledge();
  const toDelete  = knowledge.filter(k => k.tags?.includes(source.url));
  for (const k of toDelete) db.deleteKnowledge(k.id);

  res.json({ message: `Deleted source + ${toDelete.length} associated KB entries` });
});

// ── DELETE /api/rag/reset ─────────────────────────────────────────
// Nuclear option: wipe all RAG-learned data (url_sources + [RAG] KB entries)
router.delete('/reset', (req, res) => {
  const sources   = db.getUrlSources();
  const knowledge = db.getKnowledge();
  const ragKb     = knowledge.filter(k => k.tags?.includes('rag-learned'));

  for (const s of sources) db.deleteUrlSource(s.id);
  for (const k of ragKb)   db.deleteKnowledge(k.id);

  res.json({
    message: `Reset complete. Removed ${sources.length} URL sources and ${ragKb.length} RAG KB entries.`,
    removed_sources: sources.length,
    removed_kb: ragKb.length,
  });
});

module.exports = router;
