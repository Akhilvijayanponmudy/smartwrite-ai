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
const { buildWriterVoiceBlock }  = require('./writerAnalyzer');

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

function asArray(value) {
  if (Array.isArray(value)) return value;
  if (value == null) return [];
  if (typeof value === 'object') return Object.values(value);
  return [];
}

function asStringArray(value) {
  if (Array.isArray(value)) return value.filter(v => typeof v === 'string');
  if (typeof value === 'string') return [value];
  return [];
}

function cleanText(v) {
  return (typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim();
}

// ──────────────────────────────────────────────
// Build enriched system context
// ──────────────────────────────────────────────
function buildSystemContext(keywords = []) {
  const ragContext      = db.fetchContextForRAG(keywords);
  const styleGuide      = buildStyleInstructions();
  const productCfg      = db.getProductConfig();
  const urlSourceCtx    = db.fetchUrlSourcesContext();
  const brandGuidelines = db.getBrandGuidelines();

  const productContext = productCfg.name
    ? `PRODUCT CONTEXT:\nName: ${productCfg.name}\nDescription: ${productCfg.description}\nKey Features: ${productCfg.features}\nTarget Audience: ${productCfg.target_audience}`
    : '';

  const brandGuidelinesBlock = brandGuidelines.raw_text?.trim()
    ? `BRAND GUIDELINES (MANDATORY — apply these rules to every piece of content without exception):\n${brandGuidelines.raw_text.slice(0, 6000)}`
    : '';

  const parts = [
    'You are SmartWrite AI — an expert content strategist and writer for SaaS product companies.',
    'Ground all content in the company knowledge base provided. Never fabricate facts.',
    productContext,
    brandGuidelinesBlock,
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

  const res = await getOpenAIClient().chat.completions.create({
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
    const {
      topicOfferGoal = '',
      coreProblem = '',
      painPoints = '',
      socialProof = '',
      references = '',
      ctaText,
      heroDirection = '',
      designReferenceUrl = '',
      landingImages = '',
      primaryColors = [],
      landingGuidelinesText = '',
      stitchMode = false,
    } = extraMeta;
    const savedLanding = db.getLandingPageGuidelines?.() || {};
    const mergedDesignRef = designReferenceUrl || savedLanding.design_reference_url || '';
    const mergedColors = Array.isArray(primaryColors) && primaryColors.length
      ? primaryColors
      : (Array.isArray(savedLanding.primary_colors) ? savedLanding.primary_colors : []);
    const mergedSecondaryColor = savedLanding.secondary_color || '';
    const mergedCtaButtonColor = savedLanding.cta_button_color || '';
    const mergedLandingGuidelines = landingGuidelinesText || savedLanding.raw_text || '';
    const mergedLogoUrl = savedLanding.logo_url || '';
    const mergedLogoAsset = savedLanding.logo_asset || null;
    const mergedLogoNotes = savedLanding.logo_notes || '';
    const savedImageNotes = Array.isArray(savedLanding.reference_images)
      ? savedLanding.reference_images
          .map((img, i) => `${i + 1}. ${img.filename || 'reference-image'}: ${img.extracted_notes || ''}`)
          .join('\n')
      : '';
    const savedImageAssets = Array.isArray(savedLanding.reference_images)
      ? savedLanding.reference_images
          .flatMap(img => (Array.isArray(img.image_assets) ? img.image_assets : []))
          .map(x => String(x || '').trim())
          .filter(Boolean)
      : [];
    const benefits = features.split('\n').filter(Boolean);
    const primaryCta = ctaText || 'Get Started Free';

    return `You are building a WEBSITE HOMEPAGE / LANDING PAGE as real HTML.
${stitchMode ? 'Generation mode: STITCH-STYLE (high-fidelity, design-system-driven UI output).' : ''}

CRITICAL OUTPUT RULES:
- Return only a complete HTML document.
- First line must be exactly: <!DOCTYPE html>
- Must include <html>, <head>, <body>, and a <style> block in <head>.
- Never ask follow-up questions.
- Never return checklist text, plan text, markdown, or explanations.

Use this context:
- Product: ${productName}
- Audience: ${targetAudience}
- Topic / offer / goal: ${topicOfferGoal || '(not provided)'}
- Core problem: ${coreProblem || painPoints || '(not provided)'}
- Key benefits:
${benefits.map((b, i) => `${i + 1}. ${b}`).join('\n') || '- (not provided)'}
- Social proof: ${socialProof || '(not provided)'}
- Reference pages: ${references || '(none)'}
- Design / Figma reference: ${mergedDesignRef || '(none)'}
- Landing reference images (use these when Figma is not available): ${landingImages || '(none provided)'}
- Primary colors (must use these hex codes as first preference): ${mergedColors.length ? mergedColors.join(', ') : '(not provided)'}
- Secondary color: ${mergedSecondaryColor || '(not provided)'}
- CTA button color (use this for all primary CTA buttons): ${mergedCtaButtonColor || '(not provided)'}
- Saved landing-page design guidelines (always apply):
${mergedLandingGuidelines || '(none)'}
- Logo reference: ${mergedLogoAsset?.filename ? `uploaded local logo (${mergedLogoAsset.filename})` : (mergedLogoUrl || '(not provided)')}
- Logo usage notes: ${mergedLogoNotes || '(none)'}
- Saved landing reference image notes (auto-extracted from uploads):
${savedImageNotes || '(none)'}
- Reusable image assets from landing design references:
${savedImageAssets.length ? savedImageAssets.map((a, i) => `${i + 1}. ${a}`).join('\n') : '(none)'}
- Hero direction: ${heroDirection || '(none)'}
- CTA label (use exactly this text on all CTA buttons): ${primaryCta}
- Tone: ${toneLine}

Build a conversion-focused homepage with these sections in this order:
1. Sticky nav (logo placeholder + CTA only)
2. Hero
3. Social proof bar
4. Problem
5. Features / solution
6. How it works
7. Testimonials (minimum 3 cards)
8. FAQ (minimum 5 items, stacked list)
9. Final CTA

Implementation requirements:
- Fully responsive with media queries.
- Use semantic HTML and clear section ids.
- Keep all CSS inside the <style> block.
- Use placeholder images with descriptive alt text.
- Add a detailed IMAGE PROMPT HTML comment above each <img>.
- Include the brand logo in nav/hero using the provided logo URL when available; otherwise use a clear logo placeholder.
- Reflect the extracted "image assets" in the visual direction for hero/feature/testimonial imagery.
- Keep CTA buttons visually identical across the page.
- Add a one-line trust signal near each CTA.
- No outbound navigation links.
- If a design/Figma reference is provided, mirror its layout rhythm and spacing patterns while preserving conversion best practices.
- If Figma/design link is not provided, use the landing reference images as the primary visual/layout guidance.
- If primary colors are provided, use them consistently for CTA, accents, backgrounds, and text contrast choices.
- Use secondary color for supporting backgrounds/cards where appropriate.
- Use CTA button color for every primary CTA button, including hover-state derivations.
${stitchMode ? '- Emulate Stitch-like output quality: crisp component hierarchy, clear spacing system, production-ready visual polish, and consistent design language.' : ''}

At top of the file include this HTML comment block:
LANDING PAGE BUILD SUMMARY with topic, goal, audience, CTA, section ids, colors used, fonts used, image count.

Return only the final HTML document.`;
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

  const res = await getOpenAIClient().chat.completions.create({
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
  const res = await getOpenAIClient().chat.completions.create({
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
  const res = await getOpenAIClient().chat.completions.create({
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
  const kwRes = await getOpenAIClient().chat.completions.create({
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

  // Free fallback — loremflickr.com (keyword-based stock photos, no API key needed)
  // Encodes the AI-extracted keywords so the image is contextually relevant to the blog topic
  const safeKeywords = keywords
    .split(',')
    .map(k => k.trim().toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, '+'))
    .filter(Boolean)
    .slice(0, 2)
    .join(',');
  const flickrUrl = `https://loremflickr.com/1200/630/${encodeURIComponent(safeKeywords)}/all`;
  return {
    url:     flickrUrl,
    credit:  'Photo via LoremFlickr (CC licensed stock photos)',
    keywords,
    source:  'loremflickr',
  };
}

// ──────────────────────────────────────────────
// 6. Auto-learn: extract KB entry from a new article
//    Uses gpt-4o-mini (very cheap) to keep costs low
// ──────────────────────────────────────────────
async function extractKnowledgeFromArticle({ title, content, contentType }) {
  try {
    const res = await getOpenAIClient().chat.completions.create({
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

  const res = await getOpenAIClient().chat.completions.create({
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

  const res = await getOpenAIClient().chat.completions.create({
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

// ──────────────────────────────────────────────
// 9. Generate content from an approved SEO Article Plan
//    Follows the SEO Article Writer Agent Master Instructions (v2)
// ──────────────────────────────────────────────
async function generateFromPlan(planInput, writerIdOrObj = null) {
  // Accept either the raw article_plan JSON or a wrapper { article_plan, topic, search_intent }
  const ap   = (planInput && planInput.article_plan) ? planInput.article_plan : (planInput || {});
  const meta  = (planInput && planInput.article_plan) ? planInput : {};

  // ── Resolve writer voice profile ─────────────────────────────────
  let writer = null;
  if (writerIdOrObj) {
    writer = typeof writerIdOrObj === 'string'
      ? db.getWriterById(writerIdOrObj)
      : writerIdOrObj;
  }
  // Also check if plan itself has a writer_id stored
  if (!writer && meta.writer_id) writer = db.getWriterById(meta.writer_id);
  if (!writer && ap.writer_id)   writer = db.getWriterById(ap.writer_id);
  const writerVoiceBlock = writer?.style_profile ? buildWriterVoiceBlock(writer) : '';
  const keywords = asStringArray(ap.target_keywords);

  // ── Build full RAG + style context (Step 1 & 2 of master instructions) ────────
  const ragContext   = buildSystemContext(keywords.slice(0, 6));
  const productCfg   = db.getProductConfig();
  const productName  = productCfg?.name  || 'our product';
  const productUrl   = productCfg?.website || '#';

  // ── Approved items ───────────────────────────────────────────────────────────
  const selectedTitle = (asArray(ap.title_options)).find(t => t.approved !== false && cleanText(t.title))?.title
    || meta.topic || ap.topic || 'Untitled';

  const metaDescOpts  = asArray(ap.meta_description_options);
  const selectedMeta = cleanText((metaDescOpts.find(m => m.approved !== false && cleanText(m.description || m.meta_description)) || {}).description
    || (metaDescOpts.find(m => m.approved !== false && cleanText(m.description || m.meta_description)) || {}).meta_description)
    || cleanText(`Learn ${selectedTitle} with practical steps, real examples, and expert-backed strategies you can apply immediately.`);

  let approvedH2s = asArray(ap.h2_sections).filter(h => h && h.approved !== false && cleanText(h.heading));
  if (!approvedH2s.length) {
    approvedH2s = [
      { id: 'h2-001', heading: `Why ${selectedTitle} Matters`, brief: 'Set context and stakes.', content_type: 'intro', word_count_target: 220, approved: true },
      { id: 'h2-002', heading: 'Core Concepts', brief: 'Explain foundations with plain examples.', content_type: 'educational', word_count_target: 260, approved: true },
      { id: 'h2-003', heading: 'Step-by-Step Framework', brief: 'Give actionable execution steps.', content_type: 'how_to', word_count_target: 320, approved: true },
      { id: 'h2-004', heading: 'Common Mistakes', brief: 'Show errors and fixes.', content_type: 'pitfalls', word_count_target: 240, approved: true },
      { id: 'h2-005', heading: 'Best Practices', brief: 'Summarize proven methods.', content_type: 'best_practices', word_count_target: 260, approved: true },
      { id: 'h2-006', heading: 'Final Takeaways', brief: 'Close with next actions.', content_type: 'conclusion', word_count_target: 180, approved: true },
    ];
  }
  const approvedFAQs    = asArray(ap.faqs || ap.faq_section).filter(f => f && f.approved !== false);
  const approvedStats   = asArray(ap.statistics).filter(s => s && s.approved !== false);
  const approvedCases   = asArray(ap.case_studies).filter(c => c && c.approved !== false);
  const approvedExperts = asArray(ap.expert_insights).filter(e => e && e.approved !== false);
  const approvedEntities= asArray(ap.entities || ap.entity_seo).filter(e => e && e.approved !== false);
  const eeat            = ap.eeat_recommendations || {};
  const wordTarget      = ap.target_word_count || '1500–2000';
  const searchIntent    = meta.search_intent || ap.search_intent || 'Informational';

  // ── SERP reference links (from research phase) ──────────────────────────────
  const serpLinks = asArray(ap._serp_results).slice(0, 10);
  const serpLinksBlock = serpLinks.length
    ? `RESEARCH LINKS (use the strongest insights from these when relevant; cite authoritative external sources with Markdown links):\n${serpLinks.map(r => `- [${r.title || r.url}](${r.url}) — ~${r.word_count || 0} words`).join('\n')}`
    : '';
  const researchInsightsBlock = serpLinks.length
    ? serpLinks.slice(0, 6).map((r, i) => `${i + 1}. ${r.title || r.url} | Gap: ${r.gap || 'n/a'} | Opportunity: ${r.opportunity || 'n/a'} | URL: ${r.url}`).join('\n')
    : '';

  // Internal link candidates from learned URL sources + product site
  const productHost = (() => { try { return new URL(productUrl).hostname; } catch { return ''; } })();
  const urlSources = db.getUrlSources ? db.getUrlSources() : [];
  const internalLinks = [
    ...(productUrl && productUrl !== '#' ? [{ url: productUrl, label: productName || 'Product site' }] : []),
    ...urlSources
      .filter(s => {
        if (!s?.url) return false;
        try {
          const h = new URL(s.url).hostname;
          return productHost && h === productHost;
        } catch { return false; }
      })
      .map(s => ({ url: s.url, label: cleanText(s.title || s.label || s.url) })),
  ]
    .filter((x, i, arr) => x.url && arr.findIndex(y => y.url === x.url) === i)
    .slice(0, 20);
  const internalLinksBlock = internalLinks.length
    ? internalLinks.map((l, i) => `${i + 1}. ${l.label} — ${l.url}`).join('\n')
    : `${productName} homepage — ${productUrl}`;

  // ── Intro stat (first approved, unmapped stat for PAS hook) ─────────────────
  const introStat = approvedStats.find(s => !s.maps_to_h2 || s.maps_to_h2 === 'general') || approvedStats[0];

  // ── Build per-section instructions ──────────────────────────────────────────
  const sectionInstructions = approvedH2s.map((h, i) => {
    const sStats   = approvedStats.filter(s => s.maps_to_h2 === h.id);
    const sCases   = approvedCases.filter(c => c.maps_to_h2 === h.id);
    const sExperts = approvedExperts.filter(e => e.maps_to_h2 === h.id);
    const needsImg = h.image?.needed === true;

    let block = `\n### Section ${i + 1} — H2: "${h.heading}"`;
    block += `\n  Brief: ${h.brief || 'Cover thoroughly'}`;
    block += `\n  Type: ${h.content_type || 'educational'} | Target: ~${h.word_count_target || 300} words`;

    const approvedH3 = asArray(h.h3_subsections).filter(x => x && x.approved !== false);
    if (approvedH3.length) block += `\n  Sub-sections (use ### headings): ${approvedH3.map(x => x.heading).join(' | ')}`;
    if (needsImg) block += `\n  IMAGE PLACEHOLDER required — insert after opening sentence: ![Image: ${h.image?.description || h.heading}](image-placeholder)\n  *[Caption: ${h.image?.description || h.heading}]*`;
    const internal = internalLinks.length ? internalLinks[i % internalLinks.length] : null;
    if (internal) block += `\n  INTERNAL LINK required in this H2 (exactly one): [${internal.label}](${internal.url})`;
    if (sStats.length) {
      const link = sStats[0].source_url || sStats[0].url || '';
      block += `\n  Stat to use (after context, never leading): "${sStats[0].statistic}" — Source: ${sStats[0].source || 'authoritative source'}${link ? ` (${link})` : ''}`;
      block += `\n  Citation rule: include a Markdown external link for this stat in the same paragraph.`;
    }
    if (sCases.length) {
      const link = sCases[0].source_url || sCases[0].url || '';
      block += `\n  Case study (weave naturally into prose): ${sCases[0].headline} | Result: ${sCases[0].result} | Industry: ${sCases[0].industry || 'n/a'}${link ? ` | Source URL: ${link}` : ''}`;
      block += `\n  Citation rule: include a Markdown external link for this case study.`;
    }
    if (sExperts.length) {
      const link = sExperts[0].source_url || sExperts[0].url || '';
      block += `\n  Expert insight (weave naturally): "${sExperts[0].quote}" — ${sExperts[0].expert_name}, ${sExperts[0].title || ''}, ${sExperts[0].company || ''}${link ? ` | Source URL: ${link}` : ''}`;
      block += `\n  Citation rule: include a Markdown external link to the quote/interview source.`;
    }
    block += `\n  Closing: End with a takeaway, teaser to next section, or rhetorical question — NOT a summary header.`;
    return block;
  }).join('\n');

  // ── FAQ block ────────────────────────────────────────────────────────────────
  const faqBlock = approvedFAQs.length
    ? approvedFAQs.map(f => `Q: ${f.question}\nAnswer hint (write 2-5 full sentences in writer voice): ${f.answer || f.answer_hint || ''}`).join('\n\n')
    : '';

  // ── Entity block ─────────────────────────────────────────────────────────────
  const entityBlock = approvedEntities.length
    ? approvedEntities.map(e => {
        const name = typeof e === 'string' ? e : (e.entity || e.name || '');
        const desc = typeof e === 'object' ? (e.relevance || e.description || '') : '';
        return `- ${name}${desc ? ': ' + desc : ''} — On first mention give full name + one-line context`;
      }).join('\n')
    : '';

  // ── EEAT signals ─────────────────────────────────────────────────────────────
  const eeatBlock = [
    `Experience: ${eeat.experience || 'Include practical real-world examples'}`,
    `Expertise: ${eeat.expertise || 'Cite authoritative sources and specific data'}`,
    `Authoritativeness: ${eeat.authoritativeness || 'Name primary sources, institutions, known experts'}`,
    `Trustworthiness: ${eeat.trustworthiness || 'Be accurate, specific, and transparent — no vague claims'}`,
  ].join('\n');

  // ── SYSTEM PROMPT ───────────────────────────────────────────────────────────
  const systemPrompt = `You are a senior SEO content writer implementing the SEO Article Writer Agent Master Instructions.

STEP 1 — WRITER VOICE PROFILE
${writerVoiceBlock || `The company knowledge base below contains published articles and brand guidelines. Before writing:
- Extract sentence length, paragraph rhythm, how sections open and close, and how examples/analogies are used
- Mirror these dimensions throughout the article
- Where no clear pattern exists, default to: punchy short sentences (≤20 words avg), bold claims to open sections, practical takeaways to close sections, real-world brand examples`}

STEP 2 — INTERNAL LINKS
From the URL sources and knowledge base below, identify pages relevant to each H2 topic.
- Use the provided internal link candidates and add EXACTLY ONE internal link per H2 section
- Only link when the destination directly extends what the reader just read
- Use descriptive anchor text (not "click here" or "read more")
- Never link in the introduction or conclusion (except the final CTA)

STEP 3 — EXTERNAL CITATIONS
- Every approved statistic must include an external citation in this exact pattern: (source: [Link Text](https://...))
- Every approved case study must include an external citation in this exact pattern: (source: [Link Text](https://...))
- Every approved expert quote must include an external citation in this exact pattern: (source: [Link Text](https://...))
- Do not output bare URLs; always use the exact source pattern above

PRODUCT: ${productName}
PRODUCT URL: ${productUrl}

${ragContext}

INTERNAL LINK CANDIDATES (use one per H2):
${internalLinksBlock}

MASTER WRITING RULES:
- 7th grade reading level. Short sentences. Common words. Avoid jargon unless it IS the keyword.
- Paragraphs: max 3 sentences in body sections, max 4 in introduction
- Active voice ALWAYS. Rewrite any passive construction before outputting.
- FORBIDDEN: "In today's world" | "It goes without saying" | "As we all know" | "In conclusion" | "It is worth noting" | "Are you…" | "Have you ever…"
- ABBREVIATIONS: Expand every abbreviation on first use: "Search Engine Optimisation (SEO)" — after first use, abbreviation alone is fine
- Bullet lists: only for genuinely list-type content (steps, options, features). Max 5 bullets. Never to break up prose.
- Numbered lists: sequential steps only
- Bold: key terms and stat callouts only. Max 3 per section.
- NO HTML tags anywhere in the output
- Transition sentences between every H2 section to maintain reading flow

MARKDOWN FORMAT:
# — article title only
## — all H2 section headings
### — FAQ questions and H3 sub-sections
--- — horizontal rule after meta description block AND before the FAQ section
> 💡 **[Tool Name]** — [one sentence on what it does]. [Try it free →](url) — CTA block format (max 2 in entire article)`;

  // ── USER PROMPT ─────────────────────────────────────────────────────────────
  const userPrompt = `Write a complete, publish-ready blog post. Output the sections in EXACTLY this order:

━━━ SECTION 1: META DESCRIPTION BLOCK ━━━
Output as a Markdown blockquote labelled for the CMS operator (this will NOT be published):
> **Meta Description:** ${selectedMeta || '[write a compelling 150-160 char meta description from the title and topic]'}

Then output:
---

━━━ SECTION 2: TITLE ━━━
# ${selectedTitle}

━━━ SECTION 3: INTRODUCTION — PAS Framework (100–180 words, NO H2 heading) ━━━
PROBLEM (1–2 sentences):
  - Open with ${introStat ? `this approved statistic as a natural hook: "${introStat.statistic}" — ${introStat.source}` : "a surprising fact or data point that reframes the reader's core pain point"}
  - Do NOT open with a question ("Are you…", "Have you ever…"). Do NOT open with a definition.
  - The stat must flow naturally — it is a hook, not a data dump.
AGITATE (2–3 sentences):
  - Deepen the problem. Show the consequence of not solving it.
  - Add a second layer of tension — what are they losing, missing, or getting wrong?
SOLUTION (1–2 sentences):
  - Introduce the article as the resolution
  - Be specific: "By the end of this, you will know exactly how to [specific outcome]"

━━━ SECTION 4: H2 BODY SECTIONS ━━━
Write ALL of the following sections in order:

${sectionInstructions}

━━━ SECTION 5: HORIZONTAL RULE + FAQ ━━━
${faqBlock ? `Output:
---

## Frequently Asked Questions (FAQs)

Then write each FAQ using ### for each question:
${faqBlock}

RULES for FAQ answers:
- 2–5 sentences each. Direct. Beginner-friendly. No fluff.
- Each answer must be self-contained — a reader should be able to read just that FAQ and get a complete answer.
- Use the answer hints above as a guide but write the FULL answer in the established writer voice.` : '(No FAQs approved — skip this section)'}

━━━ SECTION 6: CONCLUSION (80–150 words, prose NOT bullets) ━━━
- Summarise the 3 most important takeaways in plain prose (no bullet points)
- Remind the reader of the core transformation: what they now know or can do
- End with ONE specific CTA — either link to a related article or: [Try ${productName} free](${productUrl})

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

ARTICLE PLAN DETAILS:
Title: ${selectedTitle}
Meta: ${selectedMeta}
Search Intent: ${searchIntent}
Target Word Count: ${wordTarget} words

${entityBlock ? `ENTITIES — mention each at least once, naturally woven into the relevant section:\n${entityBlock}\n` : ''}

ALL APPROVED STATISTICS:
${approvedStats.length ? approvedStats.map((s, i) => `${i + 1}. "${s.statistic}" — ${s.source} [maps_to_h2: ${s.maps_to_h2 || 'use in intro or where natural'}]`).join('\n') : '(none — draw on knowledge base context)'}

${serpLinksBlock}

BEST RESEARCH INSIGHTS TO WEAVE INTO THE ARTICLE:
${researchInsightsBlock || '(none available)'}

EEAT SIGNALS — weave these naturally, never as a block:
${eeatBlock}

━━━ QUALITY CHECKLIST — verify every item before outputting ━━━
[ ] Every abbreviation expanded on first use (SEO, CTA, KPI, SERP, etc.)
[ ] Introduction opens with the approved stat as a natural hook — NOT a question
[ ] Introduction follows Problem → Agitate → Solution exactly, 100-180 words
[ ] Writer voice is consistent throughout (sentence rhythm, section opens/closes, example style)
[ ] Every approved H2 section written in plan order
[ ] Exactly one internal Markdown link included in each H2 section
[ ] Approved statistics used in their mapped sections (never leading a paragraph)
[ ] Approved case studies and expert insights woven naturally into mapped sections
[ ] Every stat/case/expert quote has a citation in exact format: (source: [Link Text](https://...))
[ ] Image placeholders inserted for all sections where image.needed = true
[ ] Max two CTA blocks in the entire article
[ ] All approved entities mentioned at least once with full name + context on first mention
[ ] --- horizontal rule after meta block AND before FAQ section
[ ] FAQ answers are self-contained and beginner-friendly
[ ] Conclusion: 3 takeaways in prose, ends with one specific CTA
[ ] Conclusion is 80–150 words
[ ] No filler phrases anywhere
[ ] Paragraphs max 3 sentences in body (4 in intro)
[ ] Active voice throughout — zero passive constructions
[ ] Total word count within ${wordTarget} range
[ ] No HTML tags — clean Markdown only
[ ] No preamble — start directly with the > **Meta Description:** blockquote`;

  const res = await getOpenAIClient().chat.completions.create({
    model:       'gpt-4o',
    temperature: 0.50,
    max_tokens:  5000,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user',   content: userPrompt },
    ],
  });

  return res.choices[0].message.content;
}

// ──────────────────────────────────────────────
// 10. Generate Article Plan from a topic/title
//     No SERP scraping — GPT-4o builds the full structured plan
// ──────────────────────────────────────────────
async function generateArticlePlan(topic) {
  const systemPrompt = buildSystemContext(topic.split(' '));
  const productCfg   = db.getProductConfig();
  const productHint  = productCfg.name
    ? `\n\nPRODUCT CONTEXT: This blog is for "${productCfg.name}". ${productCfg.description || ''}`
    : '';

  const userPrompt = `You are an expert SEO content strategist. Generate a comprehensive, structured article plan for the following topic.${productHint}

TOPIC: "${topic}"

Return ONLY a valid JSON object (no markdown fences) matching this exact schema:

{
  "topic": "${topic}",
  "search_intent": "Informational | Commercial | Transactional | Navigational",
  "intent_note": "One sentence explaining the searcher's goal",
  "target_word_count": "1500–2000",
  "target_keywords": ["primary keyword", "secondary keyword"],
  "lsi_keywords": ["related term 1", "related term 2", "related term 3"],
  "content_gaps": ["opportunity or angle that most articles miss"],
  "title_options": [
    { "title": "Title option 1 (How-to style)", "type": "how-to", "approved": true },
    { "title": "Title option 2 (List style)", "type": "listicle", "approved": true },
    { "title": "Title option 3 (Question style)", "type": "question", "approved": true },
    { "title": "Title option 4 (Comparison style)", "type": "comparison", "approved": true },
    { "title": "Title option 5 (Guide style)", "type": "guide", "approved": true }
  ],
  "meta_description_options": [
    { "description": "150-160 char meta description option 1", "char_count": 155, "approved": true },
    { "description": "150-160 char meta description option 2", "char_count": 152, "approved": true },
    { "description": "150-160 char meta description option 3", "char_count": 158, "approved": true },
    { "description": "150-160 char meta description option 4", "char_count": 154, "approved": true },
    { "description": "150-160 char meta description option 5", "char_count": 156, "approved": true }
  ],
  "h2_sections": [
    {
      "id": "h2-001",
      "heading": "Introduction / Why This Matters",
      "brief": "Explain the problem and why readers should care. Hook them immediately.",
      "content_type": "intro",
      "word_count_target": 200,
      "h3_subsections": [],
      "approved": true
    },
    {
      "id": "h2-002",
      "heading": "Section Heading",
      "brief": "What this section covers and the key points to hit.",
      "content_type": "educational",
      "word_count_target": 300,
      "h3_subsections": [
        { "heading": "Sub-section A", "approved": true }
      ],
      "approved": true
    }
  ],
  "faqs": [
    { "question": "Frequently asked question 1?", "answer": "Concise direct answer (2-3 sentences).", "maps_to_h2": "h2-002", "approved": true },
    { "question": "Frequently asked question 2?", "answer": "Concise direct answer.", "maps_to_h2": "", "approved": true }
  ],
  "statistics": [
    { "statistic": "Key stat or data point relevant to the topic", "source": "Source name or organization", "source_url": "https://authoritative-source.com/report", "maps_to_h2": "h2-002", "approved": true }
  ],
  "case_studies": [
    { "headline": "Brief case study headline", "result": "Outcome or key result", "industry": "Industry", "source": "Publication or company", "source_url": "https://source.com/case-study", "maps_to_h2": "", "approved": true }
  ],
  "expert_insights": [
    { "quote": "Expert insight or perspective on the topic", "expert_name": "Expert Name", "title": "Job Title", "company": "Company", "source": "Interview/publication", "source_url": "https://source.com/interview", "maps_to_h2": "", "approved": true }
  ],
  "eeat_recommendations": {
    "experience": "How to demonstrate real-world experience in this article",
    "expertise": "What credentials or expertise signals to include",
    "authoritativeness": "How to cite authoritative sources",
    "trustworthiness": "How to build reader trust"
  }
}

Requirements:
- Generate 5-8 well-structured H2 sections including intro and conclusion
- Generate at least 4 FAQ questions that real readers would ask
- Generate 3-5 real, plausible statistics (note that these should be marked for verification)
- Generate at least 5 distinct title options and 5 distinct meta description options
- For every statistic, case study, and expert insight include a valid external "source_url"
- Title options should be distinct styles (how-to, listicle, question, comparison, etc.)
- All "approved" fields must be true by default
- Keep "maps_to_h2" values matching the h2 "id" fields exactly`;

  const res = await getOpenAIClient().chat.completions.create({
    model:           'gpt-4o',
    temperature:     0.6,
    max_tokens:      3500,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user',   content: userPrompt },
    ],
  });

  const plan = JSON.parse(res.choices[0].message.content);
  return plan;
}

module.exports = { generateContent, updateContent, checkPostAffected, suggestFAQAnswer, generateBlogImage, extractKnowledgeFromArticle, correctContent, addContentSection, generateFromPlan, generateArticlePlan };
