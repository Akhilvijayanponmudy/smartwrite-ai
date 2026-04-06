const express = require('express');
const router  = express.Router();
const db      = require('../database');
const { suggestFAQAnswer } = require('../services/openai');

// GET /api/faqs
router.get('/', (req, res) => {
  const { category, sort, search, limit, offset } = req.query;
  const { list, total } = db.getFAQs({
    category, sort, search,
    limit:  Number(limit)  || 50,
    offset: Number(offset) || 0,
  });
  const ranked = list.map((faq, idx) => ({ ...faq, rank: (Number(offset) || 0) + idx + 1 }));
  res.json({ faqs: ranked, total, categories: db.getCategories() });
});

// GET /api/faqs/stats
router.get('/stats', (req, res) => res.json(db.getFAQStats()));

// GET /api/faqs/:id
router.get('/:id', (req, res) => {
  const faq = db.getFAQById(req.params.id);
  if (!faq) return res.status(404).json({ error: 'FAQ not found' });
  res.json(faq);
});

// POST /api/faqs
router.post('/', async (req, res) => {
  const { question, answer, category = 'General', tags = [], aiGenerate = false } = req.body;
  if (!question) return res.status(400).json({ error: 'question is required' });

  let finalAnswer = answer;
  if (aiGenerate || !answer) {
    try {
      finalAnswer = await suggestFAQAnswer(question);
    } catch (err) {
      if (!answer) return res.status(500).json({ error: 'AI generation failed and no answer provided', detail: err.message });
    }
  }
  const faq = db.createFAQ({ question, answer: finalAnswer, category, tags });
  res.status(201).json({ ...faq, ai_generated: aiGenerate || !answer });
});

// PATCH /api/faqs/:id
router.patch('/:id', (req, res) => {
  const faq = db.getFAQById(req.params.id);
  if (!faq) return res.status(404).json({ error: 'FAQ not found' });
  const updated = db.updateFAQ(req.params.id, {
    question: req.body.question || faq.question,
    answer:   req.body.answer   || faq.answer,
    category: req.body.category || faq.category,
    tags:     req.body.tags     || faq.tags,
  });
  res.json(updated);
});

// DELETE /api/faqs/:id
router.delete('/:id', (req, res) => {
  if (!db.deleteFAQ(req.params.id)) return res.status(404).json({ error: 'FAQ not found' });
  res.json({ message: 'Deleted successfully' });
});

// POST /api/faqs/:id/view
router.post('/:id/view', (req, res) => {
  const faq = db.incrementView(req.params.id);
  if (!faq) return res.status(404).json({ error: 'FAQ not found' });
  res.json({ view_count: faq.view_count, score: faq.score });
});

// POST /api/faqs/:id/vote
router.post('/:id/vote', (req, res) => {
  const { vote } = req.body;
  if (!['helpful', 'not_helpful'].includes(vote))
    return res.status(400).json({ error: 'vote must be "helpful" or "not_helpful"' });
  const faq = db.vote(req.params.id, vote);
  if (!faq) return res.status(404).json({ error: 'FAQ not found' });
  res.json({ helpful: faq.helpful, not_helpful: faq.not_helpful, score: faq.score });
});

// POST /api/faqs/:id/ai-refresh
router.post('/:id/ai-refresh', async (req, res) => {
  const faq = db.getFAQById(req.params.id);
  if (!faq) return res.status(404).json({ error: 'FAQ not found' });
  try {
    const newAnswer = await suggestFAQAnswer(faq.question);
    const updated   = db.updateFAQ(faq.id, { answer: newAnswer });
    res.json({ ...updated, ai_refreshed: true });
  } catch (err) {
    res.status(500).json({ error: 'AI refresh failed', detail: err.message });
  }
});

module.exports = router;
