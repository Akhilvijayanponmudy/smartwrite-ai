const express = require('express');
const router  = express.Router();
const db      = require('../database');
const wp      = require('../services/wordpress');
const { analyzeWordPressStyle } = require('../services/styleAnalyzer');
const { syncFAQsFromWordPress, syncKnowledgeFromWordPress } = require('../services/wpSync');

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

module.exports = router;
