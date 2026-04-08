/**
 * routes/writers.js — Writer Profile Management API
 *
 * GET    /api/writers              — list all writers
 * POST   /api/writers              — create writer
 * GET    /api/writers/:id          — get single writer
 * PATCH  /api/writers/:id          — update writer (name, bio, blog_urls)
 * DELETE /api/writers/:id          — delete writer
 * POST   /api/writers/:id/skill-up — fetch blog URLs + build style profile
 */

const express = require('express');
const router  = express.Router();
const db      = require('../database');
const { skillUpWriter } = require('../services/writerAnalyzer');

// ── GET /api/writers ──────────────────────────────────────────────
router.get('/', (req, res) => {
  try {
    const writers = db.getWriters();
    res.json({ writers });
  } catch(err) {
    res.status(500).json({ error: err.message });
  }
});

// ── GET /api/writers/:id ──────────────────────────────────────────
router.get('/:id', (req, res) => {
  try {
    const writer = db.getWriterById(req.params.id);
    if (!writer) return res.status(404).json({ error: 'Writer not found' });
    res.json({ writer });
  } catch(err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/writers ─────────────────────────────────────────────
router.post('/', (req, res) => {
  try {
    const { name, bio, avatar_color, blog_urls } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: 'name is required' });
    const writer = db.createWriter({
      name:         name.trim(),
      bio:          bio?.trim() || '',
      avatar_color: avatar_color || 'brand',
      blog_urls:    Array.isArray(blog_urls) ? blog_urls.filter(u => u?.trim()) : [],
    });
    res.json({ success: true, writer });
  } catch(err) {
    res.status(500).json({ error: err.message });
  }
});

// ── PATCH /api/writers/:id ────────────────────────────────────────
router.patch('/:id', (req, res) => {
  try {
    const writer = db.getWriterById(req.params.id);
    if (!writer) return res.status(404).json({ error: 'Writer not found' });
    const { name, bio, avatar_color, blog_urls } = req.body;
    const patch = {};
    if (name      !== undefined) patch.name         = name.trim();
    if (bio       !== undefined) patch.bio          = bio.trim();
    if (avatar_color !== undefined) patch.avatar_color = avatar_color;
    if (blog_urls !== undefined) patch.blog_urls    = Array.isArray(blog_urls) ? blog_urls.filter(u => u?.trim()) : [];
    const updated = db.updateWriter(req.params.id, patch);
    res.json({ success: true, writer: updated });
  } catch(err) {
    res.status(500).json({ error: err.message });
  }
});

// ── DELETE /api/writers/:id ───────────────────────────────────────
router.delete('/:id', (req, res) => {
  try {
    const ok = db.deleteWriter(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Writer not found' });
    res.json({ success: true });
  } catch(err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/writers/:id/skill-up ───────────────────────────────
// Fetches the writer's blog URLs, analyzes writing style, saves profile
router.post('/:id/skill-up', async (req, res) => {
  const writer = db.getWriterById(req.params.id);
  if (!writer) return res.status(404).json({ error: 'Writer not found' });
  if (!writer.blog_urls?.length) {
    return res.status(400).json({ error: 'Add at least one blog URL before running Skill Up' });
  }

  // Mark as learning immediately so frontend can show progress
  db.updateWriter(req.params.id, { skill_up_status: 'learning', skill_up_error: null });

  try {
    const result = await skillUpWriter(writer);
    const updated = db.updateWriter(req.params.id, {
      style_profile:   result.style_profile,
      skill_up_status: 'ready',
      skill_up_at:     new Date().toISOString(),
      skill_up_error:  null,
      posts_analyzed:  result.posts_analyzed,
    });
    res.json({
      success: true,
      writer:  updated,
      posts_analyzed: result.posts_analyzed,
      posts_failed:   result.posts_failed,
      analyzed_urls:  result.analyzed_urls,
    });
  } catch(err) {
    console.error(`[Writers] Skill-up failed for ${writer.name}:`, err.message);
    db.updateWriter(req.params.id, {
      skill_up_status: 'error',
      skill_up_error:  err.message,
    });
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
