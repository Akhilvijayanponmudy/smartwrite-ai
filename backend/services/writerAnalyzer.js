/**
 * writerAnalyzer.js — Writer Voice Profile Extractor
 *
 * Fetches a writer's published blog posts, extracts their writing
 * fingerprint using GPT-4o-mini, and returns a structured style profile
 * that can be injected into generateFromPlan() to mimic their voice.
 */

const OpenAI = require('openai');
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// ── Safe fetch ────────────────────────────────────────────────────
async function safeFetch(url, timeoutMs = 12000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    clearTimeout(t);
    return res;
  } catch(e) { clearTimeout(t); throw e; }
}

// ── Strip HTML to readable text ───────────────────────────────────
function htmlToText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<nav[\s\S]*?<\/nav>/gi, '')
    .replace(/<header[\s\S]*?<\/header>/gi, '')
    .replace(/<footer[\s\S]*?<\/footer>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ').trim();
}

// ── Fetch and extract text from a single article URL ─────────────
async function fetchArticleText(url, maxChars = 3000) {
  try {
    const res = await safeFetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();
    // Prefer <article> or <main> content
    const mainMatch = html.match(/<(?:article|main)[^>]*>([\s\S]*?)<\/(?:article|main)>/i);
    const raw = mainMatch ? mainMatch[1] : html;
    const text = htmlToText(raw);
    if (text.length < 200) throw new Error('Too little content extracted');
    return { url, text: text.slice(0, maxChars), success: true };
  } catch(e) {
    console.warn(`[WriterAnalyzer] Failed to fetch ${url}: ${e.message}`);
    return { url, text: '', success: false };
  }
}

// ── Analyze a single article chunk for style signals ─────────────
async function analyzeArticleStyle(articleTexts) {
  const combined = articleTexts
    .filter(a => a.success && a.text.length > 200)
    .map((a, i) => `--- Article ${i + 1} ---\n${a.text}`)
    .join('\n\n');

  if (!combined.trim()) {
    throw new Error('No article content could be extracted from the provided URLs');
  }

  const prompt = `You are a writing style analyst. Read these ${articleTexts.filter(a=>a.success).length} articles written by the same person and extract a precise writing fingerprint.

${combined}

Analyze and return ONLY this JSON object (no markdown):
{
  "sentence_style": "Description of typical sentence length and structure. E.g: 'Short punchy sentences, avg 12-15 words. Varies rhythm by mixing 1 short sentence with 1-2 longer ones.'",
  "paragraph_rhythm": "How many sentences per paragraph on average, and how content flows. E.g: '2-3 sentences per paragraph. Never more than 4. New paragraph for each new idea.'",
  "section_opening": "How they open H2 sections. E.g: 'Bold claim or counterintuitive statement. Never starts with a definition. Often opens with a number or specific data point.'",
  "section_closing": "How they close H2 sections. E.g: 'Ends with a practical takeaway sentence. Sometimes teases the next section. Avoids summarising what was just said.'",
  "example_style": "How they use examples and analogies. E.g: 'Uses specific real brand names (Shopify, HubSpot, etc.) not hypotheticals. Examples are 2-4 sentences. Grounds abstractions in concrete scenarios.'",
  "tone": "Overall tone in 2-3 words. E.g: 'Direct, data-driven, no-fluff' or 'Conversational, empathetic, encouraging'",
  "vocabulary": "Vocabulary level and any signature words/phrases they use frequently.",
  "transition_style": "How they move between ideas or sections. E.g: 'Uses a bridge sentence like: That is where X comes in. Or: The problem is not just A — it is B.'",
  "hook_style": "How they open the overall article. E.g: 'Opens with a surprising stat. Never asks a rhetorical question. Problem-first, solution later.'",
  "cta_style": "How they write CTAs and product mentions. E.g: 'Weaves product naturally: When X happens, tools like [Product] let you Y. Never hard-sells.'",
  "signature_phrases": ["up to 5 phrases or patterns this writer uses often"],
  "avoid_patterns": ["up to 5 things this writer never does — e.g. no rhetorical questions, no bullet dumps, no passive voice"],
  "sample_opening": "Copy one strong opening paragraph verbatim from the articles above that best represents their voice.",
  "sample_section_close": "Copy one strong section-closing sentence verbatim from the articles above."
}`;

  const res = await openai.chat.completions.create({
    model:           'gpt-4o-mini',
    temperature:     0.2,
    max_tokens:      1200,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: 'You are a writing style analyst. Return only valid JSON.' },
      { role: 'user',   content: prompt },
    ],
  });

  return JSON.parse(res.choices[0].message.content);
}

