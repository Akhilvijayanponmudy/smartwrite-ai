/**
 * database.js — zero-dependency JSON-file store (acts like SQLite for the API)
 * Drop-in replacement: works on any Node.js version, no native binaries needed.
 * On real projects swap this for better-sqlite3 or PostgreSQL.
 */
const fs   = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

// ──────────────────────────────────────────────
// Persistence helpers
// ──────────────────────────────────────────────
const DB_FILE = path.join(__dirname, 'smartwrite-db.json');

function load() {
  if (!fs.existsSync(DB_FILE)) return { faqs: [], knowledge_base: [], content_history: [] };
  return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
}

function save(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf8');
}

// Initialise / seed
let _db = load();
if (!_db.faqs)            _db.faqs            = [];
if (!_db.knowledge_base)  _db.knowledge_base  = [];
if (!_db.content_history) _db.content_history = [];

// ──────────────────────────────────────────────
// Score helper
// ──────────────────────────────────────────────
function calcScore(views, helpful, not_helpful) {
  return views * 0.3 + helpful * 1.0 - not_helpful * 0.5;
}
function recalcScore(id) {
  const faq = _db.faqs.find(f => f.id === id);
  if (!faq) return;
  faq.score      = calcScore(faq.view_count, faq.helpful, faq.not_helpful);
  faq.updated_at = new Date().toISOString();
  save(_db);
}

// ──────────────────────────────────────────────
// Seed demo data
// ──────────────────────────────────────────────
if (_db.faqs.length === 0) {
  const seeds = [
    { question: 'How do I reset my password?',          answer: 'Go to Settings → Security → Reset Password. Enter your email and follow the link sent to your inbox.',        category: 'Account',    tags: ['password','security'],       view_count: 1820, helpful: 430, not_helpful: 12 },
    { question: 'What payment methods are supported?',  answer: 'We accept Visa, Mastercard, American Express, PayPal, and bank transfers for annual plans.',                   category: 'Billing',    tags: ['payment','billing'],          view_count: 1540, helpful: 380, not_helpful: 8  },
    { question: 'How do I upgrade my plan?',            answer: "Navigate to Billing → Plans and click 'Upgrade'. Changes take effect immediately and you're billed pro-rata.", category: 'Billing',    tags: ['plan','upgrade'],             view_count: 1280, helpful: 290, not_helpful: 15 },
    { question: 'Can I export my data?',                answer: 'Yes! Go to Settings → Data → Export. Choose CSV, JSON, or PDF. Large exports are emailed to you.',            category: 'Data',       tags: ['export','data','csv'],        view_count: 980,  helpful: 250, not_helpful: 5  },
    { question: 'How do I invite team members?',        answer: 'Open Settings → Team → Invite Members. Enter email addresses and select their role (Admin, Editor, Viewer).', category: 'Team',       tags: ['team','invite'],              view_count: 870,  helpful: 210, not_helpful: 7  },
    { question: 'Is there an API available?',           answer: 'Yes, we provide a REST API and webhooks. Visit developer.smartwrite.ai for full docs and API keys.',           category: 'Developers', tags: ['api','developer'],            view_count: 760,  helpful: 195, not_helpful: 18 },
    { question: 'How do I cancel my subscription?',    answer: 'Go to Billing → Subscription → Cancel. Access continues until end of the current billing period.',             category: 'Billing',    tags: ['cancel','subscription'],      view_count: 650,  helpful: 140, not_helpful: 20 },
    { question: 'What file formats can I upload?',     answer: 'SmartWrite supports PDF, DOCX, TXT, MD, HTML, and CSV. Max file size is 25MB per upload.',                    category: 'Features',   tags: ['upload','file'],              view_count: 540,  helpful: 160, not_helpful: 4  },
    { question: 'How accurate is the AI generation?',  answer: 'Our AI uses GPT-4o with your company knowledge base as context, achieving ~90% brand-voice accuracy. Always review before publishing.', category: 'AI', tags: ['ai','accuracy'], view_count: 490, helpful: 175, not_helpful: 22 },
    { question: 'Does SmartWrite support multiple languages?', answer: 'Yes, content can be generated in 30+ languages. Set your default language under Settings → Preferences.', category: 'Features', tags: ['language','multilingual'], view_count: 320, helpful: 95, not_helpful: 6 },
  ];
  const now = new Date().toISOString();
  for (const s of seeds) {
    _db.faqs.push({
      id: uuidv4(), ...s,
      score:      calcScore(s.view_count, s.helpful, s.not_helpful),
      created_at: now, updated_at: now,
    });
  }
  save(_db);
}

