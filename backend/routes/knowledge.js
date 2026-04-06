const express = require('express');
const router  = express.Router();
const db      = require('../database');

router.get('/', (req, res) => {
  const { type, search } = req.query;
  res.json({ entries: db.getKnowledge({ type, search }) });
});

router.post('/', (req, res) => {
  const { title, content, type = 'product', tags = [] } = req.body;
  if (!title || !content) return res.status(400).json({ error: 'title and content are required' });
  res.status(201).json(db.createKnowledge({ title, content, type, tags }));
});

router.patch('/:id', (req, res) => {
  const entry = db.updateKnowledge(req.params.id, req.body);
  if (!entry) return res.status(404).json({ error: 'Not found' });
  res.json(entry);
});

router.delete('/:id', (req, res) => {
  if (!db.deleteKnowledge(req.params.id)) return res.status(404).json({ error: 'Not found' });
  res.json({ message: 'Deleted' });
});

module.exports = router;
