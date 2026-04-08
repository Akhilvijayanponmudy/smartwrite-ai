require('dotenv').config();
const express = require('express');
const cors    = require('cors');

const faqRoutes       = require('./routes/faq');
const contentRoutes   = require('./routes/content');
const knowledgeRoutes = require('./routes/knowledge');
const wordpressRoutes = require('./routes/wordpress');
const draftsRoutes    = require('./routes/drafts');
const productRoutes   = require('./routes/product');
const updatesRoutes   = require('./routes/updates');
const skillupRoutes   = require('./routes/skillup');
const ragRoutes       = require('./routes/rag');
const researchRoutes  = require('./routes/research');
const writersRoutes        = require('./routes/writers');
const brandGuidelinesRoutes = require('./routes/brandGuidelines');

const app  = express();
const PORT = process.env.PORT || 3001;

// ── Middleware ─────────────────────────────────
app.use(cors({
  origin: (origin, cb) => {
    // Allow all localhost/127.0.0.1 origins (any port) and no-origin requests (curl, Postman, etc.)
    if (!origin || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return cb(null, true);
    cb(new Error(`CORS blocked: ${origin}`));
  },
  credentials: true,
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use((req, _res, next) => { console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`); next(); });

// ── Routes ─────────────────────────────────────
app.use('/api/faqs',       faqRoutes);
app.use('/api/content',    contentRoutes);
app.use('/api/knowledge',  knowledgeRoutes);
app.use('/api/wordpress',  wordpressRoutes);
app.use('/api/drafts',     draftsRoutes);
app.use('/api/product',    productRoutes);
app.use('/api/updates',    updatesRoutes);
app.use('/api/skillup',    skillupRoutes);
app.use('/api/rag',        ragRoutes);
app.use('/api/research',   researchRoutes);
app.use('/api/writers',           writersRoutes);
app.use('/api/brand-guidelines',  brandGuidelinesRoutes);

// ── Health ─────────────────────────────────────
app.get('/health', (_req, res) => res.json({
  status: 'ok', version: '2.0.0', service: 'SmartWrite AI API',
  timestamp: new Date().toISOString(),
  features: ['FAQ Ranking', 'AI Content Generation', 'Content Pipeline', 'WordPress Integration', 'Bulk Update Campaigns'],
}));

app.use((_req, res) => res.status(404).json({ error: 'Route not found' }));
app.use((err, _req, res, _next) => { console.error('[ERROR]', err); res.status(500).json({ error: 'Internal server error', detail: err.message }); });

app.listen(PORT, () => {
  const cfg = require('./database').getProductConfig();
  console.log(`\n🚀 SmartWrite AI v2.0 — http://localhost:${PORT}`);
  console.log(`   OpenAI Key:    ${process.env.OPENAI_API_KEY ? '✅ Set' : '❌ Missing'}`);
  console.log(`   WordPress:     ${cfg.wp_url || '⚠️  Not configured'}`);
  console.log(`   WP Connected:  ${cfg.wp_connected ? '✅ Yes' : '❌ Not yet'}\n`);
});

module.exports = app;