if (_db.knowledge_base.length === 0) {
  const now = new Date().toISOString();
  const kbSeeds = [
    { title: 'Product Overview',     content: 'SmartWrite AI is a context-aware content generation platform that helps product and marketing teams generate blogs, documentation, and landing pages using company-specific knowledge. It supports automated content updates when product features change.', type: 'product',  tags: ['overview','product'] },
    { title: 'Brand Voice Guidelines', content: 'Our brand voice is professional yet approachable. We use active voice, second-person perspective ("you"), short sentences, and avoid jargon. Tone: confident, helpful, concise. We never use clichés like "game-changer" or "revolutionary".', type: 'brand', tags: ['brand','voice','tone'] },
    { title: 'Key Features',         content: 'Core features: (1) AI Content Generation — blogs, docs, landing pages in minutes. (2) Auto-Update Engine — detects outdated content and rewrites. (3) Knowledge Base RAG — grounds all output in company-specific data. (4) FAQ Ranker — surfaces most-needed answers using view and vote signals.', type: 'product', tags: ['features','ai','rag'] },
    { title: 'Pricing Plans',        content: 'Starter: $29/mo – 50 AI generations, 1 user. Pro: $79/mo – unlimited generations, 5 users, API access. Enterprise: Custom – SSO, dedicated support, on-premise option.', type: 'pricing', tags: ['pricing','plans'] },
    { title: 'Target Audience',      content: 'Primary users: Content writers, technical writers, SEO/content marketing teams, and product marketing teams in SaaS companies. They value speed, accuracy, brand consistency, and reduced maintenance overhead.', type: 'audience', tags: ['audience','users'] },
  ];
  for (const k of kbSeeds) {
    _db.knowledge_base.push({ id: uuidv4(), ...k, created_at: now, updated_at: now });
  }
  save(_db);
}

// ──────────────────────────────────────────────
// FAQ helpers
// ──────────────────────────────────────────────
function getFAQs({ category, sort = 'score', search, limit = 50, offset = 0 } = {}) {
  let list = [..._db.faqs];
  if (category && category !== 'All') list = list.filter(f => f.category === category);
  if (search) {
    const q = search.toLowerCase();
    list = list.filter(f =>
      f.question.toLowerCase().includes(q) ||
      f.answer.toLowerCase().includes(q) ||
      f.tags.join(' ').toLowerCase().includes(q)
    );
  }
  const sortFns = {
    score:    (a, b) => b.score - a.score,
    views:    (a, b) => b.view_count - a.view_count,
    helpful:  (a, b) => b.helpful - a.helpful,
    newest:   (a, b) => new Date(b.created_at) - new Date(a.created_at),
    oldest:   (a, b) => new Date(a.created_at) - new Date(b.created_at),
  };
  list.sort(sortFns[sort] || sortFns.score);
  return { list: list.slice(offset, offset + limit), total: list.length };
}

function getFAQById(id)    { return _db.faqs.find(f => f.id === id) || null; }
function getCategories()   { return [...new Set(_db.faqs.map(f => f.category))].sort(); }

function createFAQ({ question, answer, category = 'General', tags = [] }) {
  const now = new Date().toISOString();
  const faq = { id: uuidv4(), question, answer, category, tags, view_count: 0, helpful: 0, not_helpful: 0, score: 0, created_at: now, updated_at: now };
  _db.faqs.push(faq);
  save(_db);
  return faq;
}

function updateFAQ(id, patch) {
  const idx = _db.faqs.findIndex(f => f.id === id);
  if (idx === -1) return null;
  _db.faqs[idx] = { ..._db.faqs[idx], ...patch, updated_at: new Date().toISOString() };
  save(_db);
  return _db.faqs[idx];
}

function deleteFAQ(id) {
  const before = _db.faqs.length;
  _db.faqs = _db.faqs.filter(f => f.id !== id);
  if (_db.faqs.length < before) { save(_db); return true; }
  return false;
}

function incrementView(id) {
  const faq = getFAQById(id);
  if (!faq) return null;
  faq.view_count += 1;
  faq.updated_at  = new Date().toISOString();
  faq.score       = calcScore(faq.view_count, faq.helpful, faq.not_helpful);
  save(_db);
  return faq;
}

function vote(id, type) {
  const faq = getFAQById(id);
  if (!faq) return null;
  if (type === 'helpful')     faq.helpful     += 1;
  if (type === 'not_helpful') faq.not_helpful += 1;
  faq.score      = calcScore(faq.view_count, faq.helpful, faq.not_helpful);
  faq.updated_at = new Date().toISOString();
  save(_db);
  return faq;
}

