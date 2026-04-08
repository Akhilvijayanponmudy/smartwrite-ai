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
  research_plans:   [],   // SEO research plans (before blog generation)
  writers:          [],   // Writer profiles with individual style fingerprints
  product_config: {
    name: '', description: '', features: '', target_audience: '',
    wp_url: '', wp_username: '', wp_app_password: '',
    wp_connected: false, updated_at: new Date().toISOString(),
  },
  brand_guidelines: {
    raw_text:      '',    // extracted text content from uploaded doc
    filename:      '',    // original filename
    uploaded_at:   null,
  },
  landing_page_guidelines: {
    design_reference_url: '',   // Figma / reference URL
    primary_colors: [],         // ['#0B5FFF', '#111827', ...]
    secondary_color: '',        // '#AABBCC'
    cta_button_color: '',       // '#0B66E4'
    raw_text: '',               // reusable landing-page design guidance
    logo_url: '',               // brand logo reference
    logo_notes: '',             // usage notes for logo
    logo_asset: null,           // { filename, mime_type, content_base64, uploaded_at }
    reference_images: [],       // [{ id, filename, extracted_notes, uploaded_at }]
    updated_at: null,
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
// status: pending_review → verified → approved → published | rejected
// Each draft carries a comments[] array for the review thread
// ══════════════════════════════════════════════
function getDrafts({ status, content_type } = {}) {
  let list = [..._db.content_drafts];
  if (status) list = list.filter(d => d.status === status);
  if (content_type) list = list.filter(d => d.content_type === content_type);
  return list.sort((a,b) => new Date(b.updated_at)-new Date(a.updated_at));
}
function getDraftById(id) { return _db.content_drafts.find(d => d.id === id) || null; }
function createDraft({ title, content, content_type, feature_context = '', prompt_meta = {}, category = '', writer_id = null }) {
  const now = new Date().toISOString();
  const draft = {
    id: uuidv4(), title, content, content_type, feature_context, prompt_meta, writer_id,
    status: 'pending_review',
    category: category || '',  // WordPress category name (resolved to ID on publish)
    wp_post_id: null, wp_post_url: null,
    image_url: null, image_prompt: null,
    admin_notes: '',
    comments: [],           // review thread: [{id,text,created_at,resolved}]
    verified_at: null,      // timestamp when moved to verified
    published_at: null,
    created_at: now, updated_at: now,
  };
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
// Comments on a draft (review thread)
function addDraftComment(id, { text }) {
  const idx = _db.content_drafts.findIndex(d => d.id === id); if (idx === -1) return null;
  const draft = _db.content_drafts[idx];
  if (!draft.comments) draft.comments = [];
  const comment = { id: uuidv4(), text, resolved: false, created_at: new Date().toISOString() };
  draft.comments.push(comment);
  draft.updated_at = new Date().toISOString();
  save(_db); return comment;
}
function resolveDraftComment(draftId, commentId, resolved = true) {
  const draft = _db.content_drafts.find(d => d.id === draftId); if (!draft) return null;
  const comment = (draft.comments || []).find(c => c.id === commentId); if (!comment) return null;
  comment.resolved = resolved; draft.updated_at = new Date().toISOString(); save(_db); return comment;
}
function deleteDraftComment(draftId, commentId) {
  const draft = _db.content_drafts.find(d => d.id === draftId); if (!draft) return false;
  const before = (draft.comments||[]).length;
  draft.comments = (draft.comments||[]).filter(c => c.id !== commentId);
  if (draft.comments.length < before) { draft.updated_at = new Date().toISOString(); save(_db); return true; } return false;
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
// BRAND GUIDELINES
// ══════════════════════════════════════════════
function getBrandGuidelines() {
  if (!_db.brand_guidelines) _db.brand_guidelines = { raw_text: '', filename: '', uploaded_at: null };
  return { ..._db.brand_guidelines };
}
function setBrandGuidelines({ raw_text, filename }) {
  _db.brand_guidelines = { raw_text: raw_text || '', filename: filename || '', uploaded_at: new Date().toISOString() };
  save(_db);
  return _db.brand_guidelines;
}
function clearBrandGuidelines() {
  _db.brand_guidelines = { raw_text: '', filename: '', uploaded_at: null };
  save(_db);
}

// ══════════════════════════════════════════════
// LANDING PAGE GUIDELINES (persistent defaults)
// ══════════════════════════════════════════════
function getLandingPageGuidelines() {
  if (!_db.landing_page_guidelines) {
    _db.landing_page_guidelines = {
      design_reference_url: '',
      primary_colors: [],
      secondary_color: '',
      cta_button_color: '',
      raw_text: '',
      logo_url: '',
      logo_notes: '',
      logo_asset: null,
      reference_images: [],
      updated_at: null,
    };
  }
  return { ..._db.landing_page_guidelines };
}
function setLandingPageGuidelines({
  design_reference_url = '',
  primary_colors = [],
  secondary_color = '',
  cta_button_color = '',
  raw_text = '',
  logo_url = '',
  logo_notes = '',
  logo_asset = null,
  reference_images = [],
} = {}) {
  _db.landing_page_guidelines = {
    design_reference_url: design_reference_url || '',
    primary_colors: Array.isArray(primary_colors) ? primary_colors : [],
    secondary_color: secondary_color || '',
    cta_button_color: cta_button_color || '',
    raw_text: raw_text || '',
    logo_url: logo_url || '',
    logo_notes: logo_notes || '',
    logo_asset: logo_asset || null,
    reference_images: Array.isArray(reference_images) ? reference_images : [],
    updated_at: new Date().toISOString(),
  };
  save(_db);
  return _db.landing_page_guidelines;
}
function setLandingLogoAsset({ filename = '', mime_type = '', content_base64 = '' } = {}) {
  const current = getLandingPageGuidelines();
  const next = {
    ...current,
    logo_asset: {
      filename: filename || 'logo',
      mime_type: mime_type || 'image/png',
      content_base64: content_base64 || '',
      uploaded_at: new Date().toISOString(),
    },
    updated_at: new Date().toISOString(),
  };
  _db.landing_page_guidelines = next;
  save(_db);
  return { ...next };
}
function addLandingReferenceImage({ filename = '', extracted_notes = '', image_assets = [] } = {}) {
  const current = getLandingPageGuidelines();
  const next = {
    ...current,
    reference_images: [
      {
        id: uuidv4(),
        filename: filename || 'reference-image',
        extracted_notes: extracted_notes || '',
        image_assets: Array.isArray(image_assets) ? image_assets : [],
        uploaded_at: new Date().toISOString(),
      },
      ...(current.reference_images || []),
    ].slice(0, 20),
    updated_at: new Date().toISOString(),
  };
  _db.landing_page_guidelines = next;
  save(_db);
  return { ...next };
}
function clearLandingPageGuidelines() {
  _db.landing_page_guidelines = {
    design_reference_url: '',
    primary_colors: [],
    secondary_color: '',
    cta_button_color: '',
    raw_text: '',
    logo_url: '',
    logo_notes: '',
    logo_asset: null,
    reference_images: [],
    updated_at: null,
  };
  save(_db);
}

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

// ══════════════════════════════════════════════
// RESEARCH PLANS — SEO article plans before blog generation
// status: researching → draft → approved → generating → done
// ══════════════════════════════════════════════
function getResearchPlans() {
  if (!_db.research_plans) _db.research_plans = [];
  return [..._db.research_plans].sort((a,b) => new Date(b.created_at) - new Date(a.created_at));
}
function getResearchPlanById(id) {
  if (!_db.research_plans) return null;
  return _db.research_plans.find(p => p.id === id) || null;
}
function createResearchPlan({ topic, search_intent, intent_note, article_plan, approval_required_assets, writer_id = null }) {
  if (!_db.research_plans) _db.research_plans = [];
  const now = new Date().toISOString();
  const plan = {
    id: uuidv4(), topic, search_intent, intent_note,
    article_plan: article_plan || {},
    writer_id,
    approval_required_assets: approval_required_assets || {},
    status: 'draft',   // draft | approved | generating | done
    draft_id: null,    // set when blog draft is generated
    created_at: now, updated_at: now,
  };
  _db.research_plans.unshift(plan); save(_db); return plan;
}
function updateResearchPlan(id, patch) {
  if (!_db.research_plans) return null;
  const idx = _db.research_plans.findIndex(p => p.id === id); if (idx === -1) return null;
  _db.research_plans[idx] = { ..._db.research_plans[idx], ...patch, updated_at: new Date().toISOString() };
  save(_db); return _db.research_plans[idx];
}
function deleteResearchPlan(id) {
  if (!_db.research_plans) return false;
  const before = _db.research_plans.length;
  _db.research_plans = _db.research_plans.filter(p => p.id !== id);
  if (_db.research_plans.length < before) { save(_db); return true; } return false;
}

// ══════════════════════════════════════════════
// WRITERS — individual voice/style profiles
// ══════════════════════════════════════════════
function getWriters() {
  if (!_db.writers) _db.writers = [];
  return [..._db.writers].sort((a,b) => new Date(b.created_at) - new Date(a.created_at));
}
function getWriterById(id) {
  if (!_db.writers) return null;
  return _db.writers.find(w => w.id === id) || null;
}
function createWriter({ name, bio = '', avatar_color = 'brand', blog_urls = [], wp_user_id = null, wp_author_slug = null }) {
  if (!_db.writers) _db.writers = [];
  const now = new Date().toISOString();
  const writer = {
    id: uuidv4(), name, bio, avatar_color,
    blog_urls,              // array of blog post URLs to learn from
    wp_user_id,             // WordPress user ID for author assignment on publish
    wp_author_slug,         // WordPress author slug
    style_profile: null,    // populated by skill-up
    skill_up_status: 'pending',  // pending | learning | ready | error
    skill_up_at: null,
    skill_up_error: null,
    posts_analyzed: 0,
    created_at: now, updated_at: now,
  };
  _db.writers.unshift(writer); save(_db); return writer;
}
function updateWriter(id, patch) {
  if (!_db.writers) return null;
  const idx = _db.writers.findIndex(w => w.id === id); if (idx === -1) return null;
  _db.writers[idx] = { ..._db.writers[idx], ...patch, updated_at: new Date().toISOString() };
  save(_db); return _db.writers[idx];
}
function deleteWriter(id) {
  if (!_db.writers) return false;
  const before = _db.writers.length;
  _db.writers = _db.writers.filter(w => w.id !== id);
  if (_db.writers.length < before) { save(_db); return true; } return false;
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
  addDraftComment, resolveDraftComment, deleteDraftComment,
  // Product config
  getProductConfig, setProductConfig,
  // Style profile
  getStyleProfile, setStyleProfile,
  // Brand guidelines
  getBrandGuidelines, setBrandGuidelines, clearBrandGuidelines,
  // Landing page guidelines
  getLandingPageGuidelines, setLandingPageGuidelines, setLandingLogoAsset, addLandingReferenceImage, clearLandingPageGuidelines,
  // Update campaigns
  getUpdateCampaigns, getUpdateCampaignById, createUpdateCampaign, updateCampaign,
  // URL Sources (Skill Up)
  getUrlSources, getUrlSourceById, createUrlSource, deleteUrlSource, fetchUrlSourcesContext,
  // Research Plans
  getResearchPlans, getResearchPlanById, createResearchPlan, updateResearchPlan, deleteResearchPlan,
  // Writers
  getWriters, getWriterById, createWriter, updateWriter, deleteWriter,
};
