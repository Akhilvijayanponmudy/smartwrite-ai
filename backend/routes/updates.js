/**
 * updates.js — Bulk Update Campaigns
 *
 * Flow:
 *   Admin describes a feature change
 *   → POST /api/updates (create campaign)
 *   → GET  /api/updates/:id/scan (fetch all WP posts, check each with AI)
 *   → GET  /api/updates/:id  (see all affected posts + proposed rewrites)
 *   → POST /api/updates/:id/posts/:postId/approve  (approve one post's update)
 *   → POST /api/updates/:id/approve-all            (approve + publish all)
 *   → POST /api/updates/:id/posts/:postId/publish  (push one post to WP)
 */

const express = require('express');
const router  = express.Router();
const db      = require('../database');
const wp      = require('../services/wordpress');
const { updateContent, checkPostAffected } = require('../services/openai');

// ── List campaigns ────────────────────────────
router.get('/', (req, res) => {
  const campaigns = db.getUpdateCampaigns().map(c => {
    const { affected_posts, ...rest } = c;
    return {
      ...rest,
      affected_count:  affected_posts.filter(p => p.status !== 'rejected').length,
      pending_count:   affected_posts.filter(p => p.status === 'pending').length,
      published_count: affected_posts.filter(p => p.status === 'published').length,
    };
  });
  res.json({ campaigns });
});

// ── Single campaign (with full affected_posts) ─
router.get('/:id', (req, res) => {
  const c = db.getUpdateCampaignById(req.params.id);
  if (!c) return res.status(404).json({ error: 'Campaign not found' });
  res.json(c);
});

// ── Create campaign + async scan ──────────────
router.post('/', async (req, res) => {
  const { feature_changes, title } = req.body;
  if (!feature_changes) return res.status(400).json({ error: 'feature_changes is required' });

  const cfg = db.getProductConfig();
  if (!cfg.wp_connected || !cfg.wp_url)
    return res.status(400).json({ error: 'WordPress is not connected. Configure it first.' });

  const campaign = db.createUpdateCampaign({
    title: title || `Update campaign — ${new Date().toLocaleDateString()}`,
    feature_changes,
  });

  // Respond immediately, then scan in background
  res.status(201).json({ ...campaign, message: 'Campaign created. Scanning WordPress posts in background…' });

  // Background scan (async, don't await in request)
  runScan(campaign.id, feature_changes).catch(err => {
    console.error('[scan error]', err);
    db.updateCampaign(campaign.id, { status: 'error', error: err.message });
  });
});

// ── Manual re-scan ────────────────────────────
router.post('/:id/scan', async (req, res) => {
  const c = db.getUpdateCampaignById(req.params.id);
  if (!c) return res.status(404).json({ error: 'Campaign not found' });
  res.json({ message: 'Re-scanning…' });
  runScan(c.id, c.feature_changes).catch(console.error);
});

// ── Approve a single post's update ────────────
router.post('/:id/posts/:postIdx/approve', (req, res) => {
  const c = db.getUpdateCampaignById(req.params.id);
  if (!c) return res.status(404).json({ error: 'Campaign not found' });
  const idx = Number(req.params.postIdx);
  if (!c.affected_posts[idx]) return res.status(404).json({ error: 'Post not found in campaign' });
  c.affected_posts[idx].status = 'approved';
  db.updateCampaign(c.id, { affected_posts: c.affected_posts });
  res.json({ message: 'Approved', post: c.affected_posts[idx] });
});

// ── Reject a single post's update ─────────────
router.post('/:id/posts/:postIdx/reject', (req, res) => {
  const c = db.getUpdateCampaignById(req.params.id);
  if (!c) return res.status(404).json({ error: 'Campaign not found' });
  const idx = Number(req.params.postIdx);
  if (!c.affected_posts[idx]) return res.status(404).json({ error: 'Post not found in campaign' });
  c.affected_posts[idx].status = 'rejected';
  db.updateCampaign(c.id, { affected_posts: c.affected_posts });
  res.json({ message: 'Rejected' });
});