function getFAQStats() {
  const faqs = _db.faqs;
  if (!faqs.length) return { total_faqs: 0, total_views: 0, total_helpful: 0, total_not_helpful: 0, avg_score: 0, top_score: 0, satisfaction_rate: 0, top_faq: null, category_breakdown: [] };
  const total_views     = faqs.reduce((s, f) => s + f.view_count, 0);
  const total_helpful   = faqs.reduce((s, f) => s + f.helpful, 0);
  const total_not_helpful = faqs.reduce((s, f) => s + f.not_helpful, 0);
  const avg_score       = faqs.reduce((s, f) => s + f.score, 0) / faqs.length;
  const top_faq         = [...faqs].sort((a, b) => b.score - a.score)[0];

  const catMap = {};
  for (const f of faqs) {
    if (!catMap[f.category]) catMap[f.category] = { category: f.category, count: 0, views: 0 };
    catMap[f.category].count++;
    catMap[f.category].views += f.view_count;
  }
  const category_breakdown = Object.values(catMap).sort((a, b) => b.views - a.views);

  return {
    total_faqs: faqs.length, total_views, total_helpful, total_not_helpful,
    avg_score, top_score: top_faq?.score || 0,
    satisfaction_rate: total_helpful / Math.max(total_helpful + total_not_helpful, 1) * 100,
    top_faq, category_breakdown,
  };
}

// ──────────────────────────────────────────────
// Knowledge base helpers
// ──────────────────────────────────────────────
function getKnowledge({ type, search } = {}) {
  let list = [..._db.knowledge_base];
  if (type)   list = list.filter(k => k.type === type);
  if (search) {
    const q = search.toLowerCase();
    list = list.filter(k => k.title.toLowerCase().includes(q) || k.content.toLowerCase().includes(q));
  }
  list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return list;
}

function fetchContextForRAG(keywords = []) {
  const list = _db.knowledge_base;
  if (!keywords.length) return list.map(k => `[${k.type.toUpperCase()}] ${k.title}:\n${k.content}`).join('\n\n');
  const scored = list.map(k => {
    const text = (k.title + ' ' + k.content).toLowerCase();
    const hits = keywords.filter(w => text.includes(w.toLowerCase())).length;
    return { ...k, hits };
  }).sort((a, b) => b.hits - a.hits).slice(0, 4);
  return scored.map(k => `[${k.type.toUpperCase()}] ${k.title}:\n${k.content}`).join('\n\n');
}

function createKnowledge({ title, content, type = 'product', tags = [] }) {
  const now = new Date().toISOString();
  const entry = { id: uuidv4(), title, content, type, tags, created_at: now, updated_at: now };
  _db.knowledge_base.push(entry);
  save(_db);
  return entry;
}

function updateKnowledge(id, patch) {
  const idx = _db.knowledge_base.findIndex(k => k.id === id);
  if (idx === -1) return null;
  _db.knowledge_base[idx] = { ..._db.knowledge_base[idx], ...patch, updated_at: new Date().toISOString() };
  save(_db);
  return _db.knowledge_base[idx];
}

function deleteKnowledge(id) {
  const before = _db.knowledge_base.length;
  _db.knowledge_base = _db.knowledge_base.filter(k => k.id !== id);
  if (_db.knowledge_base.length < before) { save(_db); return true; }
  return false;
}

// ──────────────────────────────────────────────
// Content history helpers
// ──────────────────────────────────────────────
function getHistory({ limit = 20, content_type } = {}) {
  let list = [..._db.content_history];
  if (content_type) list = list.filter(h => h.content_type === content_type);
  list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return list.slice(0, limit).map(h => {
    const { content, ...rest } = h; // omit full content in list view
    return rest;
  });
}

function getHistoryById(id) {
  return _db.content_history.find(h => h.id === id) || null;
}

function createHistory({ id, title, content_type, content, prompt_meta = {} }) {
  const entry = { id, title, content_type, content, prompt_meta, created_at: new Date().toISOString() };
  _db.content_history.unshift(entry);
  if (_db.content_history.length > 200) _db.content_history = _db.content_history.slice(0, 200);
  save(_db);
  return entry;
}

function deleteHistory(id) {
  const before = _db.content_history.length;
  _db.content_history = _db.content_history.filter(h => h.id !== id);
  if (_db.content_history.length < before) { save(_db); return true; }
  return false;
}

module.exports = {
  // FAQ
  getFAQs, getFAQById, getCategories, createFAQ, updateFAQ, deleteFAQ,
  incrementView, vote, getFAQStats, recalcScore, calcScore,
  // Knowledge
  getKnowledge, fetchContextForRAG, createKnowledge, updateKnowledge, deleteKnowledge,
  // History
  getHistory, getHistoryById, createHistory, deleteHistory,
};
