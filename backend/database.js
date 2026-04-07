/**
 * database.js — zero-dependency JSON-file store
 * Tables: faqs, knowledge_base, content_history, content_drafts,
 *         product_config, style_profile, update_campaigns
 */
const fs   = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const DB_FILE = path.join(__dirname, 'smartwrite-db.json');

function load() {
  if (!fs.existsSync(DB_FILE)) return {};
  try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch { return {}; }
}
function save(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf8');
}

let _db = load();

// Ensure all tables exist
const defaults = {
  faqs:             [],
  knowledge_base:   [],
  content_history:  [],
  content_drafts:   [],
  update_campaigns: [],
  url_sources:      [],   // Skill Up: learned URLs
  product_config: {
    name: '', description: '', features: '', target_audience: '',
    wp_url: '', wp_username: '', wp_app_password: '',
    wp_connected: false, updated_at: new Date().toISOString(),
  },
  style_profile: {
    analyzed_at: null, posts_analyzed: 0,
    tone: '', avg_word_count: 0, heading_structure: '',
    intro_style: '', cta_style: '', paragraph_length: '',
    vocabulary_level: '', common_phrases: [], content_summary: '',
  },
};
for (const [k, v] of Object.entries(defaults)) {
  if (_db[k] === undefined) _db[k] = v;
}

// ──────────────────────────────────────────────
// Score helper
// ──────────────────────────────────────────────
function calcScore(views, helpful, not_helpful) {
  return views * 0.3 + helpful * 1.0 - not_helpful * 0.5;
}
function recalcScore(id) {
  const faq = _db.faqs.find(f => f.id === id);
  if (!faq) return;
  faq.score = calcScore(faq.view_count, faq.helpful, faq.not_helpful);
  faq.updated_at = new Date().toISOString();
  save(_db);
}

// No demo seed data — real data is imported via "Sync from WordPress" in Setup.

