/**
 * openai.js — GPT-4o powered generation, auto-update, and FAQ answer
 * All prompts now inject:
 *  1. Company knowledge base (RAG)
 *  2. Style profile (learned from WordPress posts)
 *  3. Product config (name, features, audience)
 */

const OpenAI = require('openai');
const db = require('../database');
const { buildStyleInstructions } = require('./styleAnalyzer');

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// ──────────────────────────────────────────────
// Build enriched system context
// ──────────────────────────────────────────────
function buildSystemContext(keywords = []) {
  const ragContext      = db.fetchContextForRAG(keywords);
  const styleGuide      = buildStyleInstructions();
  const productCfg      = db.getProductConfig();
  const urlSourceCtx    = db.fetchUrlSourcesContext(); // Skill Up: learned URL sources

  const productContext = productCfg.name
    ? `PRODUCT CONTEXT:\nName: ${productCfg.name}\nDescription: ${productCfg.description}\nKey Features: ${productCfg.features}\nTarget Audience: ${productCfg.target_audience}`
    : '';

  const parts = [
    'You are SmartWrite AI — an expert content strategist and writer for SaaS product companies.',
    'Ground all content in the company knowledge base provided. Never fabricate facts.',
    productContext,
    ragContext ? `COMPANY KNOWLEDGE BASE:\n${ragContext}` : '',
    urlSourceCtx ? `SKILL UP — LEARNED SOURCES (style, product, and competitor intelligence from URLs the admin provided):\n${urlSourceCtx}` : '',
    styleGuide ? styleGuide : '',
  ].filter(Boolean);

  return parts.join('\n\n');
}

// ──────────────────────────────────────────────
// 1. Content Generation (style-aware, type-specific)
// ──────────────────────────────────────────────
async function generateContent({ productName, features, targetAudience, contentType, keywords = [], tone, featureContext = '', extraMeta = {} }) {
  const systemPrompt = buildSystemContext([productName, ...keywords]);
  const userPrompt   = buildTypePrompt({ productName, features, targetAudience, contentType, tone, featureContext, extraMeta });

  const res = await openai.chat.completions.create({
    model: 'gpt-4o',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user',   content: userPrompt },
    ],
    temperature: 0.65,
    max_tokens: 2200,
  });
  return res.choices[0].message.content;
}