// ── Main export: skill up a writer from their blog URLs ───────────
/**
 * skillUpWriter(writer)
 * Fetches all blog_urls, extracts text, builds style profile.
 * Returns { style_profile, posts_analyzed, posts_failed }
 */
async function skillUpWriter(writer) {
  const { blog_urls = [], name } = writer;
  if (!blog_urls.length) throw new Error('No blog URLs provided for this writer');

  console.log(`[WriterAnalyzer] Skill-up for "${name}" — fetching ${blog_urls.length} URLs`);

  // Fetch all in parallel batches of 3
  const BATCH = 3;
  const articleTexts = [];
  for (let i = 0; i < blog_urls.length; i += BATCH) {
    const batch = blog_urls.slice(i, i + BATCH);
    const results = await Promise.allSettled(batch.map(url => fetchArticleText(url)));
    results.forEach(r => {
      if (r.status === 'fulfilled') articleTexts.push(r.value);
      else articleTexts.push({ url: '', text: '', success: false });
    });
    if (i + BATCH < blog_urls.length) await new Promise(r => setTimeout(r, 400));
  }

  const successful = articleTexts.filter(a => a.success);
  const failed     = articleTexts.filter(a => !a.success);
  console.log(`[WriterAnalyzer] Fetched ${successful.length}/${blog_urls.length} articles successfully`);

  if (!successful.length) {
    throw new Error(`Could not fetch any articles. All ${failed.length} URLs failed. Check they are publicly accessible.`);
  }

  // Analyze style — if too many articles, truncate to 5 for token limits
  const styleProfile = await analyzeArticleStyle(successful.slice(0, 5));

  return {
    style_profile:  styleProfile,
    posts_analyzed: successful.length,
    posts_failed:   failed.length,
    analyzed_urls:  successful.map(a => a.url),
  };
}

// ── Build writer voice injection string for GPT prompts ──────────
function buildWriterVoiceBlock(writer) {
  if (!writer || !writer.style_profile) return '';
  const sp = writer.style_profile;

  return `WRITER VOICE PROFILE — "${writer.name}"
You MUST write in this exact writer's voice throughout. Mirror every dimension below:

Sentence Style: ${sp.sentence_style || 'Short, punchy sentences'}
Paragraph Rhythm: ${sp.paragraph_rhythm || '2-3 sentences per paragraph'}
Section Opening Style: ${sp.section_opening || 'Bold claim or counterintuitive statement'}
Section Closing Style: ${sp.section_closing || 'Practical takeaway or teaser to next section'}
Example & Analogy Style: ${sp.example_style || 'Real brand names, specific scenarios'}
Tone: ${sp.tone || 'Direct, data-driven, no-fluff'}
Vocabulary: ${sp.vocabulary || 'Clear, accessible, minimal jargon'}
Transition Style: ${sp.transition_style || 'Bridge sentences between ideas'}
Hook/Intro Style: ${sp.hook_style || 'Problem-first, stat-led opening'}
CTA Style: ${sp.cta_style || 'Woven naturally into prose'}
${sp.signature_phrases?.length ? `Signature Phrases to Mirror: ${sp.signature_phrases.join(' | ')}` : ''}
${sp.avoid_patterns?.length ? `Patterns This Writer NEVER Uses: ${sp.avoid_patterns.join(' | ')}` : ''}
${sp.sample_opening ? `\nVoice Reference — Opening they wrote:\n"${sp.sample_opening}"` : ''}
${sp.sample_section_close ? `\nVoice Reference — Section close they wrote:\n"${sp.sample_section_close}"` : ''}

This is not optional. Every sentence must feel like it was written by ${writer.name}, not by a generic AI.`;
}

module.exports = { skillUpWriter, buildWriterVoiceBlock, fetchArticleText };
