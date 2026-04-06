const OpenAI = require('openai');
const db = require('../database');

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// ──────────────────────────────────────────────
// 1. Content Generation
// ──────────────────────────────────────────────
async function generateContent({ productName, features, targetAudience, contentType, keywords = [], tone }) {
  const context = db.fetchContextForRAG([productName, ...keywords]);

  const systemPrompt = `You are SmartWrite AI — an expert content strategist for SaaS companies.
Ground your content in the company knowledge base below. Never fabricate facts.

COMPANY KNOWLEDGE BASE:
${context}`;

  const userPrompt = `Generate a high-quality ${contentType} for the following:

Product Name: ${productName}
Key Features: ${features}
Target Audience: ${targetAudience}
Tone: ${tone || 'Professional and approachable'}

Requirements:
- blog: compelling title, introduction, 3-4 sections with subheadings, CTA.
- documentation: clear headings, step-by-step instructions, code examples where relevant.
- landing_page: hero copy, 3 feature highlights, social proof section, CTA button text.
- faq_answer: concise and accurate, 2-4 sentences.

Output clean Markdown only. No meta-commentary.`;

  const res = await openai.chat.completions.create({
    model: 'gpt-4o',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user',   content: userPrompt },
    ],
    temperature: 0.7,
    max_tokens: 2000,
  });
  return res.choices[0].message.content;
}

// ──────────────────────────────────────────────
// 2. Content Auto-Update
// ──────────────────────────────────────────────
async function updateContent({ existingContent, featureChanges, productName }) {
  const context = db.fetchContextForRAG([productName]);

  const systemPrompt = `You are SmartWrite AI — an expert content auditor and rewriter.
Analyse existing content, detect outdated sections, and rewrite ONLY affected sections.
Preserve overall structure, tone, and brand voice.

COMPANY KNOWLEDGE BASE:
${context}`;

  const userPrompt = `Review the existing content and update it based on the feature changes.

EXISTING CONTENT:
${existingContent}

NEW FEATURE CHANGES:
${featureChanges}

Return a JSON object with this exact structure:
{
  "outdated_sections": ["list of section titles/snippets that were outdated"],
  "changes_summary": "brief summary of what changed and why",
  "updated_content": "the full rewritten content in Markdown"
}`;

  const res = await openai.chat.completions.create({
    model: 'gpt-4o',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user',   content: userPrompt },
    ],
    temperature: 0.4,
    max_tokens: 3000,
    response_format: { type: 'json_object' },
  });

  try {
    return JSON.parse(res.choices[0].message.content);
  } catch {
    return { outdated_sections: [], changes_summary: 'Content updated.', updated_content: res.choices[0].message.content };
  }
}

// ──────────────────────────────────────────────
// 3. AI-Suggested FAQ Answer
// ──────────────────────────────────────────────
async function suggestFAQAnswer(question) {
  const context = db.fetchContextForRAG(question.split(' '));
  const res = await openai.chat.completions.create({
    model: 'gpt-4o',
    messages: [
      {
        role: 'system',
        content: `You are a helpful support assistant. Use the knowledge base below to answer accurately and concisely (2-4 sentences).\n\nKNOWLEDGE BASE:\n${context}`,
      },
      { role: 'user', content: question },
    ],
    temperature: 0.3,
    max_tokens: 300,
  });
  return res.choices[0].message.content;
}

module.exports = { generateContent, updateContent, suggestFAQAnswer };