// ──────────────────────────────────────────────
// Type-specific prompt builder
// ──────────────────────────────────────────────
function buildTypePrompt({ productName, features, targetAudience, contentType, tone, featureContext, extraMeta }) {
  const toneLine = tone && !tone.toLowerCase().includes('wordpress') ? `Tone: ${tone}` : 'Use the writing style guide above exactly.';

  // ── BLOG ─────────────────────────────────────
  if (contentType === 'blog') {
    const { topic, ctaGoal, length, keyPoints } = extraMeta;
    const wordTarget = length === 'short' ? '~500 words' : length === 'long' ? '~1500 words' : '~900 words';
    return `Write a complete, publish-ready blog post.

TOPIC: ${topic || productName}
PRODUCT: ${productName}
KEY POINTS TO COVER:
${keyPoints || features || '(write what is most relevant to the topic)'}

TARGET AUDIENCE: ${targetAudience}
${toneLine}
TARGET LENGTH: ${wordTarget}
${featureContext ? `ANNOUNCEMENT CONTEXT: ${featureContext}` : ''}
${ctaGoal ? `CTA GOAL: ${ctaGoal}` : ''}

STRUCTURE TO FOLLOW:
1. H1 title — compelling, SEO-friendly, speaks directly to the audience
2. Introduction (1-2 paragraphs) — open with the problem or a hook. Briefly state what the post covers.
3. 3-4 H2 sections — each with 2-4 paragraphs of substantive body copy. Use H3 sub-points where helpful.
4. Conclusion (1 paragraph) — summarise the key takeaway
5. CTA section — clear, action-oriented call to action aligned with the CTA goal above

Output clean Markdown only. No meta-commentary.`;
  }

  // ── DOCUMENTATION ────────────────────────────
  if (contentType === 'documentation') {
    const { prerequisites, steps, codeExamples, warnings, versionInfo } = extraMeta;
    return `Write complete technical documentation for the following feature.

FEATURE NAME: ${productName}
DESCRIPTION: ${features || '(describe based on the steps below)'}
TARGET USER: ${targetAudience}
${versionInfo ? `VERSION / PLATFORM: ${versionInfo}` : ''}

STRUCTURE TO FOLLOW:
1. H1 title — "Feature Name — How to [action]" format
2. Overview (1 short paragraph) — what this feature does and why it matters
3. ## Prerequisites${prerequisites ? `\n${prerequisites}` : '\n- List all requirements the user must meet before starting'}
4. ## Step-by-Step Guide
${steps}
   - Number each step clearly
   - Use inline code formatting for commands, file paths, UI elements (e.g. \`Settings → WordPress\`)
   - Add a brief explanation after each step
5. ${codeExamples ? `## Code Examples\n\`\`\`\n${codeExamples}\n\`\`\`` : '## Code Example (if applicable)\n- Include a realistic code snippet'}
6. ${warnings ? `## Important Notes\n${warnings}` : '## Troubleshooting\n- Include 2-3 common issues and solutions'}

Output clean Markdown only. No meta-commentary.`;
  }

  // ── LANDING PAGE ─────────────────────────────
  if (contentType === 'landing_page') {
    const { painPoints, socialProof, ctaText, ctaUrgency, heroDirection } = extraMeta;
    const benefits = features.split('\n').filter(Boolean);
    const urgencyNote = ctaUrgency === 'high' ? 'Make the CTA urgent (limited time, don\'t miss out, act now).' : ctaUrgency === 'moderate' ? 'Add a soft sense of urgency to the CTA.' : 'Keep the CTA direct and confident without pressure.';

    return `Write complete landing page copy for the following product.

PRODUCT: ${productName}
TARGET AUDIENCE: ${targetAudience}
${toneLine}
${heroDirection ? `HERO ANGLE / DIRECTION: ${heroDirection}` : ''}

BENEFITS TO HIGHLIGHT:
${benefits.map((b, i) => `${i + 1}. ${b}`).join('\n')}

${painPoints ? `PAIN POINTS TO ADDRESS:\n${painPoints}` : ''}
${socialProof ? `SOCIAL PROOF / CREDIBILITY:\n${socialProof}` : ''}
${ctaText ? `PRIMARY CTA TEXT: "${ctaText}"` : ''}
${urgencyNote}

STRUCTURE TO FOLLOW:
1. ## Hero Section
   - Headline: punchy, benefit-first, max 10 words
   - Sub-headline: 1-2 sentences expanding on the headline
   - Hero CTA button text

2. ## Problem Statement
   - 2-3 sentences describing the exact pain this product solves
   - Speak directly to the target audience's daily frustrations

3. ## Key Features / Benefits  (3 blocks)
   For each benefit write:
   - **Feature Label** (3-5 words)
   - 2-sentence description of what it does and why it matters

4. ## How It Works (optional — include if the product needs explaining)
   - 3 numbered steps, one line each

5. ## Social Proof
   - 2 fictional-but-realistic customer quotes in the format: "Quote text" — Name, Title at Company
   ${socialProof ? `- Also reference: ${socialProof}` : ''}

6. ## CTA Section
   - Closing headline (1 line)
   - 1-sentence sub-text
   - CTA button: "${ctaText || 'Get Started Free'}"

Output clean Markdown only. No meta-commentary.`;
  }

  // ── FAQ ──────────────────────────────────────
  return `Answer this support question in 2-4 clear, accurate sentences.
Question: ${productName}
Context: ${features}
Output plain text only.`;
}

// ──────────────────────────────────────────────
// 2. Content Auto-Update
// ──────────────────────────────────────────────
async function updateContent({ existingContent, featureChanges, productName }) {
  const systemPrompt = buildSystemContext([productName]);

  const userPrompt = `You are auditing and updating existing content based on new feature changes.

RULES:
- Detect ONLY the sections that are factually outdated given the changes below
- Rewrite ONLY those sections. Leave everything else exactly as-is
- Preserve the exact heading structure, tone, and style of the original
- Do NOT add new sections unless the feature change explicitly requires it

EXISTING CONTENT:
${existingContent}

NEW FEATURE CHANGES:
${featureChanges}

Return ONLY this JSON (no markdown wrapper):
{
  "outdated_sections": ["exact titles or opening phrases of sections that were outdated"],
  "changes_summary": "1-2 sentence plain English summary of what was updated and why",
  "updated_content": "the complete updated article in Markdown"
}`;

  const res = await openai.chat.completions.create({
    model: 'gpt-4o',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user',   content: userPrompt },
    ],
    temperature: 0.3,
    max_tokens: 3500,
    response_format: { type: 'json_object' },
  });

  try {
    return JSON.parse(res.choices[0].message.content);
  } catch {
    return { outdated_sections: [], changes_summary: 'Content updated.', updated_content: res.choices[0].message.content };
  }
}

// ──────────────────────────────────────────────
// 3. Bulk scan: is THIS post affected by the change?
// ──────────────────────────────────────────────
async function checkPostAffected({ postTitle, postContent, featureChanges }) {
  const res = await openai.chat.completions.create({
    model: 'gpt-4o',
    messages: [{
      role: 'user',
      content: `Does this blog post need to be updated based on the feature changes below?

POST TITLE: ${postTitle}
POST CONTENT (first 800 chars): ${postContent.slice(0, 800)}

FEATURE CHANGES:
${featureChanges}

Return JSON: { "affected": true/false, "reason": "1 sentence explanation" }`,
    }],
    temperature: 0.1,
    max_tokens: 100,
    response_format: { type: 'json_object' },
  });
  try { return JSON.parse(res.choices[0].message.content); }
  catch { return { affected: false, reason: 'Could not determine' }; }
}

// ──────────────────────────────────────────────
// 4. AI-Suggested FAQ Answer
// ──────────────────────────────────────────────
async function suggestFAQAnswer(question) {
  const context = db.fetchContextForRAG(question.split(' '));
  const res = await openai.chat.completions.create({
    model: 'gpt-4o',
    messages: [
      { role: 'system', content: `Helpful support assistant. Answer from the knowledge base only (2-4 sentences).\n\nKNOWLEDGE BASE:\n${context}` },
      { role: 'user', content: question },
    ],
    temperature: 0.3,
    max_tokens: 300,
  });
  return res.choices[0].message.content;
}

// ──────────────────────────────────────────────
// 5. Blog Image — Pexels free stock photo API
//    Falls back to picsum.photos if no API key
// ──────────────────────────────────────────────
async function generateBlogImage({ title, contentType = 'blog', productName }) {
  // Extract 2-3 search keywords from the title using gpt-4o-mini (cheap)
  const kwRes = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    temperature: 0.3,
    max_tokens: 30,
    messages: [{
      role: 'user',
      content: `Give 2-3 search keywords (comma separated, no quotes) for a stock photo that would make a great hero image for this blog post. Keywords must be generic, visual, and photo-searchable.\n\nTitle: "${title}"\nContent type: ${contentType}\nProduct: ${productName || 'SaaS software'}\n\nReturn ONLY the keywords, nothing else.`,
    }],
  });
  const keywords = kwRes.choices[0].message.content.trim().replace(/"/g, '').replace(/\n/g, ' ');

  // Try Pexels free API (https://www.pexels.com/api/ — free, no billing)
  const pexelsKey = process.env.PEXELS_API_KEY;
  if (pexelsKey) {
    try {
      const query = encodeURIComponent(keywords);
      const resp  = await fetch(`https://api.pexels.com/v1/search?query=${query}&per_page=5&orientation=landscape`, {
        headers: { Authorization: pexelsKey },
      });
      if (resp.ok) {
        const data = await resp.json();
        const photo = data.photos?.[0];
        if (photo) {
          return {
            url:      photo.src.large2x || photo.src.large,
            credit:   `Photo by ${photo.photographer} on Pexels`,
            keywords,
            source:   'pexels',
          };
        }
      }
    } catch (e) { console.warn('[image] Pexels fetch failed, using fallback:', e.message); }
  }

  // Free fallback — picsum.photos (beautiful random photos, no API key needed)
  // Use a deterministic seed from the title so the same post always gets the same image
  const seed = Math.abs(title.split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 0)) % 1000;
  return {
    url:     `https://picsum.photos/seed/${seed}/1792/1024`,
    credit:  'Photo from Unsplash via Lorem Picsum (free)',
    keywords,
    source:  'picsum',
  };
}

