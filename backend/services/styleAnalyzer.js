/**
 * styleAnalyzer.js
 * Fetches WordPress posts and uses GPT-4o to extract a comprehensive
 * style profile: tone, structure, vocabulary, CTA patterns, etc.
 * The profile is saved to the DB and injected into every future generation prompt.
 */

const OpenAI = require('openai');
const wpService = require('./wordpress');
const db = require('../database');

let _openaiClient = null;
function getOpenAIClient() {
  if (_openaiClient) return _openaiClient;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error('OPENAI_API_KEY is missing. Set it in backend/.env and restart the backend server.');
  }
  _openaiClient = new OpenAI({ apiKey });
  return _openaiClient;
}

// ──────────────────────────────────────────────
// Main: fetch posts → analyse → save profile
// ──────────────────────────────────────────────
async function analyzeWordPressStyle() {
  // 1. Fetch up to 20 published posts
  const posts = await wpService.fetchPosts({ perPage: 20, status: 'publish' });
  if (!posts.length) throw new Error('No published posts found on the WordPress site.');

  // 2. Sample up to 5 full posts (to stay within token limits)
  const sample = posts.slice(0, 5);
  const postSamples = sample.map((p, i) => `--- POST ${i + 1}: "${p.title}" ---\n${p.content.slice(0, 1500)}`).join('\n\n');

  // 3. Basic stats (no AI needed)
  const avgWordCount = Math.round(posts.reduce((s, p) => s + p.content.split(/\s+/).length, 0) / posts.length);

  // 4. AI style analysis
  const prompt = `Analyse these ${sample.length} blog posts and extract a precise writing style guide.

${postSamples}

Return a JSON object with EXACTLY these fields:
{
  "tone": "1-sentence description of the overall tone (e.g. 'Professional and conversational, balancing technical accuracy with approachability')",
  "vocabulary_level": "1 sentence (e.g. 'Accessible but professional; avoids heavy jargon, uses industry terms when necessary')",
  "heading_structure": "How headings are typically used (e.g. 'H2 for main sections, H3 for subtopics, bold for key terms')",
  "intro_style": "How posts typically start (e.g. 'Leads with a problem statement or question, then immediately explains the solution')",
  "paragraph_length": "Typical paragraph size (e.g. '2-4 sentences; uses line breaks liberally for readability')",
  "cta_style": "How calls-to-action are written (e.g. 'Action-oriented, first-person plural: We, Let us; CTA placed at end with urgency')",
  "common_phrases": ["3-5 phrases or patterns that appear frequently across posts"],
  "content_summary": "A 3-4 sentence comprehensive style guide that can be injected verbatim into an AI prompt to replicate this exact writing style. Be specific."
}`;

  const res = await getOpenAIClient().chat.completions.create({
    model: 'gpt-4o',
    messages: [{ role: 'user', content: prompt }],
    temperature: 0.2,
    max_tokens: 800,
    response_format: { type: 'json_object' },
  });

  const analysis = JSON.parse(res.choices[0].message.content);

  // 5. Persist
  const profile = db.setStyleProfile({
    ...analysis,
    avg_word_count: avgWordCount,
    posts_analyzed: posts.length,
    analyzed_at: new Date().toISOString(),
  });

  return profile;
}

// ──────────────────────────────────────────────
// Build style instructions string for AI prompts
// ──────────────────────────────────────────────
function buildStyleInstructions() {
  const sp = db.getStyleProfile();
  if (!sp.analyzed_at) return ''; // no profile yet

  return `WRITING STYLE GUIDE (extracted from existing published content — match this exactly):
Tone: ${sp.tone}
Vocabulary: ${sp.vocabulary_level}
Headings: ${sp.heading_structure}
Intro style: ${sp.intro_style}
Paragraph length: ${sp.paragraph_length}
CTA style: ${sp.cta_style}
Common phrases/patterns: ${sp.common_phrases?.join(', ') || 'none'}

${sp.content_summary}`;
}

module.exports = { analyzeWordPressStyle, buildStyleInstructions };