// ══════════════════════════════════════════════
// FAQ HELPERS
// ══════════════════════════════════════════════
function getFAQs({ category, sort = 'score', search, limit = 50, offset = 0 } = {}) {
  let list = [..._db.faqs];
  if (category && category !== 'All') list = list.filter(f => f.category === category);
  if (search) {
    const q = search.toLowerCase();
    list = list.filter(f => f.question.toLowerCase().includes(q) || f.answer.toLowerCase().includes(q) || f.tags.join(' ').toLowerCase().includes(q));
  }
  const sortFns = { score: (a,b)=>b.score-a.score, views:(a,b)=>b.view_count-a.view_count, helpful:(a,b)=>b.helpful-a.helpful, newest:(a,b)=>new Date(b.created_at)-new Date(a.created_at), oldest:(a,b)=>new Date(a.created_at)-new Date(b.created_at) };
  list.sort(sortFns[sort] || sortFns.score);
  return { list: list.slice(offset, offset + limit), total: list.length };
}
function getFAQById(id)  { return _db.faqs.find(f => f.id === id) || null; }
function getCategories() { return [...new Set(_db.faqs.map(f => f.category))].sort(); }
function createFAQ({ question, answer, category = 'General', tags = [] }) {
  const now = new Date().toISOString();
  const faq = { id: uuidv4(), question, answer, category, tags, view_count: 0, helpful: 0, not_helpful: 0, score: 0, created_at: now, updated_at: now };
  _db.faqs.push(faq); save(_db); return faq;
}
function updateFAQ(id, patch) {
  const idx = _db.faqs.findIndex(f => f.id === id); if (idx === -1) return null;
  _db.faqs[idx] = { ..._db.faqs[idx], ...patch, updated_at: new Date().toISOString() }; save(_db); return _db.faqs[idx];
}
function deleteFAQ(id) {
  const before = _db.faqs.length; _db.faqs = _db.faqs.filter(f => f.id !== id);
  if (_db.faqs.length < before) { save(_db); return true; } return false;
}
function clearAllFAQs() { _db.faqs = []; save(_db); }
function bulkCreateFAQs(faqs) {
  const now = new Date().toISOString();
  const created = faqs.map(f => ({
    id: uuidv4(), ...f,
    view_count: 0, helpful: 0, not_helpful: 0,
    score: calcScore(0, 0, 0),
    created_at: now, updated_at: now,
  }));
  _db.faqs.push(...created); save(_db); return created;
}
function incrementView(id) {
  const faq = getFAQById(id); if (!faq) return null;
  faq.view_count++; faq.score = calcScore(faq.view_count, faq.helpful, faq.not_helpful); faq.updated_at = new Date().toISOString(); save(_db); return faq;
}
function vote(id, type) {
  const faq = getFAQById(id); if (!faq) return null;
  if (type === 'helpful') faq.helpful++; else faq.not_helpful++;
  faq.score = calcScore(faq.view_count, faq.helpful, faq.not_helpful); faq.updated_at = new Date().toISOString(); save(_db); return faq;
}
function getFAQStats() {
  const faqs = _db.faqs; if (!faqs.length) return { total_faqs:0,total_views:0,total_helpful:0,total_not_helpful:0,avg_score:0,top_score:0,satisfaction_rate:0,top_faq:null,category_breakdown:[] };
  const total_views=faqs.reduce((s,f)=>s+f.view_count,0), total_helpful=faqs.reduce((s,f)=>s+f.helpful,0), total_not_helpful=faqs.reduce((s,f)=>s+f.not_helpful,0);
  const avg_score=faqs.reduce((s,f)=>s+f.score,0)/faqs.length, top_faq=[...faqs].sort((a,b)=>b.score-a.score)[0];
  const catMap={}; for(const f of faqs){if(!catMap[f.category])catMap[f.category]={category:f.category,count:0,views:0};catMap[f.category].count++;catMap[f.category].views+=f.view_count;}
  return { total_faqs:faqs.length,total_views,total_helpful,total_not_helpful,avg_score,top_score:top_faq?.score||0, satisfaction_rate:total_helpful/Math.max(total_helpful+total_not_helpful,1)*100, top_faq, category_breakdown:Object.values(catMap).sort((a,b)=>b.views-a.views) };
}

// ══════════════════════════════════════════════
// KNOWLEDGE BASE HELPERS
// ══════════════════════════════════════════════
function getKnowledge({ type, search } = {}) {
  let list = [..._db.knowledge_base];
  if (type) list = list.filter(k => k.type === type);
  if (search) { const q = search.toLowerCase(); list = list.filter(k => k.title.toLowerCase().includes(q) || k.content.toLowerCase().includes(q)); }
  return list.sort((a,b) => new Date(b.created_at)-new Date(a.created_at));
}
function fetchContextForRAG(keywords = []) {
  const list = _db.knowledge_base;
  if (!keywords.length) return list.map(k => `[${k.type.toUpperCase()}] ${k.title}:\n${k.content}`).join('\n\n');
  const scored = list.map(k => { const text=(k.title+' '+k.content).toLowerCase(); const hits=keywords.filter(w=>text.includes(w.toLowerCase())).length; return {...k,hits}; }).sort((a,b)=>b.hits-a.hits).slice(0,4);
  return scored.map(k => `[${k.type.toUpperCase()}] ${k.title}:\n${k.content}`).join('\n\n');
}
function createKnowledge({ title, content, type = 'product', tags = [] }) {
  const now = new Date().toISOString();
  const entry = { id: uuidv4(), title, content, type, tags, created_at: now, updated_at: now };
  _db.knowledge_base.push(entry); save(_db); return entry;
}
function updateKnowledge(id, patch) {
  const idx = _db.knowledge_base.findIndex(k => k.id === id); if (idx === -1) return null;
  _db.knowledge_base[idx] = { ..._db.knowledge_base[idx], ...patch, updated_at: new Date().toISOString() }; save(_db); return _db.knowledge_base[idx];
}
function deleteKnowledge(id) {
  const before = _db.knowledge_base.length; _db.knowledge_base = _db.knowledge_base.filter(k => k.id !== id);
  if (_db.knowledge_base.length < before) { save(_db); return true; } return false;
}
function clearAllKnowledge() { _db.knowledge_base = []; save(_db); }
function bulkCreateKnowledge(entries) {
  const now = new Date().toISOString();
  const created = entries.map(e => ({ id: uuidv4(), ...e, created_at: now, updated_at: now }));
  _db.knowledge_base.push(...created); save(_db); return created;
}

