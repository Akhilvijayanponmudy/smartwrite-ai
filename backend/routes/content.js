const express = require('express');
const router  = express.Router();
const { v4: uuidv4 } = require('uuid');
const db = require('../database');
const { generateContent, updateContent } = require('../services/openai');

// POST /api/content/generate
router.post('/generate', async (req, res) => {
  let { productName, features, targetAudience, contentType, keywords = [], tone, featureContext = '', extraMeta = {} } = req.body;
  if (!contentType || !productName) {
    return res.status(400).json({ error: 'Missing required fields: productName, contentType' });
  }

  const validTypes = ['blog', 'documentation', 'landing_page', 'faq_answer'];
  if (!validTypes.includes(contentType))
    return res.status(400).json({ error: `contentType must be one of: ${validTypes.join(', ')}` });

  if (contentType === 'landing_page') {
    features = (typeof features === 'string' && features.trim())
      ? features
      : (extraMeta?.topicOfferGoal || productName);
    targetAudience = (typeof targetAudience === 'string' && targetAudience.trim())
      ? targetAudience
      : 'Website owners and teams';
  } else if (!features || !targetAudience) {
    return res.status(400).json({ error: 'Missing required fields: features, targetAudience' });
  }

  try {
    const content = await generateContent({ productName, features, targetAudience, contentType, keywords, tone, featureContext, extraMeta });
    const firstLine = content.split('\n').find(l => l.trim());
    const title = firstLine ? firstLine.replace(/^#+\s*/, '').replace(/\*+/g, '').trim() : `${productName} — ${contentType}`;
    const id = uuidv4();
    const entry = db.createHistory({
      id, title, content_type: contentType, content,
      prompt_meta: { productName, features, targetAudience, keywords, tone, extraMeta },
    });
    res.json({ id, title, content_type: contentType, content, created_at: entry.created_at });
  } catch (err) {
    console.error('[generate]', err);
    res.status(500).json({ error: 'Content generation failed', detail: err.message });
  }
});

// POST /api/content/update
router.post('/update', async (req, res) => {
  const { existingContent, featureChanges, productName } = req.body;
  if (!existingContent || !featureChanges)
    return res.status(400).json({ error: 'existingContent and featureChanges are required' });
  try {
    const result = await updateContent({ existingContent, featureChanges, productName: productName || 'Product' });
    const id    = uuidv4();
    const title = `[Auto-Updated] ${productName || 'Content'} — ${new Date().toLocaleDateString()}`;
    db.createHistory({ id, title, content_type: 'auto_update', content: result.updated_content, prompt_meta: { featureChanges, productName } });
    res.json({ id, ...result, created_at: new Date().toISOString() });
  } catch (err) {
    console.error('[update]', err);
    res.status(500).json({ error: 'Content update failed', detail: err.message });
  }
});

// GET /api/content/history
router.get('/history', (req, res) => {
  const { limit, content_type } = req.query;
  res.json({ history: db.getHistory({ limit: Number(limit) || 20, content_type }) });
});

// GET /api/content/history/:id
router.get('/history/:id', (req, res) => {
  const row = db.getHistoryById(req.params.id);
  if (!row) return res.status(404).json({ error: 'Content not found' });
  res.json(row);
});

// DELETE /api/content/history/:id
router.delete('/history/:id', (req, res) => {
  if (!db.deleteHistory(req.params.id)) return res.status(404).json({ error: 'Content not found' });
  res.json({ message: 'Deleted' });
});

module.exports = router;
