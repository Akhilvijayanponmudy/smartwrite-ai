const express = require('express');
const router  = express.Router();
const db      = require('../database');
const wp      = require('../services/wordpress');
const { analyzeWordPressStyle } = require('../services/styleAnalyzer');
const { syncFAQsFromWordPress, syncKnowledgeFromWordPress } = require('../services/wpSync');
const { skillUpWriter }         = require('../services/writerAnalyzer');

// POST /api/wordpress/connect  — save credentials + test connection
router.post('/connect', async (req, res) => {
  const { wp_url, wp_username, wp_app_password } = req.body;
  if (!wp_url || !wp_username || !wp_app_password)
    return res.status(400).json({ error: 'wp_url, wp_username, and wp_app_password are required' });

  try {
    const config = { wp_url, wp_username, wp_app_password };
    const info   = await wp.testConnection(config);
    db.setProductConfig({ wp_url, wp_username, wp_app_password, wp_connected: true });
    res.json({ connected: true, ...info });
  } catch (err) {
    db.setProductConfig({ wp_connected: false });
    res.status(400).json({ error: err.message });
  }
});

// GET /api/wordpress/status  — check current connection
router.get('/status', async (req, res) => {
  const cfg = db.getProductConfig();
  if (!cfg.wp_url || !cfg.wp_username || !cfg.wp_app_password)
    return res.json({ connected: false, reason: 'Credentials not configured' });
  try {
    const info = await wp.testConnection(cfg);
    res.json({ connected: true, ...info, wp_url: cfg.wp_url });
  } catch (err) {
    res.json({ connected: false, reason: err.message });
  }
});

// GET /api/wordpress/posts  — list WP posts
router.get('/posts', async (req, res) => {
  try {
    const { perPage = 20, page = 1 } = req.query;
    const posts = await wp.fetchPosts({ perPage: Number(perPage), page: Number(page) });
    res.json({ posts, total: posts.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/wordpress/analyze-style  — fetch posts + extract style profile with AI
router.post('/analyze-style', async (req, res) => {
  try {
    const profile = await analyzeWordPressStyle();
    res.json({ success: true, profile });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/wordpress/style-profile  — get current saved style profile
router.get('/style-profile', (req, res) => {
  res.json(db.getStyleProfile());
});

// POST /api/wordpress/sync-faqs  — read WP posts → extract real FAQs → replace FAQ table
router.post('/sync-faqs', async (req, res) => {
  try {
    const result = await syncFAQsFromWordPress();
    res.json({ success: true, ...result, message: `Imported ${result.imported} real FAQs from ${result.posts_scanned} WordPress posts` });
  } catch (err) {
    console.error('[sync-faqs]', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/wordpress/categories  — list all WP categories
// Returns [{id, name, slug, count, parent}]
// Front-end uses this to populate the category picker when creating/editing drafts.
router.get('/categories', async (req, res) => {
  const cfg = db.getProductConfig();
  if (!cfg.wp_connected || !cfg.wp_url)
    return res.status(400).json({ error: 'WordPress is not connected' });
  try {
    const categories = await wp.getCategories();
    res.json({ categories });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/wordpress/sync-knowledge  — read WP posts → extract KB entries → replace KB table
router.post('/sync-knowledge', async (req, res) => {
  try {
    const result = await syncKnowledgeFromWordPress();
    res.json({ success: true, ...result, message: `Imported ${result.imported} knowledge entries from ${result.posts_scanned} WordPress posts` });
  } catch (err) {
    console.error('[sync-knowledge]', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/wordpress/authors  — list all WP registered authors
router.get('/authors', async (req, res) => {
  const cfg = db.getProductConfig();
  if (!cfg.wp_connected || !cfg.wp_url)
    return res.status(400).json({ error: 'WordPress is not connected' });
  try {
    const authors = await wp.fetchAuthors();
    res.json({ authors });
  } catch(err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/wordpress/import-authors
// Fetches all WP authors, creates writer profiles, auto-runs skill-up from their posts
router.post('/import-authors', async (req, res) => {
  const cfg = db.getProductConfig();
  if (!cfg.wp_connected || !cfg.wp_url)
    return res.status(400).json({ error: 'WordPress is not connected' });

  try {
    const wpAuthors = await wp.fetchAuthors();
    if (!wpAuthors.length) return res.json({ imported: 0, writers: [], message: 'No authors found on this WordPress site' });

    const results = [];

    for (const author of wpAuthors) {
      // Skip if a writer with this wp_user_id already exists
      const existing = db.getWriters().find(w => w.wp_user_id === author.wp_user_id);
      if (existing) {
        results.push({ ...existing, skipped: true, reason: 'Already imported' });
        continue;
      }

      // Fetch this author's published posts to use as training URLs
      let blogUrls = [];
      try {
        const posts  = await wp.fetchAuthorPosts(author.wp_user_id, 10);
        blogUrls     = posts.map(p => p.url).filter(Boolean);
      } catch(e) {
        console.warn(`[import-authors] Could not fetch posts for ${author.name}:`, e.message);
      }

      // Create writer profile
      const writer = db.createWriter({
        name:         author.name,
        bio:          author.bio || `WordPress author — ${cfg.wp_url}`,
        avatar_color: ['brand', 'purple', 'emerald', 'orange', 'rose', 'sky'][results.length % 6],
        blog_urls:    blogUrls,
        wp_user_id:   author.wp_user_id,
        wp_author_slug: author.slug,
      });

      // Auto skill-up if they have posts
      if (blogUrls.length >= 1) {
        db.updateWriter(writer.id, { skill_up_status: 'learning' });
        try {
          const result = await skillUpWriter({ ...writer, blog_urls: blogUrls });
          db.updateWriter(writer.id, {
            style_profile:   result.style_profile,
            skill_up_status: 'ready',
            skill_up_at:     new Date().toISOString(),
            posts_analyzed:  result.posts_analyzed,
          });
          results.push({ ...db.getWriterById(writer.id), imported: true });
        } catch(e) {
          db.updateWriter(writer.id, { skill_up_status: 'error', skill_up_error: e.message });
          results.push({ ...db.getWriterById(writer.id), imported: true, skill_up_error: e.message });
        }
      } else {
        results.push({ ...writer, imported: true, note: 'No posts found — skill-up skipped' });
      }
    }

    const imported = results.filter(r => r.imported).length;
    res.json({ success: true, imported, total: wpAuthors.length, writers: results });
  } catch(err) {
    console.error('[import-authors]', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