// ══════════════════════════════════════════════
// CONTENT HISTORY HELPERS
// ══════════════════════════════════════════════
function getHistory({ limit = 20, content_type } = {}) {
  let list = [..._db.content_history];
  if (content_type) list = list.filter(h => h.content_type === content_type);
  list.sort((a,b) => new Date(b.created_at)-new Date(a.created_at));
  return list.slice(0, limit).map(({ content, ...rest }) => rest);
}
function getHistoryById(id) { return _db.content_history.find(h => h.id === id) || null; }
function createHistory({ id, title, content_type, content, prompt_meta = {} }) {
  const entry = { id, title, content_type, content, prompt_meta, created_at: new Date().toISOString() };
  _db.content_history.unshift(entry);
  if (_db.content_history.length > 200) _db.content_history = _db.content_history.slice(0, 200);
  save(_db); return entry;
}
function deleteHistory(id) {
  const before = _db.content_history.length; _db.content_history = _db.content_history.filter(h => h.id !== id);
  if (_db.content_history.length < before) { save(_db); return true; } return false;
}

// ══════════════════════════════════════════════
// CONTENT DRAFTS (approval pipeline)
// status: draft → pending_review → approved → published | rejected
// ══════════════════════════════════════════════
function getDrafts({ status, content_type } = {}) {
  let list = [..._db.content_drafts];
  if (status) list = list.filter(d => d.status === status);
  if (content_type) list = list.filter(d => d.content_type === content_type);
  return list.sort((a,b) => new Date(b.updated_at)-new Date(a.updated_at));
}
function getDraftById(id) { return _db.content_drafts.find(d => d.id === id) || null; }
function createDraft({ title, content, content_type, feature_context = '', prompt_meta = {} }) {
  const now = new Date().toISOString();
  const draft = { id: uuidv4(), title, content, content_type, feature_context, prompt_meta, status: 'pending_review', wp_post_id: null, wp_post_url: null, image_url: null, image_prompt: null, admin_notes: '', published_at: null, created_at: now, updated_at: now };
  _db.content_drafts.unshift(draft); save(_db); return draft;
}
function updateDraft(id, patch) {
  const idx = _db.content_drafts.findIndex(d => d.id === id); if (idx === -1) return null;
  _db.content_drafts[idx] = { ..._db.content_drafts[idx], ...patch, updated_at: new Date().toISOString() }; save(_db); return _db.content_drafts[idx];
}
function deleteDraft(id) {
  const before = _db.content_drafts.length; _db.content_drafts = _db.content_drafts.filter(d => d.id !== id);
  if (_db.content_drafts.length < before) { save(_db); return true; } return false;
}

// ══════════════════════════════════════════════
// PRODUCT CONFIG
// ══════════════════════════════════════════════
function getProductConfig() { return { ..._db.product_config }; }
function setProductConfig(patch) {
  _db.product_config = { ..._db.product_config, ...patch, updated_at: new Date().toISOString() };
  save(_db); return _db.product_config;
}

// ══════════════════════════════════════════════
// STYLE PROFILE
// ══════════════════════════════════════════════
function getStyleProfile() { return { ..._db.style_profile }; }
function setStyleProfile(data) { _db.style_profile = { ..._db.style_profile, ...data }; save(_db); return _db.style_profile; }