// ──────────────────────────────────────────────
// 6. Auto-learn: extract KB entry from a new article
//    Uses gpt-4o-mini (very cheap) to keep costs low
// ──────────────────────────────────────────────
async function extractKnowledgeFromArticle({ title, content, contentType }) {
  try {
    const res = await openai.chat.completions.create({
      model: 'gpt-4o-mini',   // cheap model — ~$0.00015/1K tokens
      temperature: 0.2,
      max_tokens: 350,
      messages: [{
        role: 'user',
        content: `Extract a concise knowledge base entry from this article.

TITLE: ${title}
TYPE: ${contentType}
CONTENT (first 2000 chars):
${content.slice(0, 2000)}

Return ONLY this JSON:
{"summary":"2-3 sentence factual summary","key_facts":"key points as short bullet lines","kb_type":"product|brand|features|audience|other"}`,
      }],
      response_format: { type: 'json_object' },
    });
    const data = JSON.parse(res.choices[0].message.content);
    return {
      title:   `[Auto] ${title}`,
      content: `${data.summary}\n\n${data.key_facts}`,
      type:    ['product','brand','features','audience','other'].includes(data.kb_type) ? data.kb_type : 'other',
      tags:    ['auto-learned', contentType],
    };
  } catch { return null; }
}

// ──────────────────────────────────────────────
// 7. AI Correction — fix a draft based on admin instruction
//    Optionally targets a specific section, or fixes the whole piece
// ──────────────────────────────────────────────
async function correctContent({ content, instruction, selectedSection = '' }) {
  const systemPrompt = buildSystemContext();

  const sectionNote = selectedSection
    ? `Focus specifically on the section titled or beginning with: "${selectedSection}". Rewrite only that section while keeping everything else exactly the same.`
    : 'Apply the correction across the entire document as needed.';

  const userPrompt = `You are editing an existing draft based on admin feedback.

ADMIN INSTRUCTION:
${instruction}

${sectionNote}

CURRENT DRAFT:
${content}

Rules:
- Apply ONLY what the admin instruction requests — do not rewrite unrelated sections
- Preserve the exact heading structure, style, and Markdown formatting
- Return ONLY the corrected full Markdown content, no commentary, no explanation wrapper`;

  const res = await openai.chat.completions.create({
    model: 'gpt-4o',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user',   content: userPrompt },
    ],
    temperature: 0.4,
    max_tokens: 3000,
  });
  return res.choices[0].message.content;
}

