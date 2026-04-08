/**
 * drafts.js — Content Pipeline: draft → pending_review → approved → published
 *
 * POST   /api/drafts              create draft (AI generates content)
 * GET    /api/drafts              list all drafts (filter by status, type)
 * GET    /api/drafts/:id          single draft
 * PATCH  /api/drafts/:id          edit content or notes
 * POST   /api/drafts/:id/approve  approve → marks status approved
 * POST   /api/drafts/:id/reject   reject → marks status rejected
 * POST   /api/drafts/:id/publish  publish approved draft to WordPress
 * DELETE /api/drafts/:id          delete
 */

const express = require('express');
const router  = express.Router();
const { v4: uuidv4 } = require('uuid');
const db      = require('../database');
// Valid statuses in the 2-layer pipeline:
// pending_review → verified → approved → published | rejected
const { generateContent, generateBlogImage, extractKnowledgeFromArticle, correctContent, addContentSection } = require('../services/openai');
const wp      = require('../services/wordpress');
const { learnFromUrl } = require('../services/urlLearner');

// ── List drafts ────────────────────────────────
router.get('/', (req, res) => {
  const { status, content_type } = req.query;
  const drafts = db.getDrafts({ status, content_type });
  // Don't send full content in list view
  res.json({ drafts: drafts.map(({ content, ...d }) => ({ ...d, content_preview: content?.slice(0, 200) + '…' })) });
});

// ── Single draft ───────────────────────────────
router.get('/:id', (req, res) => {
  const draft = db.getDraftById(req.params.id);
  if (!draft) return res.status(404).json({ error: 'Draft not found' });
  res.json(draft);
});