// ── Publish single post update to WP ──────────
router.post('/:id/posts/:postIdx/publish', async (req, res) => {
  const c = db.getUpdateCampaignById(req.params.id);
  if (!c) return res.status(404).json({ error: 'Campaign not found' });
  const idx = Number(req.params.postIdx);
  const post = c.affected_posts[idx];
  if (!post) return res.status(404).json({ error: 'Post not found in campaign' });
  if (post.status !== 'approved') return res.status(400).json({ error: 'Post must be approved first' });

  try {
    await wp.updatePost(post.wp_post_id, { content: post.updated_content });
    c.affected_posts[idx].status = 'published';
    db.updateCampaign(c.id, { affected_posts: c.affected_posts });
    checkCampaignComplete(c.id);
    res.json({ message: `Post "${post.wp_post_title}" updated on WordPress` });
  } catch (err) {
    res.status(500).json({ error: 'WordPress update failed', detail: err.message });
  }
});

// ── Approve ALL + publish ALL ─────────────────
router.post('/:id/approve-all', async (req, res) => {
  const c = db.getUpdateCampaignById(req.params.id);
  if (!c) return res.status(404).json({ error: 'Campaign not found' });

  const pending = c.affected_posts.filter(p => p.status === 'pending');
  res.json({ message: `Approving and publishing ${pending.length} posts…` });

  // Approve all pending
  c.affected_posts = c.affected_posts.map(p => p.status === 'pending' ? { ...p, status: 'approved' } : p);
  db.updateCampaign(c.id, { affected_posts: c.affected_posts });

  // Publish all approved sequentially (to avoid WP rate limits)
  for (let i = 0; i < c.affected_posts.length; i++) {
    const post = c.affected_posts[i];
    if (post.status !== 'approved') continue;
    try {
      await wp.updatePost(post.wp_post_id, { content: post.updated_content });
      c.affected_posts[i].status = 'published';
      db.updateCampaign(c.id, { affected_posts: c.affected_posts });
    } catch (err) {
      console.error(`[publish post ${post.wp_post_id}]`, err.message);
    }
  }
  checkCampaignComplete(c.id);
});

// ─────────────────────────────────────────────
// Internal: run the full scan for a campaign
// ─────────────────────────────────────────────
async function runScan(campaignId, featureChanges) {
  db.updateCampaign(campaignId, { status: 'scanning' });

  // Fetch all WP posts
  const posts = await wp.fetchAllPosts();
  db.updateCampaign(campaignId, { total_posts: posts.length });

  const affectedPosts = [];

  for (const post of posts) {
    // Quick AI check: is this post affected?
    const { affected, reason } = await checkPostAffected({
      postTitle:    post.title,
      postContent:  post.content,
      featureChanges,
    });
    if (!affected) continue;

    // Full update: generate the rewrite
    const result = await updateContent({
      existingContent: post.content,
      featureChanges,
      productName: db.getProductConfig().name || 'Product',
    });

    affectedPosts.push({
      wp_post_id:       post.id,
      wp_post_title:    post.title,
      wp_post_url:      post.url,
      check_reason:     reason,
      original_content: post.content,
      updated_content:  result.updated_content,
      outdated_sections: result.outdated_sections || [],
      changes_summary:  result.changes_summary || '',
      status:           'pending', // pending → approved → published
    });

    // Save progress incrementally
    db.updateCampaign(campaignId, { affected_posts: affectedPosts });
  }

  db.updateCampaign(campaignId, {
    status:         affectedPosts.length ? 'pending_review' : 'completed',
    affected_posts: affectedPosts,
    total_posts:    posts.length,
  });
}

function checkCampaignComplete(campaignId) {
  const c = db.getUpdateCampaignById(campaignId);
  if (!c) return;
  const allDone = c.affected_posts.every(p => ['published', 'rejected'].includes(p.status));
  if (allDone) db.updateCampaign(campaignId, { status: 'completed' });
}

module.exports = router;