// ══════════════════════════════════════════════
// URL SOURCES — Skill Up (learn from URLs)
// ══════════════════════════════════════════════
function getUrlSources() {
  return [...(_db.url_sources || [])].sort((a,b) => new Date(b.created_at)-new Date(a.created_at));
}
function getUrlSourceById(id) { return (_db.url_sources || []).find(s => s.id === id) || null; }
function createUrlSource({ url, label, source_type = 'product', title, summary, style_notes, key_content, raw_text }) {
  if (!_db.url_sources) _db.url_sources = [];
  const now = new Date().toISOString();
  const entry = { id: uuidv4(), url, label: label || url, source_type, title, summary, style_notes, key_content, raw_text, created_at: now, updated_at: now };
  _db.url_sources.unshift(entry); save(_db); return entry;
}
function deleteUrlSource(id) {
  if (!_db.url_sources) return false;
  const before = _db.url_sources.length;
  _db.url_sources = _db.url_sources.filter(s => s.id !== id);
  if (_db.url_sources.length < before) { save(_db); return true; } return false;
}
// Fetch all url_sources context for RAG injection
function fetchUrlSourcesContext() {
  const list = _db.url_sources || [];
  if (!list.length) return '';
  return list.map(s => {
    let out = `[URL SOURCE — ${s.source_type.toUpperCase()}] ${s.title || s.url}`;
    if (s.summary)     out += `\nSummary: ${s.summary}`;
    if (s.style_notes) out += `\nStyle Notes: ${s.style_notes}`;
    if (s.key_content) out += `\nKey Content: ${s.key_content}`;
    return out;
  }).join('\n\n---\n\n');
}

// ══════════════════════════════════════════════
// UPDATE CAMPAIGNS (bulk WP post updates)
// status: scanning → pending_review → completed
// ══════════════════════════════════════════════
function getUpdateCampaigns() {
  return [..._db.update_campaigns].sort((a,b) => new Date(b.created_at)-new Date(a.created_at));
}
function getUpdateCampaignById(id) { return _db.update_campaigns.find(c => c.id === id) || null; }
function createUpdateCampaign({ title, feature_changes }) {
  const now = new Date().toISOString();
  const campaign = { id: uuidv4(), title, feature_changes, status: 'scanning', total_posts: 0, affected_posts: [], created_at: now, updated_at: now };
  _db.update_campaigns.unshift(campaign); save(_db); return campaign;
}
function updateCampaign(id, patch) {
  const idx = _db.update_campaigns.findIndex(c => c.id === id); if (idx === -1) return null;
  _db.update_campaigns[idx] = { ..._db.update_campaigns[idx], ...patch, updated_at: new Date().toISOString() }; save(_db); return _db.update_campaigns[idx];
}

module.exports = {
  // FAQ
  getFAQs, getFAQById, getCategories, createFAQ, updateFAQ, deleteFAQ,
  clearAllFAQs, bulkCreateFAQs,
  incrementView, vote, getFAQStats, recalcScore, calcScore,
  // Knowledge
  getKnowledge, fetchContextForRAG, createKnowledge, updateKnowledge, deleteKnowledge,
  clearAllKnowledge, bulkCreateKnowledge,
  // History
  getHistory, getHistoryById, createHistory, deleteHistory,
  // Drafts
  getDrafts, getDraftById, createDraft, updateDraft, deleteDraft,
  // Product config
  getProductConfig, setProductConfig,
  // Style profile
  getStyleProfile, setStyleProfile,
  // Update campaigns
  getUpdateCampaigns, getUpdateCampaignById, createUpdateCampaign, updateCampaign,
  // URL Sources (Skill Up)
  getUrlSources, getUrlSourceById, createUrlSource, deleteUrlSource, fetchUrlSourcesContext,
};