// ── Create draft (AI generates + saves for review) ──
router.post('/', async (req, res) => {
  const {
    productName, features: incomingFeatures, targetAudience: incomingAudience, contentType = 'blog',
    tone, keywords = [], featureContext = '', extraMeta = {},
    category = '', writer_id = null,
  } = req.body;

  if (!productName) return res.status(400).json({ error: 'productName is required' });
  const features = contentType === 'landing_page'
    ? ((incomingFeatures && String(incomingFeatures).trim()) || extraMeta?.topicOfferGoal || productName)
    : incomingFeatures;
  const targetAudience = contentType === 'landing_page'
    ? ((incomingAudience && String(incomingAudience).trim()) || 'Website owners and teams')
    : incomingAudience;

  // documentation: featureDescription is optional — featureName is enough
  const strictValidation = contentType !== 'landing_page' && contentType !== 'documentation';
  if (strictValidation && (!features || !targetAudience)) {
    return res.status(400).json({ error: 'features and targetAudience are required' });
  }

  try {
    const content = await generateContent({ productName, features, targetAudience, contentType, keywords, tone, featureContext, extraMeta });

    // Extract title from first markdown heading
    const firstLine = content.split('\n').find(l => l.trim());
    const title = firstLine ? firstLine.replace(/^#+\s*/, '').replace(/\*+/g, '').trim() : `${productName} — ${contentType}`;

    const draft = db.createDraft({
      title, content, content_type: contentType, feature_context: featureContext,
      writer_id,
      category,
      prompt_meta: { productName, features, targetAudience, keywords, tone, extraMeta },
    });

    res.status(201).json(draft);
  } catch (err) {
    console.error('[draft create]', err);
    res.status(500).json({ error: 'AI generation failed', detail: err.message });
  }
});

// ── Edit draft content / notes ─────────────────
router.patch('/:id', (req, res) => {
  const draft = db.getDraftById(req.params.id);
  if (!draft) return res.status(404).json({ error: 'Draft not found' });
  if (['published'].includes(draft.status))
    return res.status(400).json({ error: 'Cannot edit a published draft' });

  const { title, content, admin_notes, category } = req.body;
  const updated = db.updateDraft(req.params.id, {
    ...(title        !== undefined && { title }),
    ...(content      !== undefined && { content }),
    ...(admin_notes  !== undefined && { admin_notes }),
    ...(category     !== undefined && { category }),
  });
  res.json(updated);
});

// ── Verify (Layer 1) ───────────────────────────
// Moves draft from pending_review → verified (corrections done, ready for final approval)
router.post('/:id/verify', (req, res) => {
  const draft = db.getDraftById(req.params.id);
  if (!draft) return res.status(404).json({ error: 'Draft not found' });
  if (!['pending_review', 'rejected'].includes(draft.status))
    return res.status(400).json({ error: `Can only verify a draft that is pending review or rejected` });

  const updated = db.updateDraft(req.params.id, {
    status: 'verified',
    verified_at: new Date().toISOString(),
    admin_notes: req.body.notes || draft.admin_notes,
  });
  res.json(updated);
});

// ── Send back to review ─────────────────────────
// Moves verified → pending_review (re-open for corrections)
router.post('/:id/request-changes', (req, res) => {
  const draft = db.getDraftById(req.params.id);
  if (!draft) return res.status(404).json({ error: 'Draft not found' });
  if (!['verified', 'approved'].includes(draft.status))
    return res.status(400).json({ error: 'Only verified or approved drafts can be sent back for review' });

  const updated = db.updateDraft(req.params.id, {
    status: 'pending_review',
    admin_notes: req.body.notes || draft.admin_notes,
  });
  res.json(updated);
});

// ── Approve (Layer 2) ──────────────────────────
// Moves verified → approved (ready to publish)
router.post('/:id/approve', (req, res) => {
  const draft = db.getDraftById(req.params.id);
  if (!draft) return res.status(404).json({ error: 'Draft not found' });
  if (!['verified', 'pending_review', 'rejected'].includes(draft.status))
    return res.status(400).json({ error: `Cannot approve a draft with status "${draft.status}"` });

  const updated = db.updateDraft(req.params.id, { status: 'approved', admin_notes: req.body.notes || draft.admin_notes });
  res.json(updated);
});

// ── Reject ─────────────────────────────────────
router.post('/:id/reject', (req, res) => {
  const draft = db.getDraftById(req.params.id);
  if (!draft) return res.status(404).json({ error: 'Draft not found' });
  if (draft.status === 'published') return res.status(400).json({ error: 'Cannot reject a published draft' });

  const updated = db.updateDraft(req.params.id, {
    status: 'rejected',
    admin_notes: req.body.notes || draft.admin_notes,
  });
  res.json(updated);
});

// ── Publish to WordPress ───────────────────────
router.post('/:id/publish', async (req, res) => {
  const draft = db.getDraftById(req.params.id);
  if (!draft) return res.status(404).json({ error: 'Draft not found' });
  if (draft.status !== 'approved')
    return res.status(400).json({ error: 'Only approved drafts can be published. Approve first.' });

  const cfg = db.getProductConfig();
  if (!cfg.wp_connected || !cfg.wp_url)
    return res.status(400).json({ error: 'WordPress is not connected. Configure it in WP & Style Setup.' });

  try {
    // Resolve category name → WordPress category ID (create if not exists)
    let categoryIds = [];
    if (draft.category?.trim()) {
      try {
        const catId = await wp.ensureCategory(draft.category.trim());
        if (catId) categoryIds = [catId];
      } catch(e) {
        console.warn('[publish] category resolve failed, publishing without category:', e.message);
      }
    }

    // Resolve writer → WP author ID
    let wpAuthorId = null;
    if (draft.content_type === 'blog' && !draft.writer_id) {
      return res.status(400).json({ error: 'Blog publish requires a selected writer profile.' });
    }
    if (draft.writer_id) {
      const writer = db.getWriterById(draft.writer_id);
      if (!writer) {
        return res.status(400).json({ error: 'Selected writer profile was not found.' });
      }
      if (!writer.wp_user_id) {
        return res.status(400).json({ error: `Writer "${writer.name}" is not mapped to a WordPress user. Sync writers from WordPress setup first.` });
      }
      wpAuthorId = writer.wp_user_id;
    }

    const { wp_post_id, wp_post_url } = await wp.publishPost({
      title:            draft.title,
      content:          draft.content,
      status:           'publish',
      excerpt:          draft.content.split('\n').filter(l => l.trim() && !l.startsWith('#')).slice(0, 2).join(' ').slice(0, 200),
      categoryIds,
      featuredImageUrl: draft.image_url || null,
      wpAuthorId,       // assigns post to writer's WP account
    });

    const updated = db.updateDraft(draft.id, {
      status: 'published', wp_post_id, wp_post_url,
      published_at: new Date().toISOString(),
    });

    // Save to content history
    db.createHistory({ id: uuidv4(), title: draft.title, content_type: draft.content_type, content: draft.content, prompt_meta: draft.prompt_meta });

    // ── Auto-learn: extract KB entry from the new article (async, non-blocking) ──
    extractKnowledgeFromArticle({ title: draft.title, content: draft.content, contentType: draft.content_type })
      .then(entry => { if (entry) db.createKnowledge(entry); })
      .catch(e => console.warn('[auto-learn KB]', e.message));

    // ── Auto Skill Up: learn from the published WP URL (async, non-blocking) ──
    if (wp_post_url) {
      learnFromUrl({ url: wp_post_url, label: draft.title, hintType: draft.content_type })
        .then(extracted => {
          db.createUrlSource({
            url: extracted.url, label: extracted.label, source_type: extracted.source_type,
            title: extracted.title, summary: extracted.summary,
            style_notes: extracted.style_notes, key_content: extracted.key_content,
            raw_text: extracted.raw_text,
          });
        })
        .catch(e => console.warn('[auto-learn URL]', e.message));
    }

    res.json({ ...updated, message: `Published to WordPress: ${wp_post_url}` });
  } catch (err) {
    console.error('[publish]', err);
    res.status(500).json({ error: 'WordPress publish failed', detail: err.message });
  }
});

// ── Generate image for a draft ─────────────────
router.post('/:id/generate-image', async (req, res) => {
  const draft = db.getDraftById(req.params.id);
  if (!draft) return res.status(404).json({ error: 'Draft not found' });

  try {
    const excerpt = draft.content?.split('\n').filter(l => l.trim() && !l.startsWith('#')).slice(0, 3).join(' ') || '';
    const result  = await generateBlogImage({
      title: draft.title,
      contentType: draft.content_type,
      productName: draft.prompt_meta?.productName,
      excerpt,
    });

    db.updateDraft(draft.id, { image_url: result.url, image_prompt: result.keywords });
    res.json({ image_url: result.url, credit: result.credit, keywords: result.keywords, source: result.source });
  } catch (err) {
    console.error('[generate-image]', err);
    res.status(500).json({ error: 'Image generation failed', detail: err.message });
  }
});

// ── Comments (review thread) ───────────────────
// POST   /api/drafts/:id/comments         add comment
// PATCH  /api/drafts/:id/comments/:cid    resolve/unresolve
// DELETE /api/drafts/:id/comments/:cid    delete
router.post('/:id/comments', (req, res) => {
  const { text } = req.body;
  if (!text?.trim()) return res.status(400).json({ error: 'text is required' });
  const comment = db.addDraftComment(req.params.id, { text });
  if (!comment) return res.status(404).json({ error: 'Draft not found' });
  res.status(201).json(comment);
});

router.patch('/:id/comments/:cid', (req, res) => {
  const { resolved } = req.body;
  const comment = db.resolveDraftComment(req.params.id, req.params.cid, resolved !== false);
  if (!comment) return res.status(404).json({ error: 'Comment not found' });
  res.json(comment);
});

router.delete('/:id/comments/:cid', (req, res) => {
  const ok = db.deleteDraftComment(req.params.id, req.params.cid);
  if (!ok) return res.status(404).json({ error: 'Comment not found' });
  res.json({ message: 'Comment deleted' });
});

// ── Insert inline images at H2 section breaks ─────────────────────
// POST /api/drafts/:id/insert-images
// Finds each H2 heading, fetches a relevant Pexels/picsum image for it,
// and inserts a Markdown image tag right after the heading line.
router.post('/:id/insert-images', async (req, res) => {
  const draft = db.getDraftById(req.params.id);
  if (!draft) return res.status(404).json({ error: 'Draft not found' });
  if (draft.status === 'published') return res.status(400).json({ error: 'Cannot edit a published draft' });

  const { generateBlogImage: genImg } = require('../services/openai');
  const lines  = (draft.content || '').split('\n');
  const result = [];
  let injected  = 0;

  for (let i = 0; i < lines.length; i++) {
    result.push(lines[i]);
    // After every H2 heading, insert an image (skip H1)
    if (/^##\s/.test(lines[i]) && !/^###/.test(lines[i])) {
      const headingText = lines[i].replace(/^##\s*/, '').trim();
      try {
        const img = await genImg({
          title: headingText,
          contentType: draft.content_type,
          productName: draft.prompt_meta?.productName,
        });
        result.push('');
        result.push(`![${headingText}](${img.url})`);
        if (img.credit) result.push(`*${img.credit}*`);
        result.push('');
        injected++;
      } catch(e) {
        console.warn('[insert-images] section image failed:', e.message);
      }
    }
  }

  if (injected === 0) return res.status(400).json({ error: 'No H2 sections found to insert images into' });

  const updated = db.updateDraft(draft.id, { content: result.join('\n') });
  res.json({ ...updated, inserted: injected, message: `Inserted ${injected} inline image${injected > 1 ? 's' : ''} at section breaks` });
});

// ── AI Correct: fix a section based on admin instruction ──────────
// POST /api/drafts/:id/ai-correct
// body: { instruction (required), selectedSection (optional H2 heading) }
router.post('/:id/ai-correct', async (req, res) => {
  const draft = db.getDraftById(req.params.id);
  if (!draft) return res.status(404).json({ error: 'Draft not found' });
  if (draft.status === 'published') return res.status(400).json({ error: 'Cannot edit a published draft' });

  const { instruction, selectedSection = '' } = req.body;
  if (!instruction?.trim()) return res.status(400).json({ error: 'instruction is required' });

  try {
    const corrected = await correctContent({ content: draft.content, instruction, selectedSection });
    const firstLine = corrected.split('\n').find(l => l.trim());
    const newTitle  = firstLine?.startsWith('#') ? firstLine.replace(/^#+\s*/, '').replace(/\*+/g, '').trim() : draft.title;
    const updated   = db.updateDraft(draft.id, { content: corrected, title: newTitle });
    res.json({ ...updated, message: 'Draft corrected by AI' });
  } catch (err) {
    console.error('[ai-correct]', err);
    res.status(500).json({ error: 'AI correction failed', detail: err.message });
  }
});

// ── Add Section: insert a new AI-written section ──────────────────
// POST /api/drafts/:id/add-section
// body: { sectionTitle (required), description (optional), insertAfter (optional H2 heading) }
router.post('/:id/add-section', async (req, res) => {
  const draft = db.getDraftById(req.params.id);
  if (!draft) return res.status(404).json({ error: 'Draft not found' });
  if (draft.status === 'published') return res.status(400).json({ error: 'Cannot edit a published draft' });

  const { sectionTitle, description = '', insertAfter = '' } = req.body;
  if (!sectionTitle?.trim()) return res.status(400).json({ error: 'sectionTitle is required' });

  try {
    const updated_content = await addContentSection({ content: draft.content, sectionTitle, description, insertAfter });
    const updated = db.updateDraft(draft.id, { content: updated_content });
    res.json({ ...updated, message: `Section "${sectionTitle}" added to draft` });
  } catch (err) {
    console.error('[add-section]', err);
    res.status(500).json({ error: 'Adding section failed', detail: err.message });
  }
});

// ── Delete ─────────────────────────────────────
router.delete('/:id', (req, res) => {
  if (!db.deleteDraft(req.params.id)) return res.status(404).json({ error: 'Draft not found' });
  res.json({ message: 'Deleted' });
});

module.exports = router;
