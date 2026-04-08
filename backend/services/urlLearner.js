/**
 * urlLearner.js — Skill Up service
 *
 * Fetches a URL, strips it to clean text, then sends it to GPT-4o to extract:
 *   - title / summary
 *   - source_type (product | blog | documentation | competitor | brand_guidelines)
 *   - writing style notes
 *   - key_content highlights
 *
 * The extracted data is stored in url_sources for RAG injection into every
 * future content-generation prompt.
 */

const OpenAI = require('openai');

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// ── Strip HTML to readable plain text ───────────────────────────
function htmlToText(html) {
  return html
    // Remove scripts & styles wholesale
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    // Replace block-level tags with newlines
    .replace(/<\/(p|div|li|h[1-6]|section|article|header|footer|main|nav|aside|blockquote)>/gi, '\n')
    // Replace <br> with newline
    .replace(/<br\s*\/?>/gi, '\n')
    // Strip all remaining tags
    .replace(/<[^>]+>/g, '')
    // Decode common HTML entities
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"')
    // Collapse whitespace
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ── Fetch a URL and return clean text ───────────────────────────
async function fetchUrl(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'SmartWriteAI-SkillUp/1.0 (content-learning bot)' },
    });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    const html = await res.text();
    return htmlToText(html);
  } catch (err) {
    clearTimeout(timeout);
    throw new Error(`Failed to fetch "${url}": ${err.message}`);
  }
}

// ── GPT-4o extraction ────────────────────────────────────────────
async function extractWithAI(url, rawText, hintType) {
  // Trim to ~6000 chars to stay within token limits while preserving meaningful content
  const excerpt = rawText.length > 6000
    ? rawText.slice(0, 3000) + '\n\n[...middle omitted...]\n\n' + rawText.slice(-3000)
    : rawText;

  const systemPrompt = `You are a content intelligence engine. Your job is to read a web page and extract structured knowledge about the company/product and its writing style. Return ONLY a valid JSON object, no markdown fences.`;

  const userPrompt = `URL: ${url}
Hint source type: ${hintType || 'auto-detect'}

PAGE CONTENT:
${excerpt}

Extract and return this JSON structure (all fields are strings unless noted):
{
  "title": "Page or product title",
  "source_type": "one of: product | blog | documentation | competitor | brand_guidelines",
  "summary": "2-3 sentence summary of what this page is about and what the product/company does",
  "style_notes": "Describe the writing style: tone (formal/casual/technical), sentence length, use of jargon, POV (first/second/third person), emotional appeal, CTA style, any distinctive patterns",
  "key_content": "Most important facts, features, differentiators, pricing, audience, or messaging worth using in future content generation. Be specific and include numbers/names where present.",
  "product_name": "The product or company name if detected, else empty string",
  "audience": "Target audience if detectable, else empty string"
}`;

  const response = await openai.chat.completions.create({
    model: 'gpt-4o',
    temperature: 0.2,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user',   content: userPrompt },
    ],
  });

  const raw = response.choices[0].message.content.trim();
  try {
    return JSON.parse(raw);
  } catch {
    // Attempt to extract JSON block if the model wrapped it anyway
    const match = raw.match(/\{[\s\S]+\}/);
    if (match) return JSON.parse(match[0]);
    throw new Error('GPT-4o returned non-JSON output during URL learning');
  }
}

// ── Main export ──────────────────────────────────────────────────
/**
 * learnFromUrl({ url, label, hintType })
 * → { title, source_type, summary, style_notes, key_content, raw_text, product_name, audience }
 */
async function learnFromUrl({ url, label, hintType } = {}) {
  if (!url) throw new Error('url is required');

  // Normalise URL
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;

  const rawText = await fetchUrl(url);
  if (!rawText || rawText.length < 100) throw new Error('Page returned too little text to learn from');

  const extracted = await extractWithAI(url, rawText, hintType);

  return {
    url,
    label:       label || extracted.title || url,
    title:       extracted.title       || url,
    source_type: extracted.source_type || hintType || 'product',
    summary:     extracted.summary     || '',
    style_notes: extracted.style_notes || '',
    key_content: extracted.key_content || '',
    product_name: extracted.product_name || '',
    audience:    extracted.audience    || '',
    raw_text:    rawText.slice(0, 2000), // store a short excerpt for reference
  };
}

module.exports = { learnFromUrl };
