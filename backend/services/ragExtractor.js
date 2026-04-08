/**
 * ragExtractor.js — Deep product + documentation intelligence extractor
 *
 * Unlike urlLearner (which extracts style), this service is purpose-built
 * to understand WHAT a company does, HOW their product works, and what their
 * documentation covers — then store it as structured KB entries for RAG.
 *
 * Extraction tiers:
 *  1. Homepage  → product identity: name, tagline, value prop, features, audience, pricing
 *  2. Docs page → structured documentation: steps, API, config, troubleshooting
 *  3. Blog/article → topic, key insights, content pillars, writing style
 *  4. About/pricing → company facts, pricing tiers, differentiators
 */

const OpenAI = require('openai');
const db     = require('../database');

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// ── HTML → clean text (shared with urlLearner) ────────────────────
function htmlToText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<\/(p|div|li|h[1-6]|section|article|header|footer|main|nav|aside|blockquote)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ── Safe fetch ────────────────────────────────────────────────────
async function safeFetch(url, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; SmartWriteAI-RAG/1.0)',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    clearTimeout(t);
    // Treat anything other than 2xx as a skip (not a hard error)
    if (!res.ok) throw new Error(`HTTP ${res.status} — skipping`);
    const html = await res.text();
    if (!html || html.length < 100) throw new Error('Empty or tiny response — skipping');
    return htmlToText(html);
  } catch(e) {
    clearTimeout(t);
    throw new Error(`Fetch failed for ${url}: ${e.message}`);
  }
}

// ── Detect page type from URL + content snippet ───────────────────
function detectPageType(url, text) {
  const u = url.toLowerCase();
  if (/\/(about|company|team|story|mission)/i.test(u)) return 'about';
  if (/\/(pric|plan|billing)/i.test(u))                return 'pricing';
  if (/\/(doc|guide|tutorial|api|reference|help|support|knowledge)/i.test(u)) return 'documentation';
  if (/\/(blog|post|article|news|insight|resource|case-stud)/i.test(u)) return 'blog';
  if (/\/(feature|solution|product|platform|use-case)/i.test(u)) return 'features';
  // Fallback: homepage = origin only
  try { const parsed = new URL(url); if (parsed.pathname === '/' || parsed.pathname === '') return 'homepage'; } catch {}
  return 'general';
}

// ── Extract structured knowledge from a page ──────────────────────
async function extractPageKnowledge(url, rawText, pageType) {
  const excerpt = rawText.length > 7000
    ? rawText.slice(0, 3500) + '\n\n[...content continues...]\n\n' + rawText.slice(-3500)
    : rawText;

  const prompts = {
    homepage: `You are a product intelligence analyst reading a company homepage.
Extract structured knowledge from this homepage content.

URL: ${url}
CONTENT:
${excerpt}

Return ONLY this JSON (no markdown):
{
  "product_name": "Company/product name",
  "tagline": "Their main tagline or value proposition headline",
  "description": "2-3 sentence description of what the product does and who it's for",
  "key_features": ["feature 1", "feature 2", "feature 3", "...up to 8 features"],
  "target_audience": "Who is this product for? Be specific about roles/industries/company sizes",
  "main_benefits": "Top 3 benefits they emphasise (numbered list format)",
  "pricing_hint": "Any pricing signals: free tier, starting price, enterprise, etc. Empty if none.",
  "differentiators": "What makes them stand out vs competitors",
  "tone": "Writing tone: professional/casual/technical/friendly/bold",
  "kb_entries": [
    { "title": "entry title", "content": "detailed content for RAG", "type": "product|brand|features|audience" }
  ]
}`,

    pricing: `You are extracting pricing intelligence from a SaaS pricing page.

URL: ${url}
CONTENT:
${excerpt}

Return ONLY this JSON:
{
  "product_name": "Product name if visible",
  "tiers": [
    { "name": "Plan name", "price": "Price/month or 'custom'", "highlights": "key features" }
  ],
  "free_tier": true or false,
  "trial_offered": true or false,
  "pricing_model": "per seat | flat rate | usage-based | freemium | custom",
  "kb_entries": [
    { "title": "Pricing — [Product]", "content": "full pricing summary for RAG", "type": "product" }
  ]
}`,

    documentation: `You are extracting technical documentation knowledge.

URL: ${url}
CONTENT:
${excerpt}

Return ONLY this JSON:
{
  "doc_title": "Title of this documentation page",
  "doc_section": "Which section of docs: getting-started | api-reference | guide | troubleshooting | config | overview",
  "summary": "2-3 sentence summary of what this doc page covers",
  "key_steps": "Main steps or concepts explained (as numbered list text)",
  "technical_terms": ["term1", "term2"],
  "prerequisites": "What user needs before following this doc, empty if not mentioned",
  "kb_entries": [
    { "title": "doc title for KB", "content": "structured doc content for RAG", "type": "product" }
  ]
}`,

    blog: `You are extracting key insights from a blog post or article.

URL: ${url}
CONTENT:
${excerpt}

Return ONLY this JSON:
{
  "title": "Article title",
  "topic": "Main topic/category",
  "key_insights": "3-5 most important takeaways as bullet points",
  "target_reader": "Who this article is written for",
  "writing_style": "Tone and style description",
  "product_mentions": "Any product features or capabilities mentioned",
  "kb_entries": [
    { "title": "Article: [title]", "content": "key insights and content summary for RAG", "type": "other" }
  ]
}`,

    features: `You are extracting product feature information.

URL: ${url}
CONTENT:
${excerpt}

Return ONLY this JSON:
{
  "feature_name": "Name of the feature/product area",
  "description": "What this feature does",
  "use_cases": ["use case 1", "use case 2", "use case 3"],
  "benefits": "Key benefits of this feature",
  "how_it_works": "Brief explanation of the mechanism",
  "integrations": "Any integrations or connections mentioned",
  "kb_entries": [
    { "title": "Feature: [name]", "content": "detailed feature info for RAG", "type": "features" }
  ]
}`,

    about: `You are extracting company identity and brand information.

URL: ${url}
CONTENT:
${excerpt}

Return ONLY this JSON:
{
  "company_name": "Company name",
  "founded": "Year founded if mentioned",
  "mission": "Company mission statement",
  "team_size": "Team/company size if mentioned",
  "values": "Core company values",
  "story": "Brief company story / origin",
  "kb_entries": [
    { "title": "About [Company]", "content": "company background and brand info for RAG", "type": "brand" }
  ]
}`,

    general: `You are extracting structured knowledge from a web page for a content RAG system.

URL: ${url}
CONTENT:
${excerpt}

Return ONLY this JSON:
{
  "title": "Page title",
  "summary": "2-3 sentence summary",
  "key_facts": "Most important facts, features, or information on this page",
  "product_name": "Product/company name if visible",
  "kb_entries": [
    { "title": "title for KB", "content": "content for RAG", "type": "product|other|features|audience" }
  ]
}`,
  };

  const prompt = prompts[pageType] || prompts.general;

  const res = await openai.chat.completions.create({
    model: 'gpt-4o-mini',  // cheap — runs on every page
    temperature: 0.1,
    max_tokens: 1200,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: 'You are a structured data extractor. Return only valid JSON, no markdown.' },
      { role: 'user',   content: prompt },
    ],
  });

  try {
    return JSON.parse(res.choices[0].message.content);
  } catch {
    return { kb_entries: [] };
  }
}

