/**
 * routes/research.js — Article Plan & Blog Generation API
 *
 * POST   /api/research/start         — Deep SEO research + GPT-4o plan from blog title/topic
 * GET    /api/research/plans         — list all plans
 * GET    /api/research/plans/:id     — single plan (full detail)
 * PATCH  /api/research/plans/:id     — admin edits plan (approve toggles, text edits)
 * POST   /api/research/plans/:id/generate — generate blog draft from approved plan
 * DELETE /api/research/plans/:id     — delete plan
 */

const express = require('express');
const router  = express.Router();
const db      = require('../database');
const { generateArticlePlan, generateFromPlan } = require('../services/openai');
const { runSEOResearch, generateFallbackLinks, normalizeArticlePlan } = require('../services/seoResearcher');

// ── POST /start ───────────────────────────────────────────────────────────────
// Deep SEO research + plan generation
router.post('/start', async (req, res) => {
  const { topic, title, deep_research, writer_id } = req.body;
  const input = (typeof title === 'string' && title.trim())
    ? title.trim()
    : (typeof topic === 'string' ? topic.trim() : '');
  if (!input) return res.status(400).json({ error: 'title or topic is required' });

  try {
    const deepResearch = deep_research !== false;
    console.log(`[Research] Starting research for: "${input}" | deep=${deepResearch}`);

    let articlePlan;
    try {
      articlePlan = await runSEOResearch(input, {
        deepResearch,
        maxResults: deepResearch ? 18 : 12,
      });
      console.log(`[Research] Deep SEO research complete with ${articlePlan?._serp_results?.length || 0} links`);
    } catch (researchErr) {
      const reason = researchErr?.message || 'unknown reason';
      console.warn(`[Research] Deep research failed (${reason}) — using fallback planning`);
      articlePlan = await generateArticlePlan(input);
      const fallbackLinks = await generateFallbackLinks(input, 10);
      articlePlan._serp_metadata = {
        source:          'ai-research',
        fallback:        true,
        fallback_reason: reason,
        researched_at:   new Date().toISOString(),
      };
      articlePlan._serp_results = fallbackLinks;
      articlePlan._reference_links = fallbackLinks.map((r, i) => ({
        rank:        r.rank || i + 1,
        title:       r.title || r.url,
        url:         r.url,
        word_count:  r.word_count || 0,
        gap:         r.gap || '',
        opportunity: r.opportunity || '',
        source:      r.source || 'ai-research',
      }));
    }
    articlePlan = normalizeArticlePlan(input, articlePlan);

    const saved = db.createResearchPlan({
      topic:                    articlePlan.topic || input,
      search_intent:            articlePlan.search_intent || 'Informational',
      intent_note:              articlePlan.intent_note || '',
      article_plan:             articlePlan,
      approval_required_assets: {},
      writer_id:                writer_id || null,
    });

    console.log(`[Research] Plan saved with ${articlePlan?._serp_results?.length || 0} SERP results`);
    res.json({ success: true, plan: saved });
  } catch (err) {
    console.error('[Research] Plan generation error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── GET /plans ─────────────────────────────────────────────────────────────────
router.get('/plans', (req, res) => {
  try {
    const plans = db.getResearchPlans();
    const list  = plans.map(p => ({
      id:            p.id,
      topic:         p.topic,
      search_intent: p.search_intent,
      status:        p.status,
      draft_id:      p.draft_id,
      created_at:    p.created_at,
      updated_at:    p.updated_at,
    }));
    res.json({ plans: list });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── GET /plans/:id ─────────────────────────────────────────────────────────────
router.get('/plans/:id', (req, res) => {
  try {
    const plan = db.getResearchPlanById(req.params.id);
    if (!plan) return res.status(404).json({ error: 'Plan not found' });
    res.json({ plan });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── PATCH /plans/:id ──────────────────────────────────────────────────────────
// Deep-merge admin edits into article_plan (approved toggles, text edits, etc.)
router.patch('/plans/:id', (req, res) => {
  try {
    const plan = db.getResearchPlanById(req.params.id);
    if (!plan) return res.status(404).json({ error: 'Plan not found' });

    const { article_plan, ...rest } = req.body;
    const patch = { ...rest };

    if (article_plan) {
      patch.article_plan = deepMerge(plan.article_plan || {}, article_plan);
    }

    const updated = db.updateResearchPlan(req.params.id, patch);
    res.json({ success: true, plan: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /plans/:id/generate ───────────────────────────────────────────────────
// Generate a full blog draft from the approved plan
router.post('/plans/:id/generate', async (req, res) => {
  try {
    const plan = db.getResearchPlanById(req.params.id);
    if (!plan) return res.status(404).json({ error: 'Plan not found' });

    console.log(`[Research] Generating blog from plan: "${plan.topic}"`);

    const ap = plan.article_plan || {};

    // Pick first approved title
    const titleObj = (ap.title_options || []).find(t => t.approved !== false);
    const title    = titleObj?.title || plan.topic;

    // Generate blog content via master SEO writing instructions
    let content;
    try {
      // Pass writer_id if stored on plan so generateFromPlan injects writer voice
      content = await generateFromPlan(ap, plan.writer_id || null);
    } catch (genErr) {
      console.error('[Research] generateFromPlan failed:', genErr);
      const detail = genErr?.error?.message || genErr?.message || 'Unknown generation error';
      const status = /api[_ ]?key|auth|unauthorized|forbidden|quota|rate limit/i.test(detail) ? 502 : 500;
      return res.status(status).json({ error: `Content generation failed: ${detail}` });
    }

    if (!content || typeof content !== 'string') {
      return res.status(500).json({ error: 'AI returned empty content — please try again' });
    }

    // Validate + one retry, then enforce structure so meta/H2 sections are never missing.
    const firstCheck = validateBlogContent(content, ap);
    if (!firstCheck.ok) {
      console.warn(`[Research] Generated content failed validation (${firstCheck.reasons.join('; ')}) — retrying once`);
      try {
        const retry = await generateFromPlan(ap, plan.writer_id || null);
        if (retry && typeof retry === 'string') content = retry;
      } catch (retryErr) {
        console.warn('[Research] Retry generation failed:', retryErr?.message || retryErr);
      }
    }
    content = enforceBlogStructure(content, ap, plan.topic);

    // Derive category from primary keyword or topic
    const keywords = Array.isArray(ap.target_keywords)
      ? ap.target_keywords
      : (typeof ap.target_keywords === 'string' ? [ap.target_keywords] : []);
    const categoryVal = keywords[0] || plan.topic;

    // Create draft in the content pipeline with correct schema
    const draft = db.createDraft({
      title,
      content,
      writer_id:       plan.writer_id || null,
      content_type:    'blog',
      feature_context: plan.topic,
      category:        typeof categoryVal === 'string' ? categoryVal : plan.topic,
      prompt_meta: {
        source:        'research_plan',
        plan_id:       plan.id,
        keywords:      keywords.join(', '),
        search_intent: plan.search_intent || ap.search_intent || 'Informational',
      },
    });

    // Link plan → draft and mark as generated
    db.updateResearchPlan(req.params.id, { draft_id: draft.id, status: 'generated' });

    res.json({ success: true, draft_id: draft.id, draft });
  } catch (err) {
    console.error('[Research] Generate error:', err);
    res.status(500).json({ error: err.message || 'Generation failed unexpectedly' });
  }
});

// ── DELETE /plans/:id ─────────────────────────────────────────────────────────
router.delete('/plans/:id', (req, res) => {
  try {
    const plan = db.getResearchPlanById(req.params.id);
    if (!plan) return res.status(404).json({ error: 'Plan not found' });
    db.deleteResearchPlan(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Helpers ───────────────────────────────────────────────────────────────────
function deepMerge(target, source) {
  const out = { ...target };
  for (const key of Object.keys(source)) {
    if (
      source[key] !== null &&
      typeof source[key] === 'object' &&
      !Array.isArray(source[key]) &&
      typeof target[key] === 'object' &&
      !Array.isArray(target[key])
    ) {
      out[key] = deepMerge(target[key] || {}, source[key]);
    } else {
      out[key] = source[key];
    }
  }
  return out;
}

function approvedTitle(ap, fallback = 'Untitled') {
  const t = (ap?.title_options || []).find(x => x && x.approved !== false && String(x.title || '').trim());
  return (t?.title || fallback).trim();
}

function approvedMeta(ap, title, topic) {
  const m = (ap?.meta_description_options || []).find(x => x && x.approved !== false && String(x.meta_description || x.description || '').trim());
  const v = String(m?.meta_description || m?.description || '').trim();
  return v || `Learn ${title || topic} with practical steps, examples, and expert-backed guidance.`;
}

function approvedH2(ap) {
  return (ap?.h2_sections || [])
    .filter(h => h && h.approved !== false && String(h.heading || '').trim())
    .map(h => ({ heading: String(h.heading).trim(), brief: String(h.brief || '').trim() }));
}

function validateBlogContent(content, ap) {
  const reasons = [];
  const text = String(content || '');
  const metaMatch = text.match(/>\s*\*\*Meta Description:\*\*\s*(.+)/i);
  if (!metaMatch || !metaMatch[1] || !metaMatch[1].trim()) reasons.push('missing meta description');

  const requiredH2 = approvedH2(ap);
  const lower = text.toLowerCase();
  const missingH2 = requiredH2.filter(h => !lower.includes(`## ${h.heading}`.toLowerCase()));
  if (missingH2.length) reasons.push(`missing h2 sections: ${missingH2.length}`);

  const apa = ap?.approval_required_assets || {};
  const evidenceCount = (ap?.statistics || apa?.statistics || []).filter(x => x?.approved !== false).length
    + (ap?.case_studies || apa?.case_studies || []).filter(x => x?.approved !== false).length
    + (ap?.expert_insights || apa?.expert_insights || []).filter(x => x?.approved !== false).length;
  const extLinks = (text.match(/\[[^\]]+\]\(https?:\/\/[^)]+\)/g) || []).length;
  if (evidenceCount > 0 && extLinks < Math.min(3, evidenceCount)) reasons.push('too few external citation links');
  const sourcePatternCount = (text.match(/\(source:\s*\[[^\]]+\]\(https?:\/\/[^)]+\)\)/gi) || []).length;
  if (evidenceCount > 0 && sourcePatternCount < Math.min(3, evidenceCount)) reasons.push('citations not in required (source: [Link Text](https://...)) format');

  return { ok: reasons.length === 0, reasons };
}

function enforceBlogStructure(content, ap, topic) {
  let out = String(content || '').trim();
  const title = approvedTitle(ap, topic || 'Untitled');
  const meta  = approvedMeta(ap, title, topic || title);

  if (!/>\s*\*\*Meta Description:\*\*\s*.+/i.test(out)) {
    out = `> **Meta Description:** ${meta}\n\n---\n\n# ${title}\n\n${out}`.trim();
  }
  if (!/^#\s+.+/m.test(out)) {
    out = `${out}\n\n# ${title}`;
  }

  const lower = out.toLowerCase();
  const missing = approvedH2(ap).filter(h => !lower.includes(`## ${h.heading}`.toLowerCase()));
  if (missing.length) {
    const filler = missing.map(h =>
      `## ${h.heading}\n\n${h.brief || `This section covers practical guidance for ${title}.`} ` +
      `Use this as an actionable reference and apply it to your context.`
    ).join('\n\n');
    out = `${out}\n\n${filler}`.trim();
  }

  return out;
}

module.exports = router;
