require('dotenv').config();
const express = require('express');
const cors = require('cors');

const faqRoutes      = require('./routes/faq');
const contentRoutes  = require('./routes/content');
const knowledgeRoutes = require('./routes/knowledge');

const app = express();
const PORT = process.env.PORT || 3001;

// ──────────────────────────────────────────────
// Middleware
// ──────────────────────────────────────────────
app.use(cors({ origin: ['http://localhost:5173', 'http://localhost:3000', 'http://localhost:4173'] }));
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

// Request logger
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// ──────────────────────────────────────────────
// Routes
// ──────────────────────────────────────────────
app.use('/api/faqs',      faqRoutes);
app.use('/api/content',   contentRoutes);
app.use('/api/knowledge', knowledgeRoutes);

// Health check
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    version: '1.0.0',
    service: 'SmartWrite AI API',
    timestamp: new Date().toISOString(),
  });
});

// 404 handler
app.use((_req, res) => res.status(404).json({ error: 'Route not found' }));

// Global error handler
app.use((err, _req, res, _next) => {
  console.error('[ERROR]', err);
  res.status(500).json({ error: 'Internal server error', detail: err.message });
});

// ──────────────────────────────────────────────
// Start
// ──────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🚀 SmartWrite AI API running at http://localhost:${PORT}`);
  console.log(`   Health: http://localhost:${PORT}/health`);
  console.log(`   FAQs:   http://localhost:${PORT}/api/faqs`);
  console.log(`   AI Key: ${process.env.OPENAI_API_KEY ? '✅ Set' : '❌ Missing (set OPENAI_API_KEY in .env)'}\n`);
});

module.exports = app;
