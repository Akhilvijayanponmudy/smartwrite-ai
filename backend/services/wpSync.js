/**
 * wpSync.js — Import real data from WordPress into FAQ Ranker + Knowledge Base
 *
 * syncFAQsFromWordPress()
 *   Fetches all WP posts/pages, sends content to GPT-4o which extracts real Q&A pairs
 *   that readers would actually ask about the product. Replaces all existing FAQs.
 *
 * syncKnowledgeFromWordPress()
 *   Fetches all WP posts/pages, sends to GPT-4o to extract product info, brand voice,
 *   features, audience, and pricing. Replaces all existing KB entries.
 */

const OpenAI = require('openai');
const db  = require('../database');
const wp  = require('./wordpress');

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// ── Helpers ───────────────────────────────────────────────────────
function truncate(text, max = 1200) {
  return text && text.length > max ? text.slice(0, max) + '…' : text || '';
}

function buildPostsDigest(posts, maxPosts = 30) {
  return posts.slice(0, maxPosts).map((p, i) =>
    `--- POST ${i + 1}: "${p.title?.rendered || p.title || 'Untitled'}" ---\n${truncate(wp.stripHtml ? wp.stripHtml(p.content?.rendered || p.content || '') : (p.content?.rendered || p.content || ''))}`
  ).join('\n\n');
}

// ── FAQ Extraction ────────────────────────────────────────────────
async function syncFAQsFromWordPress() {
  const cfg = db.getProductConfig();
  if (!cfg.wp_url || !cfg.wp_app_password) throw new Error('WordPress not connected');

  const posts = await wp.fetchAllPosts();
  if (!posts.length) throw new Error('No WordPress posts found');

  const digest = buildPostsDigest(posts, 25);
  const productName = cfg.name || 'the product';

  const response = await openai.chat.completions.create({
    model: 'gpt-4o',
    temperature: 0.2,
    messages: [
      {
        role: 'system',
        content: `You are a product support specialist. Read the WordPress content provided and generate a comprehensive, real FAQ list that actual users of this product would ask. Base every question and answer STRICTLY on what is actually covered in the content — do not invent facts. Return ONLY a valid JSON array, no markdown.`,
      },
      {
        role: 'user',
        content: `Product: ${productName}

WORDPRESS CONTENT:
${digest}

Generate 10–20 FAQ entries. Each entry must be grounded in the actual content above.
Return a JSON array of objects with this shape:
[
  {
    "question": "A real question a user would ask",
    "answer": "A clear, concise 2–4 sentence answer based strictly on the content above",
    "category": "One of: General | Features | Account | Billing | Getting Started | Integrations | Troubleshooting | Security",
    "tags": ["tag1", "tag2"]
  }
]`,
      },
    ],
  });

  const raw = response.choices[0].message.content.trim();
  let faqs;
  try {
    faqs = JSON.parse(raw);
  } catch {
    const match = raw.match(/\[[\s\S]+\]/);
    if (!match) throw new Error('GPT-4o returned unparseable FAQ data');
    faqs = JSON.parse(match[0]);
  }

  if (!Array.isArray(faqs) || !faqs.length) throw new Error('No FAQs extracted from WordPress content');

  // Replace all existing FAQs with real ones
  db.clearAllFAQs();
  const created = db.bulkCreateFAQs(
    faqs.map(f => ({
      question: f.question || '',
      answer:   f.answer   || '',
      category: f.category || 'General',
      tags:     Array.isArray(f.tags) ? f.tags : [],
    }))
  );

  return { imported: created.length, posts_scanned: posts.length };
}

// ── Knowledge Base Extraction ─────────────────────────────────────
async function syncKnowledgeFromWordPress() {
  const cfg = db.getProductConfig();
  if (!cfg.wp_url || !cfg.wp_app_password) throw new Error('WordPress not connected');

  const posts = await wp.fetchAllPosts();
  if (!posts.length) throw new Error('No WordPress posts found');

  const digest = buildPostsDigest(posts, 30);
  const productName = cfg.name || 'the product';

  const response = await openai.chat.completions.create({
    model: 'gpt-4o',
    temperature: 0.2,
    messages: [
      {
        role: 'system',
        content: `You are a product intelligence analyst. Read the WordPress content provided and extract structured knowledge about the product, brand, features, pricing, and audience. Be specific — extract real facts, numbers, feature names, and phrasing from the content. Return ONLY a valid JSON array, no markdown.`,
      },
      {
        role: 'user',
        content: `Product: ${productName}

WORDPRESS CONTENT:
${digest}

Extract knowledge base entries. Cover ALL of the following categories if content exists for them:
- product: What the product does, its purpose, core value proposition
- brand: Writing style, tone, voice, values, how the company communicates
- features: Specific features, capabilities, and how they work
- audience: Who the product is for, their pain points, job titles, company types
- pricing: Pricing tiers, plans, costs, what each includes
- other: Integrations, tech stack, certifications, awards, case studies, anything else notable

Return a JSON array:
[
  {
    "title": "Short descriptive title",
    "content": "Detailed factual content extracted from the WordPress posts — be specific, include real names/numbers/features",
    "type": "product | brand | features | audience | pricing | other",
    "tags": ["tag1", "tag2"]
  }
]

Generate 5–15 entries. Only include entries where you found real supporting content in the posts.`,
      },
    ],
  });

  const raw = response.choices[0].message.content.trim();
  let entries;
  try {
    entries = JSON.parse(raw);
  } catch {
    const match = raw.match(/\[[\s\S]+\]/);
    if (!match) throw new Error('GPT-4o returned unparseable knowledge data');
    entries = JSON.parse(match[0]);
  }

  if (!Array.isArray(entries) || !entries.length) throw new Error('No knowledge extracted from WordPress content');

  // Replace all existing KB entries with real ones
  db.clearAllKnowledge();
  const validTypes = ['product', 'brand', 'features', 'audience', 'pricing', 'other'];
  const created = db.bulkCreateKnowledge(
    entries.map(e => ({
      title:   e.title   || 'Untitled',
      content: e.content || '',
      type:    validTypes.includes(e.type) ? e.type : 'other',
      tags:    Array.isArray(e.tags) ? e.tags : [],
    }))
  );

  return { imported: created.length, posts_scanned: posts.length };
}

module.exports = { syncFAQsFromWordPress, syncKnowledgeFromWordPress };