// ── Learn a single URL into both url_sources AND KB entries ───────
async function learnUrlForRAG({ url, label, forceType } = {}) {
  if (!url) throw new Error('url is required');
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;

  const rawText = await safeFetch(url);
  if (!rawText || rawText.length < 80) throw new Error('Page too short to learn from');

  const pageType  = forceType || detectPageType(url, rawText);
  const extracted = await extractPageKnowledge(url, rawText, pageType);

  // Build url_source record (for style/context injection)
  const sourceRecord = {
    url,
    label:       label || extracted.title || extracted.doc_title || extracted.product_name || url,
    source_type: pageType,
    title:       extracted.title || extracted.doc_title || extracted.product_name || url,
    summary:     extracted.description || extracted.summary || '',
    style_notes: extracted.tone ? `Tone: ${extracted.tone}` : '',
    key_content: extracted.key_facts || extracted.key_insights || extracted.description || '',
    raw_text:    rawText.slice(0, 1500),
  };

  // Persist url_source (skip if duplicate)
  let urlSourceSaved = false;
  const existing = db.getUrlSources().find(s => s.url === url);
  if (!existing) {
    db.createUrlSource(sourceRecord);
    urlSourceSaved = true;
  }

  // Persist KB entries extracted from the page
  const kbEntries = extracted.kb_entries || [];
  const kbSaved = [];
  for (const entry of kbEntries) {
    if (!entry.title || !entry.content) continue;
    const validTypes = ['product', 'brand', 'features', 'audience', 'other'];
    const type = validTypes.includes(entry.type) ? entry.type : 'product';
    const kb = db.createKnowledge({
      title:   `[RAG] ${entry.title}`,
      content: entry.content,
      type,
      tags:    ['rag-learned', pageType, url],
    });
    kbSaved.push(kb);
  }

  return {
    url,
    page_type:     pageType,
    url_source_saved: urlSourceSaved,
    kb_entries_saved: kbSaved.length,
    extracted,
    source_record: sourceRecord,
  };
}

// ── Scan homepage first to get product context ────────────────────
async function scanHomepage(baseUrl) {
  const origin = baseUrl.replace(/\/$/, '');
  try {
    return await learnUrlForRAG({ url: origin, forceType: 'homepage' });
  } catch(e) {
    console.warn('[RAG] homepage scan failed:', e.message);
    return null;
  }
}

// ── Priority URL list for important pages ─────────────────────────
function getPriorityUrls(origin) {
  return [
    `${origin}/about`,        `${origin}/about-us`,
    `${origin}/pricing`,      `${origin}/plans`,
    `${origin}/features`,     `${origin}/product`,
    `${origin}/docs`,         `${origin}/documentation`,
    `${origin}/help`,         `${origin}/getting-started`,
  ];
}

module.exports = { learnUrlForRAG, scanHomepage, getPriorityUrls, detectPageType };