// ──────────────────────────────────────────────
// 8. Add Section — write a brand-new section and insert it
// ──────────────────────────────────────────────
async function addContentSection({ content, sectionTitle, description = '', insertAfter = '' }) {
  const systemPrompt = buildSystemContext();

  const insertNote = insertAfter
    ? `Insert the new section IMMEDIATELY AFTER the section with heading: "${insertAfter}"`
    : 'Append the new section at the END of the document, before any final CTA or conclusion if present.';

  const userPrompt = `You are adding a new section to an existing draft.

NEW SECTION TITLE: ${sectionTitle}
${description ? `SECTION DESCRIPTION / CONTEXT: ${description}` : ''}

${insertNote}

EXISTING DRAFT:
${content}

Rules:
- Write the new section as a ## H2 heading with 2-4 well-written paragraphs
- Match the tone, style, and Markdown formatting of the existing document exactly
- Return ONLY the complete updated Markdown document (existing content + new section inserted), no commentary`;

  const res = await openai.chat.completions.create({
    model: 'gpt-4o',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user',   content: userPrompt },
    ],
    temperature: 0.5,
    max_tokens: 3500,
  });
  return res.choices[0].message.content;
}

module.exports = { generateContent, updateContent, checkPostAffected, suggestFAQAnswer, generateBlogImage, extractKnowledgeFromArticle, correctContent, addContentSection };
