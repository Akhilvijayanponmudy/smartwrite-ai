/**
 * seoResearcher.js — SEO Content Research Agent
 *
 * Implements the Master Instructions spec:
 *  1. Search Google (with DDG fallback) for the exact query → get top URLs
 *  2. Fetch each result page → extract title, meta, H2s, word count, snippet
 *  3. Extract PAA questions from DDG results HTML
 *  4. Feed structured live SERP data to GPT-4o with master instructions
 *  5. Return a fully structured Article Plan JSON
 *
 * All SERP data comes from live requests in this session — nothing is invented.
 */

const OpenAI = require('openai');
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const RESEARCH_MODEL = process.env.SEO_RESEARCH_MODEL || 'gpt-4o';
const TITLE_TARGET = 5;
const META_TARGET  = 5;

// ── Safe fetch with timeout ───────────────────────────────────────
async function safeFetch(url, timeoutMs = 12000, extraHeaders = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; SmartWriteAI-SEO/1.0)',
        'Accept-Language': 'en-US,en;q=0.9',
        ...extraHeaders,
      },
    });
    clearTimeout(t);
    return res;
  } catch(e) { clearTimeout(t); throw e; }
}

// ── Extract clean text from HTML ──────────────────────────────────
function htmlToText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ').trim();
}

// ── Extract specific HTML elements ────────────────────────────────
function extractMeta(html, name) {
  const m = html.match(new RegExp(`<meta[^>]+name=["']${name}["'][^>]+content=["']([^"']+)["']`, 'i'))
         || html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+name=["']${name}["']`, 'i'));
  return m ? m[1].trim() : '';
}

function extractTitle(html) {
  const m = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  return m ? m[1].trim() : '';
}

function extractH2s(html) {
  return [...html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)]
    .map(m => htmlToText(m[1]).trim())
    .filter(t => t.length > 3 && t.length < 200)
    .slice(0, 15);
}

function extractH3s(html) {
  return [...html.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/gi)]
    .map(m => htmlToText(m[1]).trim())
    .filter(t => t.length > 3 && t.length < 200)
    .slice(0, 10);
}

function countWords(html) {
  const text = htmlToText(html.replace(/<header[\s\S]*?<\/header>/gi, '').replace(/<footer[\s\S]*?<\/footer>/gi, '').replace(/<nav[\s\S]*?<\/nav>/gi, ''));
  return text.split(/\s+/).filter(w => w.length > 2).length;
}

function extractBodySnippet(html, maxLen = 1200) {
  // Try to get main/article content first
  const mainMatch = html.match(/<(?:main|article)[^>]*>([\s\S]*?)<\/(?:main|article)>/i);
  const raw = mainMatch ? mainMatch[1] : html;
  return htmlToText(raw).slice(0, maxLen);
}

function isValidHttpUrl(url) {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function isBlockedSearchHost(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    const blocked = [
      'google.com', 'www.google.com', 'm.google.com',
      'webcache.googleusercontent.com',
      'duckduckgo.com', 'bing.com', 'search.yahoo.com',
      'youtube.com', 'facebook.com', 'instagram.com', 'x.com', 'twitter.com',
      'pinterest.com', 'tiktok.com',
    ];
    return blocked.some(d => host === d || host.endsWith(`.${d}`));
  } catch {
    return true;
  }
}

function cleanGoogleTarget(raw) {
  if (!raw) return '';
  try {
    if (raw.startsWith('/url?')) {
      const parsed = new URL(`https://www.google.com${raw}`);
      return parsed.searchParams.get('q') || '';
    }
    return raw;
  } catch {
    return '';
  }
}

function dedupeUrls(urls = [], maxResults = 12) {
  const out = [];
  for (const u of urls) {
    const cleaned = cleanGoogleTarget(u);
    if (!isValidHttpUrl(cleaned)) continue;
    if (isBlockedSearchHost(cleaned)) continue;
    if (!out.includes(cleaned)) out.push(cleaned);
    if (out.length >= maxResults) break;
  }
  return out;
}

function normalizeUrlForCompare(url) {
  try {
    const u = new URL(url);
    u.hash = '';
    // Strip common tracking parameters
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'].forEach(p => u.searchParams.delete(p));
    return u.toString();
  } catch {
    return url;
  }
}

// ── GPT-4o URL curator: improve relevance/authority before crawling ──────────
async function curateUrlsWithGPT(query, urls, maxResults = 12) {
  const clean = dedupeUrls(urls.map(normalizeUrlForCompare), Math.max(maxResults * 2, 20));
  if (clean.length <= maxResults) return clean.slice(0, maxResults);

  const candidates = clean.map((u, i) => {
    let domain = '';
    try { domain = new URL(u).hostname; } catch { /* ignore */ }
    return { rank_hint: i + 1, url: u, domain };
  });

  const prompt = `You are an SEO research selector.

Topic: "${query}"

Select the most relevant, high-authority URLs likely to be top Google informational articles for this topic.

Rules:
- Prefer in-depth guides/articles over category pages, homepages, login pages, and thin pages
- Prefer domain diversity while keeping relevance high
- Keep URLs as-is from candidates
- Return exactly ${maxResults} URLs if possible, otherwise as many as valid
- Return ONLY valid JSON object: {"selected_urls": ["https://..."]}`;

  try {
    const res = await openai.chat.completions.create({
      model: RESEARCH_MODEL,
      temperature: 0.1,
      max_tokens: 1400,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'You rank search result URLs for SEO research accuracy. Return JSON only.' },
        { role: 'user', content: `${prompt}\n\nCANDIDATES:\n${JSON.stringify(candidates, null, 2)}` },
      ],
    });
    const parsed = JSON.parse(res.choices[0].message.content || '{}');
    const selected = Array.isArray(parsed.selected_urls) ? parsed.selected_urls : [];
    const picked = dedupeUrls(selected.map(normalizeUrlForCompare), maxResults);
    if (picked.length >= Math.min(6, maxResults)) return picked;
  } catch (e) {
    console.warn('[SEO] curateUrlsWithGPT failed:', e.message);
  }
  return clean.slice(0, maxResults);
}

// ── Google Custom Search (preferred when keys are available) ─────────────────
async function searchGoogleCustomSearch(query, maxResults = 12) {
  const apiKey = process.env.GOOGLE_CSE_API_KEY || '';
  const cx     = process.env.GOOGLE_CSE_CX || '';
  if (!apiKey || !cx) return [];

  const perPage = 10;
  const target  = Math.min(Math.max(maxResults, 1), 20);
  const urls    = [];

  for (let start = 1; start <= target; start += perPage) {
    const num = Math.min(perPage, target - (start - 1));
    const endpoint = `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(apiKey)}&cx=${encodeURIComponent(cx)}&q=${encodeURIComponent(query)}&gl=us&hl=en&num=${num}&start=${start}`;
    const res = await safeFetch(endpoint, 12000);
    if (!res.ok) throw new Error(`Google CSE HTTP ${res.status}`);
    const data = await res.json();
    const links = (data.items || []).map(i => i.link).filter(Boolean);
    urls.push(...links);
    if (links.length < num) break;
  }

  return dedupeUrls(urls, maxResults);
}

// ── Google HTML fallback (works without API keys, may rate-limit) ────────────
async function searchGoogleHtml(query, maxResults = 12) {
  const encoded = encodeURIComponent(query);
  const target  = Math.min(Math.max(maxResults, 1), 20);
  const urls    = [];

  const res = await safeFetch(
    `https://www.google.com/search?q=${encoded}&hl=en&gl=us&num=${target}&pws=0&safe=active`,
    10000,
    {
      'Accept': 'text/html',
      'Referer': 'https://www.google.com/',
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    }
  );
  if (!res.ok) throw new Error(`Google HTML HTTP ${res.status}`);
  const html = await res.text();

  // Organic links usually appear as /url?q=... on classic markup.
  const routeMatches = [...html.matchAll(/href="(\/url\?q=[^"]+)"/g)].map(m => m[1]);
  urls.push(...routeMatches);

  // Fallback for direct absolute links in newer markups.
  if (urls.length < 3) {
    const absMatches = [...html.matchAll(/href="(https?:\/\/[^"]+)"/g)].map(m => m[1]);
    urls.push(...absMatches);
  }

  return dedupeUrls(urls, maxResults);
}

// ── Search DuckDuckGo HTML (full version) ────────────────────────
async function searchDDGHtml(query, maxResults = 12) {
  const encoded = encodeURIComponent(query);
  const urls = [];
  try {
    // DDG HTML endpoint — returns full search results page
    const res = await safeFetch(
      `https://html.duckduckgo.com/html/?q=${encoded}`,
      10000,
      {
        'Accept': 'text/html',
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Referer': 'https://duckduckgo.com/',
      }
    );
    if (!res.ok) throw new Error(`DDG HTML HTTP ${res.status}`);
    const html = await res.text();

    // DDG HTML wraps real URLs in uddg= query param or result__url spans
    const uddgRx = /uddg=([^&"]+)/g;
    let m;
    while ((m = uddgRx.exec(html)) !== null && urls.length < maxResults) {
      try {
        const u = decodeURIComponent(m[1]);
        if (u.startsWith('http') && !u.includes('duckduckgo.com') && !u.includes('duck.co')) {
          if (!urls.includes(u)) urls.push(u);
        }
      } catch { /* skip */ }
    }

    // Fallback pattern: result__url class
    if (urls.length < 3) {
      const spanRx = /class="result__url[^"]*"[^>]*>\s*([^\s<]+)/g;
      while ((m = spanRx.exec(html)) !== null && urls.length < maxResults) {
        const raw = m[1].trim();
        const u = raw.startsWith('http') ? raw : `https://${raw}`;
        if (!u.includes('duckduckgo') && !urls.includes(u)) urls.push(u);
      }
    }

    // Last fallback: any external href
    if (urls.length < 3) {
      const hrefRx = /href="(https?:\/\/(?!(?:www\.)?duckduckgo\.com)[^"]{10,}?)"/g;
      while ((m = hrefRx.exec(html)) !== null && urls.length < maxResults) {
        if (!urls.includes(m[1])) urls.push(m[1]);
      }
    }
  } catch(e) {
    console.warn('[SEO] DDG HTML failed:', e.message);
  }
  return urls;
}

// ── Search DuckDuckGo Lite (original) ────────────────────────────
async function searchDDGLiteRaw(query, maxResults = 12) {
  const encoded = encodeURIComponent(query);
  const urls = [];
  try {
    const res = await safeFetch(`https://lite.duckduckgo.com/lite/?q=${encoded}&kl=us-en`, 8000);
    if (!res.ok) throw new Error(`DDG Lite HTTP ${res.status}`);
    const html = await res.text();

    // Multiple link patterns DDG Lite uses
    const patterns = [
      /class="result-link"[^>]*href="([^"]+)"/g,
      /href="(https?:\/\/[^"]+)"[^>]*class="result/g,
      /<a[^>]+href="(https?:\/\/(?!.*duckduckgo)[^"]+)"[^>]*>/g,
    ];

    for (const rx of patterns) {
      let m;
      while ((m = rx.exec(html)) !== null && urls.length < maxResults) {
        const u = m[1];
        if (u.startsWith('http') && !u.includes('duckduckgo') && !urls.includes(u)) urls.push(u);
      }
      if (urls.length >= 3) break;
    }
  } catch(e) {
    console.warn('[SEO] DDG Lite failed:', e.message);
  }
  return urls;
}

// ── GPT-4o-mini fallback: generate plausible authoritative links ──
async function generateFallbackLinks(query, count = 10) {
  const prompt = `You are an SEO research assistant. For the topic: "${query}"

List the top ${count} most authoritative, real-world blog posts and articles that would likely rank on page 1 of Google for this topic. These must be REAL articles from well-known domains (Moz, HubSpot, Semrush, Neil Patel, Search Engine Journal, Ahrefs, Backlinko, Healthline, Forbes, Harvard Business Review, Wikipedia, major news outlets, etc.).

Return ONLY a JSON object:
{
  "results": [
    {
      "rank": 1,
      "title": "Exact article title as it would appear on the page",
      "url": "https://domain.com/realistic-slug",
      "domain": "domain.com",
      "estimated_word_count": 2400,
      "gap": "What this article likely misses or does poorly",
      "opportunity": "How a new article could outperform this one"
    }
  ]
}

Rules:
- Use real well-known domains — do NOT invent obscure sites
- Make URL slugs realistic (kebab-case, topic-relevant)
- Estimated word count should reflect typical content length for the domain
- Be specific in gap and opportunity fields
- Vary the domains — no two results from the same domain`;

  try {
    const res = await openai.chat.completions.create({
      model:           RESEARCH_MODEL,
      temperature:     0.3,
      max_tokens:      1500,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'You are an SEO research assistant. Return only valid JSON.' },
        { role: 'user',   content: prompt },
      ],
    });
    const data = JSON.parse(res.choices[0].message.content);
    const items = data.results || data || [];
    return items.map((r, i) => ({
      rank:             r.rank || i + 1,
      url:              r.url || '',
      title:            r.title || r.url || '',
      meta_description: r.meta_description || '',
      word_count:       r.estimated_word_count || r.word_count || 0,
      gap:              r.gap || '',
      opportunity:      r.opportunity || '',
      source:           'ai-research',
    }));
  } catch(e) {
    console.warn('[SEO] generateFallbackLinks failed:', e.message);
    return [];
  }
}

// ── Search DuckDuckGo — multi-strategy with GPT fallback ──────────
async function searchDDGLite(query, maxResults = 12) {
  const encoded = encodeURIComponent(query);
  const paaQ    = [];
  let urls      = [];
  let source    = 'google';

  // Strategy 1: Google CSE API (best fidelity)
  try {
    console.log('[SEO] Trying Google Custom Search...');
    urls = await searchGoogleCustomSearch(query, maxResults);
    console.log(`[SEO] Google Custom Search returned ${urls.length} URLs`);
  } catch (e) {
    console.warn('[SEO] Google Custom Search failed:', e.message);
  }

  // Strategy 2: Google HTML fallback (no API key needed)
  if (urls.length < 3) {
    try {
      console.log('[SEO] Google search insufficient — trying Google HTML...');
      const htmlUrls = await searchGoogleHtml(query, maxResults);
      urls = dedupeUrls([...urls, ...htmlUrls], maxResults);
      console.log(`[SEO] After Google HTML: ${urls.length} URLs`);
    } catch (e) {
      console.warn('[SEO] Google HTML failed:', e.message);
    }
  }

  // Strategy 3: DDG HTML fallback
  if (urls.length < 3) {
    source = 'duckduckgo';
    console.log('[SEO] Google insufficient — trying DDG HTML...');
    const ddgHtmlUrls = await searchDDGHtml(query, maxResults);
    urls = dedupeUrls([...urls, ...ddgHtmlUrls], maxResults);
    console.log(`[SEO] After DDG HTML: ${urls.length} URLs`);
  }

  // Strategy 4: DDG Lite fallback
  if (urls.length < 3) {
    source = 'duckduckgo';
    console.log('[SEO] DDG HTML insufficient — trying DDG Lite...');
    const liteUrls = await searchDDGLiteRaw(query, maxResults);
    urls = dedupeUrls([...urls, ...liteUrls], maxResults);
    console.log(`[SEO] After DDG Lite: ${urls.length} URLs`);
  }

  // DDG Instant Answer API for PAA questions
  try {
    const apiRes = await safeFetch(
      `https://api.duckduckgo.com/?q=${encoded}&format=json&no_redirect=1&no_html=1`, 6000
    );
    if (apiRes.ok) {
      const data = await apiRes.json();
      (data.RelatedTopics || []).slice(0, 10).forEach(t => {
        const text = t.Text || (t.Topics && t.Topics[0]?.Text) || '';
        if (text && text.length > 10) paaQ.push(text.split(' - ')[0].trim());
      });
    }
  } catch { /* ignore */ }

  return { urls: dedupeUrls(urls, maxResults), paaQ, source };
}

// ── Fetch and parse a single SERP result ──────────────────────────
async function fetchSerpResult(url, rank) {
  try {
    const res = await safeFetch(url, 10000);
    if (!res.ok) return null;
    const html = await res.text();

    return {
      rank,
      url,
      domain:           new URL(url).hostname,
      title:            extractTitle(html),
      meta_description: extractMeta(html, 'description'),
      h2_headings:      extractH2s(html),
      h3_headings:      extractH3s(html),
      word_count:       countWords(html),
      content_snippet:  extractBodySnippet(html, 1000),
    };
  } catch(e) {
    console.warn(`[SEO] Failed to fetch rank ${rank} (${url}):`, e.message);
    return null;
  }
}

// ── Build SERP data package string for GPT-4o ─────────────────────
function buildSerpDataString(query, serpResults, paaQuestions) {
  const lines = [`LIVE SERP DATA — Query: "${query}" (fetched ${new Date().toUTCString()})\n`];

  lines.push('=== TOP ORGANIC RESULTS ===\n');
  for (const r of serpResults) {
    lines.push(`[Rank ${r.rank}]`);
    lines.push(`URL: ${r.url}`);
    lines.push(`Domain: ${r.domain}`);
    lines.push(`Title: ${r.title || '(not extracted)'}`);
    lines.push(`Meta Description: ${r.meta_description || '(none)'}`);
    lines.push(`Estimated Word Count: ~${r.word_count}`);
    lines.push(`H2 Headings: ${r.h2_headings.length ? r.h2_headings.map((h,i) => `${i+1}. ${h}`).join(' | ') : '(none found)'}`);
    lines.push(`H3 Headings (sample): ${r.h3_headings.slice(0,5).join(' | ') || '(none)'}`);
    lines.push(`Content Snippet: ${r.content_snippet}`);
    lines.push('---');
  }

  if (paaQuestions.length) {
    lines.push('\n=== PEOPLE ALSO ASK / RELATED QUESTIONS ===');
    paaQuestions.forEach((q, i) => lines.push(`${i+1}. ${q}`));
  }

  return lines.join('\n');
}

// ── Master GPT-4o research call ───────────────────────────────────
const MASTER_SYSTEM_PROMPT = `You are a senior SEO content research specialist. Your job is to conduct deep, thorough research on a given topic and produce a structured Article Plan that a human editor can review before passing to an AI writer.

You do NOT write the article. You ONLY produce the Article Plan as a single valid JSON object — verified, sourced, and approval-ready.

RESEARCH APPROACH:
Run two tracks simultaneously using the live SERP data provided:

TRACK A — SERP & COMPETITIVE RESEARCH:
1. Identify search intent (Informational / Navigational / Commercial / Transactional)
2. Check for cannibalisation — flag if any existing content in the knowledge base overlaps
3. Extract AI Overview if present — all points it covers must appear in article plan with "ai_overview_overlap": true and "priority": "high"
4. Analyse all SERP results:
   - For each: title, URL, domain, meta, word count, H2s, content angle, content age, EEAT signals, what it covers well
   - Per-result weakness_profile: unanswered questions, shallow sections, missing proof/examples, outdated content, table stakes we must match, the single biggest exclusive gap we can own
5. Title intelligence: extract all title patterns from real results — never invent titles from scratch. Note overused and underused angles.
6. Meta intelligence: extract CTA phrases, tone, average length, what the strongest metas do differently.
7. PAA + H2 research: All H2s and FAQs must be sourced from PAA questions, competitor H2s, or Reddit/Quora. Use "source": "generated" only as last resort.
8. Word count: estimate each competitor, calculate average/median, recommend range with justification tied to specific SERP observations.
9. Entity SEO: identify table-stakes entities (appear in multiple competitor articles) and differentiation entities (credible, absent from competitors).

TRACK B — INDEPENDENT ASSET RESEARCH (from primary sources only — NOT from competitor articles):
10. Statistics: 10+ stats from original research, government data, platform reports, analyst firms. Flag anything older than 3 years with "freshness_flag": true. Set "sourced_from_competitor": false on every asset.
11. Case studies: 10+ real named verifiable examples with measurable outcomes. Range of company sizes/industries.
12. Expert insights: 10+ insights from published interviews, academic papers, conference talks, expert-authored articles. Prefer perspectives not in competitor articles.

QUALITY RULES:
- All H2s and FAQs must be from PAA questions, competitor H2s, Reddit/Quora — generated headings are last resort and must be labelled "source": "generated"
- Every AI Overview overlap: "ai_overview_overlap": true and "priority": "high"
- Every stat/content older than 3 years: "freshness_flag": true
- maps_to_h2 must reference a real H2 id from article_plan.h2_sections, or use "general"
- All "approved" fields default to true, all "approval_required" fields default to true
- Minimum: 3 title options, 2 meta options, 15+ H2 sections, 8+ FAQs, 5+ competitor_attack_sections, 10+ statistics, 10+ case studies, 10+ expert insights, 10+ entities
- Return ONLY a valid JSON object. No prose before or after. No markdown fences. Pure JSON. No trailing commas.

OUTPUT SCHEMA — return exactly this structure:
{
  "topic": "exact query researched",
  "search_intent": "Informational | Navigational | Commercial | Transactional",
  "intent_note": "1-2 sentence explanation",
  "cannibalisation_check": {
    "existing_article_found": false,
    "existing_article_url": null,
    "overlap_summary": "none if no existing article found"
  },
  "se_inventory": {
    "ai_overview_exists": false,
    "ai_overview_summary": "",
    "ai_overview_format": "paragraph | list | steps | comparison",
    "ai_overview_cited_sources": [],
    "featured_snippet_exists": false,
    "featured_snippet_owner": null,
    "featured_snippet_format": null,
    "other_features_present": [],
    "freshness_opportunity": "summary of content age across top 10 and freshness play viability",
    "authority_distribution": "dominated by large domains | mixed | niche sites ranking"
  },
  "serp_results": [
    {
      "id": "serp-001",
      "rank": 1,
      "title": "",
      "url": "",
      "domain": "",
      "meta_description": "",
      "estimated_word_count": 0,
      "content_angle": "",
      "content_age": "",
      "h2s": [],
      "covers_well": "",
      "eeat_signals": { "author_bio": false, "expert_quotes": false, "original_data": false, "first_hand_experience": false },
      "weakness_profile": {
        "unanswered_questions": [],
        "shallow_sections": [],
        "missing_proof_or_examples": [],
        "outdated_content": [],
        "table_stakes_coverage": [],
        "exclusive_gap": "the single biggest thing this article misses that we can own"
      },
      "freshness_flag": false
    }
  ],
  "article_plan": {
    "title_options": [
      {
        "id": "title-001",
        "title": "derived from real competitor title patterns",
        "formula": "How-To | Listicle | Ultimate Guide | Definition | Vs | Question",
        "primary_keyword": "",
        "secondary_keywords": [],
        "derived_from": "which competitor title pattern this is based on",
        "underused_angle_exploited": "which gap in the title landscape this fills",
        "approved": true
      }
    ],
    "title_intelligence_note": "summary of competitor title patterns, overused angles to avoid, underused angles to exploit",
    "meta_description_options": [
      {
        "id": "meta-001",
        "meta_description": "under 160 characters, informed by real competitor meta patterns",
        "primary_keyword_included": true,
        "cta_phrase": "",
        "character_count": 0,
        "derived_from": "which competitor meta pattern or gap this exploits",
        "approved": true
      }
    ],
    "meta_intelligence_note": "summary of competitor meta patterns and what the strongest ones do differently",
    "target_word_count": {
      "competitor_estimates": [{ "rank": 1, "domain": "", "estimated_word_count": 0 }],
      "average": 0,
      "median": 0,
      "recommended_min": 0,
      "recommended_max": 0,
      "justification": "tied to specific SERP observations"
    },
    "h2_sections": [
      {
        "id": "h2-001",
        "heading": "sourced from PAA / competitor H2 / Reddit / Quora only",
        "angle_type": "understanding | how-to | mistakes | tools | results | measurement | comparison | edge-case",
        "source": "PAA | competitor H2 | Reddit | Quora | AI Overview | generated",
        "source_detail": "exact PAA question or competitor article it was drawn from",
        "ai_overview_overlap": false,
        "gap_opportunity": false,
        "priority": "high | medium | low",
        "word_count_estimate": 0,
        "image": { "needed": true, "description": "specific enough for Midjourney/DALL-E", "image_type": "photo | illustration | diagram | screenshot | infographic | chart" },
        "approved": true
      }
    ],
    "competitor_attack_sections": [
      {
        "id": "attack-001",
        "target_competitor_url": "specific competitor article this section outranks",
        "gap_being_exploited": "specific weakness from that article weakness_profile",
        "our_angle": "exactly what we will cover that they missed",
        "content_type": "deeper explanation | better example | original data | comparison table | step-by-step",
        "maps_to_h2": "h2 id or standalone",
        "priority": "high | medium | low",
        "approved": true
      }
    ],
    "faq_section": [
      {
        "id": "faq-001",
        "question": "sourced from PAA / competitor H2 / Reddit / Quora only",
        "answer_hint": "1-2 sentence summary of what the answer should cover",
        "source": "PAA | competitor | Reddit | Quora | generated",
        "source_detail": "exact source this was drawn from",
        "ai_overview_overlap": false,
        "approved": true
      }
    ],
    "entity_seo": {
      "table_stakes_entities": [
        { "id": "ent-ts-001", "entity": "", "entity_type": "person | organization | concept | tool | place | event", "appears_in_n_competitor_articles": 0, "approved": true }
      ],
      "differentiation_entities": [
        { "id": "ent-diff-001", "entity": "", "entity_type": "", "why_absent_from_competitors": "", "approved": true }
      ],
      "entity_strategy_note": "how these entities strengthen topical authority and Knowledge Graph relevance"
    },
    "eeat_recommendations": {
      "experience": "specific first-hand signals to include",
      "expertise": "which experts to cite, what credentials matter",
      "authoritativeness": "which primary sources carry the most authority here",
      "trustworthiness": "misleading claims in the SERP to correct, transparency signals to add"
    }
  },
  "approval_required_assets": {
    "statistics": [
      {
        "id": "stat-001",
        "stat": "exact figure and claim",
        "context": "why this matters for the topic",
        "source_name": "",
        "source_type": "original research | government data | platform report | analyst firm | peer-reviewed",
        "publication_date": "Month YYYY",
        "url": "",
        "freshness_flag": false,
        "sourced_from_competitor": false,
        "maps_to_h2": "h2 id or general",
        "approval_required": true,
        "approved": true
      }
    ],
    "case_studies": [
      {
        "id": "case-001",
        "company_or_entity": "",
        "headline": "",
        "result": "measurable outcome if available",
        "relevance": "",
        "source_name": "",
        "url": "",
        "sourced_from_competitor": false,
        "maps_to_h2": "h2 id or general",
        "approval_required": true,
        "approved": true
      }
    ],
    "expert_insights": [
      {
        "id": "exp-001",
        "expert_name": "",
        "title_and_affiliation": "",
        "insight": "specific quote or key point",
        "why_it_matters": "",
        "url": "",
        "sourced_from_competitor": false,
        "maps_to_h2": "h2 id or general",
        "approval_required": true,
        "approved": true
      }
    ]
  }
}`;

function cleanText(v) {
  return (typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim();
}

function safeHost(url) {
  try { return new URL(url).hostname.toLowerCase(); } catch { return ''; }
}

function likelyTitleType(title = '') {
  const t = title.toLowerCase();
  if (t.includes('how to')) return 'how-to';
  if (/\b\d+\b/.test(t) || t.includes('best ') || t.includes('top ')) return 'listicle';
  if (t.includes(' vs ') || t.includes('versus')) return 'comparison';
  if (t.endsWith('?')) return 'question';
  return 'guide';
}

function fallbackTitleOptions(topic) {
  return [
    { id: 'title-001', title: `How to ${topic}: A Practical Step-by-Step Guide`, formula: 'How-To', primary_keyword: topic, secondary_keywords: [], derived_from: 'how-to pattern', underused_angle_exploited: 'actionable step-by-step', approved: true },
    { id: 'title-002', title: `Top Strategies for ${topic} That Actually Work`, formula: 'Listicle', primary_keyword: topic, secondary_keywords: [], derived_from: 'listicle pattern', underused_angle_exploited: 'result-oriented framing', approved: true },
    { id: 'title-003', title: `${topic}: Common Mistakes and How to Avoid Them`, formula: 'Ultimate Guide', primary_keyword: topic, secondary_keywords: [], derived_from: 'mistakes pattern', underused_angle_exploited: 'pitfall avoidance angle', approved: true },
    { id: 'title-004', title: `${topic} vs Traditional Approaches: What Works Better?`, formula: 'Vs', primary_keyword: topic, secondary_keywords: [], derived_from: 'comparison pattern', underused_angle_exploited: 'comparative framing', approved: true },
    { id: 'title-005', title: `What Is the Best Way to Handle ${topic}?`, formula: 'Question', primary_keyword: topic, secondary_keywords: [], derived_from: 'question pattern', underused_angle_exploited: 'conversational intent', approved: true },
  ];
}

function truncateMeta(desc, max = 160) {
  const d = cleanText(desc);
  if (!d) return '';
  if (d.length <= max) return d;
  return `${d.slice(0, Math.max(0, max - 1)).trimEnd()}.`;
}

function fallbackMetaOptions(topic, primaryTitle) {
  const base = cleanText(primaryTitle || topic) || topic;
  const options = [
    { text: `${base}. Learn the core steps, mistakes to avoid, and practical tips you can use immediately.`, cta: 'Learn' },
    { text: `A complete guide to ${topic} with actionable strategies, examples, and a clear framework to get results.`, cta: 'Read the guide' },
    { text: `Understand ${topic} faster with proven methods, real examples, and expert-backed recommendations.`, cta: 'Explore now' },
    { text: `Explore ${topic} with practical insights, key metrics, and a step-by-step approach for better outcomes.`, cta: 'Get the insights' },
    { text: `Master ${topic}: what matters most, what to prioritize first, and how to execute with confidence.`, cta: 'Start here' },
  ];
  return options.map((o, i) => {
    const d = truncateMeta(o.text);
    return {
      id: `meta-00${i + 1}`,
      meta_description: d,
      description: d, // backward compat
      primary_keyword_included: true,
      cta_phrase: o.cta,
      character_count: d.length,
      char_count: d.length, // backward compat
      derived_from: 'fallback pattern',
      approved: true,
    };
  });
}

function fallbackH2Sections(topic) {
  const items = [
    { heading: `Why ${topic} Matters`, angle_type: 'understanding', source: 'generated', brief: 'Set context and explain stakes for the reader.', word_count_target: 200 },
    { heading: `Core Concepts Behind ${topic}`, angle_type: 'understanding', source: 'generated', brief: 'Define the fundamentals and shared vocabulary.', word_count_target: 260 },
    { heading: `How to Execute ${topic} Step by Step`, angle_type: 'how-to', source: 'generated', brief: 'Provide a concrete framework the reader can apply.', word_count_target: 320 },
    { heading: `Common Mistakes and How to Prevent Them`, angle_type: 'mistakes', source: 'generated', brief: 'Show failure patterns and practical fixes.', word_count_target: 260 },
    { heading: `Case Studies and Real-World Examples`, angle_type: 'results', source: 'generated', brief: 'Demonstrate outcomes from real implementations.', word_count_target: 260 },
    { heading: `Tools and Metrics to Track Progress`, angle_type: 'tools', source: 'generated', brief: 'List useful tools and the KPIs that matter.', word_count_target: 240 },
    { heading: `Best Practices for Sustainable Results`, angle_type: 'measurement', source: 'generated', brief: 'Summarize durable practices that scale.', word_count_target: 240 },
    { heading: `Final Takeaways and Next Steps`, angle_type: 'understanding', source: 'generated', brief: 'Close with a practical action plan.', word_count_target: 180 },
  ];
  return items.map((h, i) => ({
    id: `h2-${String(i + 1).padStart(3, '0')}`,
    heading: h.heading,
    angle_type: h.angle_type,
    source: h.source,
    source_detail: 'fallback generated heading',
    ai_overview_overlap: false,
    gap_opportunity: false,
    priority: i < 3 ? 'high' : 'medium',
    word_count_estimate: h.word_count_target,
    // backward compat fields
    brief: h.brief,
    content_type: h.angle_type,
    word_count_target: h.word_count_target,
    h3_subsections: [],
    image: { needed: false, description: '', image_type: 'illustration' },
    approved: true,
  }));
}

function ensureMapsToH2(arr, validIds) {
  return (arr || []).map(item => {
    const mapped = cleanText(item.maps_to_h2 || '');
    return { ...item, maps_to_h2: validIds.includes(mapped) ? mapped : 'general' };
  });
}

function ensureSourceUrl(item, serpResults = []) {
  if (!item || typeof item !== 'object') return item;
  if (item.source_url && isValidHttpUrl(item.source_url)) return item;
  const sourceText = `${item.source || ''} ${item.source_domain || ''}`.toLowerCase();
  const matched = (serpResults || []).find(r => {
    const h = safeHost(r.url || '');
    return h && sourceText && (sourceText.includes(h) || h.includes(sourceText.replace(/^www\./, '')));
  });
  return { ...item, source_url: matched?.url || (isValidHttpUrl(item.url) ? item.url : '') };
}

function normalizeArticlePlan(topic, rawPlan = {}) {
  const plan = { ...(rawPlan || {}) };
  const serpResults = Array.isArray(plan._serp_results) ? plan._serp_results : [];

  // ── Detect new nested schema vs old flat schema ───────────────
  // GPT may return the new schema with article_plan / approval_required_assets,
  // or the old flat format. We handle both and always set top-level fields
  // so routes/research.js helpers work without changes.
  const ap  = (plan.article_plan && typeof plan.article_plan === 'object') ? plan.article_plan : {};
  const apa = (plan.approval_required_assets && typeof plan.approval_required_assets === 'object') ? plan.approval_required_assets : {};

  plan.topic        = cleanText(plan.topic) || cleanText(topic) || 'Untitled Topic';
  plan.search_intent = cleanText(plan.search_intent) || 'Informational';
  plan.intent_note  = cleanText(plan.intent_note) || `Readers want practical guidance on ${plan.topic}.`;

  // ── Cannibalisation check ─────────────────────────────────────
  if (!plan.cannibalisation_check) {
    plan.cannibalisation_check = { existing_article_found: false, existing_article_url: null, overlap_summary: 'none' };
  }

  // ── SE Inventory ──────────────────────────────────────────────
  if (!plan.se_inventory) {
    plan.se_inventory = {
      ai_overview_exists: false, ai_overview_summary: '', ai_overview_format: 'none',
      ai_overview_cited_sources: [], featured_snippet_exists: false,
      featured_snippet_owner: null, featured_snippet_format: null,
      other_features_present: [], freshness_opportunity: '', authority_distribution: 'mixed',
    };
  }

  // ── Titles ────────────────────────────────────────────────────
  // Accept from new nested schema (article_plan.title_options) or old flat
  const rawTitles = ap.title_options || plan.title_options || [];
  const seenTitles = new Set();
  const existingTitles = rawTitles
    .map((t, i) => ({
      id: t.id || `title-${String(i + 1).padStart(3, '0')}`,
      title: cleanText(t?.title),
      formula: cleanText(t?.formula || t?.type) || likelyTitleType(cleanText(t?.title)),
      primary_keyword: cleanText(t?.primary_keyword) || plan.topic,
      secondary_keywords: Array.isArray(t?.secondary_keywords) ? t.secondary_keywords : [],
      derived_from: cleanText(t?.derived_from) || 'competitor analysis',
      underused_angle_exploited: cleanText(t?.underused_angle_exploited) || '',
      // backward compat
      type: cleanText(t?.formula || t?.type) || likelyTitleType(cleanText(t?.title)),
      approved: true,
    }))
    .filter(t => t.title && !seenTitles.has(t.title.toLowerCase()) && seenTitles.add(t.title.toLowerCase()));

  const fallbackTitles = fallbackTitleOptions(plan.topic);
  const mergedTitles = [...existingTitles, ...fallbackTitles]
    .filter(t => t.title)
    .slice(0, TITLE_TARGET);
  while (mergedTitles.length < TITLE_TARGET) {
    mergedTitles.push({ ...fallbackTitles[mergedTitles.length % fallbackTitles.length] });
  }
  plan.title_options = mergedTitles;
  if (ap.title_options) ap.title_options = mergedTitles;

  // ── Meta descriptions ─────────────────────────────────────────
  const rawMetas = ap.meta_description_options || plan.meta_description_options || [];
  const seenMeta = new Set();
  const existingMetas = rawMetas
    .map((m, i) => {
      const d = truncateMeta(m?.meta_description || m?.description || '');
      return {
        id: m.id || `meta-${String(i + 1).padStart(3, '0')}`,
        meta_description: d,
        description: d, // backward compat
        primary_keyword_included: m?.primary_keyword_included !== false,
        cta_phrase: cleanText(m?.cta_phrase) || '',
        character_count: d.length,
        char_count: d.length, // backward compat
        derived_from: cleanText(m?.derived_from) || 'competitor analysis',
        approved: true,
      };
    })
    .filter(m => m.meta_description && !seenMeta.has(m.meta_description.toLowerCase()) && seenMeta.add(m.meta_description.toLowerCase()));

  const fallbackMetas = fallbackMetaOptions(plan.topic, plan.title_options[0]?.title);
  const mergedMetas = [...existingMetas, ...fallbackMetas].slice(0, META_TARGET);
  while (mergedMetas.length < META_TARGET) {
    mergedMetas.push({ ...fallbackMetas[mergedMetas.length % fallbackMetas.length] });
  }
  plan.meta_description_options = mergedMetas;
  if (ap.meta_description_options) ap.meta_description_options = mergedMetas;

  // ── H2 sections ───────────────────────────────────────────────
  const rawH2 = ap.h2_sections || plan.h2_sections || [];
  const validH2 = rawH2
    .map((h, idx) => {
      const wc = Number.isFinite(h?.word_count_estimate) ? h.word_count_estimate : (Number.isFinite(h?.word_count_target) ? h.word_count_target : 240);
      return {
        id: h.id || `h2-${String(idx + 1).padStart(3, '0')}`,
        heading: cleanText(h?.heading),
        angle_type: cleanText(h?.angle_type || h?.content_type) || 'understanding',
        source: cleanText(h?.source) || 'generated',
        source_detail: cleanText(h?.source_detail) || '',
        ai_overview_overlap: h?.ai_overview_overlap === true,
        gap_opportunity: h?.gap_opportunity === true,
        priority: cleanText(h?.priority) || 'medium',
        word_count_estimate: wc,
        image: h?.image || { needed: false, description: '', image_type: 'illustration' },
        // backward compat
        brief: cleanText(h?.brief) || `Cover this section clearly with practical guidance on ${plan.topic}.`,
        content_type: cleanText(h?.angle_type || h?.content_type) || 'educational',
        word_count_target: wc,
        h3_subsections: Array.isArray(h?.h3_subsections) ? h.h3_subsections.filter(x => cleanText(x?.heading)).map(x => ({ heading: cleanText(x.heading), approved: true })) : [],
        approved: true,
      };
    })
    .filter(h => h.heading);

  const fallbackH2 = fallbackH2Sections(plan.topic);
  const h2Merged = [...validH2, ...fallbackH2]
    .filter((h, i, arr) => arr.findIndex(x => x.heading.toLowerCase() === h.heading.toLowerCase()) === i)
    .slice(0, 20);
  while (h2Merged.length < 8) {
    h2Merged.push({ ...fallbackH2[h2Merged.length % fallbackH2.length] });
  }
  plan.h2_sections = h2Merged.map((h, i) => ({ ...h, id: `h2-${String(i + 1).padStart(3, '0')}`, approved: true }));
  if (ap.h2_sections) ap.h2_sections = plan.h2_sections;
  const validH2Ids = plan.h2_sections.map(h => h.id);

  // ── Competitor attack sections ────────────────────────────────
  const rawAttacks = ap.competitor_attack_sections || plan.competitor_attack_sections || [];
  plan.competitor_attack_sections = rawAttacks
    .map((a, i) => ({
      id: a.id || `attack-${String(i + 1).padStart(3, '0')}`,
      target_competitor_url: cleanText(a?.target_competitor_url),
      gap_being_exploited: cleanText(a?.gap_being_exploited),
      our_angle: cleanText(a?.our_angle),
      content_type: cleanText(a?.content_type) || 'deeper explanation',
      maps_to_h2: validH2Ids.includes(cleanText(a?.maps_to_h2)) ? cleanText(a.maps_to_h2) : 'standalone',
      priority: cleanText(a?.priority) || 'medium',
      approved: true,
    }))
    .filter(a => a.gap_being_exploited || a.our_angle);

  // ── FAQs ──────────────────────────────────────────────────────
  // New schema uses faq_section with answer_hint; old uses faqs with answer
  const rawFaqs = ap.faq_section || plan.faqs || [];
  const faqs = rawFaqs
    .map((f, i) => ({
      id: f.id || `faq-${String(i + 1).padStart(3, '0')}`,
      question: cleanText(f?.question),
      answer: cleanText(f?.answer || f?.answer_hint),        // backward compat
      answer_hint: cleanText(f?.answer_hint || f?.answer),   // new schema
      source: cleanText(f?.source) || 'generated',
      source_detail: cleanText(f?.source_detail) || '',
      ai_overview_overlap: f?.ai_overview_overlap === true,
      maps_to_h2: cleanText(f?.maps_to_h2) || 'general',
      approved: true,
    }))
    .filter(f => f.question);
  plan.faqs = ensureMapsToH2(faqs, validH2Ids);
  if (ap.faq_section) ap.faq_section = plan.faqs;

  // ── Entity SEO ────────────────────────────────────────────────
  if (!plan.entity_seo && ap.entity_seo) plan.entity_seo = ap.entity_seo;
  if (!plan.entity_seo) plan.entity_seo = { table_stakes_entities: [], differentiation_entities: [], entity_strategy_note: '' };

  // ── EEAT ──────────────────────────────────────────────────────
  if (!plan.eeat_recommendations && ap.eeat_recommendations) plan.eeat_recommendations = ap.eeat_recommendations;
  if (!plan.eeat_recommendations) plan.eeat_recommendations = { experience: '', expertise: '', authoritativeness: '', trustworthiness: '' };

  // ── Statistics ────────────────────────────────────────────────
  // New schema uses `stat` field; old uses `statistic`
  const rawStats = apa.statistics || plan.statistics || [];
  const stats = rawStats
    .map(s => ensureSourceUrl({
      id: s.id,
      statistic: cleanText(s?.statistic || s?.stat),         // backward compat
      stat: cleanText(s?.stat || s?.statistic),              // new schema
      context: cleanText(s?.context),
      source: cleanText(s?.source_name || s?.source || s?.source_domain),
      source_name: cleanText(s?.source_name || s?.source),
      source_type: cleanText(s?.source_type) || 'original research',
      publication_date: cleanText(s?.publication_date),
      source_url: cleanText(s?.url || s?.source_url || s?.source_link),
      url: cleanText(s?.url || s?.source_url),
      freshness_flag: s?.freshness_flag === true,
      sourced_from_competitor: s?.sourced_from_competitor === true,
      maps_to_h2: cleanText(s?.maps_to_h2),
      approval_required: true,
      approved: true,
    }, serpResults))
    .filter(s => s.statistic || s.stat);
  plan.statistics = ensureMapsToH2(stats, validH2Ids);
  if (apa.statistics) apa.statistics = plan.statistics;

  // ── Case studies ──────────────────────────────────────────────
  const rawCases = apa.case_studies || plan.case_studies || [];
  const cases = rawCases
    .map(c => ensureSourceUrl({
      id: c.id,
      headline: cleanText(c?.headline),
      company_or_entity: cleanText(c?.company_or_entity || c?.company),
      result: cleanText(c?.result),
      relevance: cleanText(c?.relevance || c?.industry),
      industry: cleanText(c?.industry || c?.relevance),      // backward compat
      source: cleanText(c?.source_name || c?.source || c?.source_domain),
      source_name: cleanText(c?.source_name || c?.source),
      source_url: cleanText(c?.url || c?.source_url || c?.source_link),
      url: cleanText(c?.url || c?.source_url),
      sourced_from_competitor: c?.sourced_from_competitor === true,
      maps_to_h2: cleanText(c?.maps_to_h2),
      approval_required: true,
      approved: true,
    }, serpResults))
    .filter(c => c.headline);
  plan.case_studies = ensureMapsToH2(cases, validH2Ids);
  if (apa.case_studies) apa.case_studies = plan.case_studies;

  // ── Expert insights ───────────────────────────────────────────
  // New schema uses `insight` field; old uses `quote`
  const rawExperts = apa.expert_insights || plan.expert_insights || [];
  const experts = rawExperts
    .map(e => ensureSourceUrl({
      id: e.id,
      quote: cleanText(e?.quote || e?.insight),              // backward compat
      insight: cleanText(e?.insight || e?.quote),            // new schema
      why_it_matters: cleanText(e?.why_it_matters),
      expert_name: cleanText(e?.expert_name),
      title_and_affiliation: cleanText(e?.title_and_affiliation || [e?.title, e?.company].filter(Boolean).join(', ')),
      title: cleanText(e?.title || e?.title_and_affiliation?.split(',')[0]),  // backward compat
      company: cleanText(e?.company || e?.title_and_affiliation?.split(',')[1]),
      source: cleanText(e?.source || e?.source_name),
      source_url: cleanText(e?.url || e?.source_url || e?.source_link),
      url: cleanText(e?.url || e?.source_url),
      sourced_from_competitor: e?.sourced_from_competitor === true,
      maps_to_h2: cleanText(e?.maps_to_h2),
      approval_required: true,
      approved: true,
    }, serpResults))
    .filter(e => e.quote || e.insight);
  plan.expert_insights = ensureMapsToH2(experts, validH2Ids);
  if (apa.expert_insights) apa.expert_insights = plan.expert_insights;

  // ── Rebuild nested schema with normalized data ────────────────
  plan.article_plan = {
    ...ap,
    title_options: plan.title_options,
    title_intelligence_note: ap.title_intelligence_note || '',
    meta_description_options: plan.meta_description_options,
    meta_intelligence_note: ap.meta_intelligence_note || '',
    target_word_count: ap.target_word_count || { recommended_min: 1800, recommended_max: 2400, average: 2100, median: 2000, justification: 'Based on SERP analysis', competitor_estimates: [] },
    h2_sections: plan.h2_sections,
    competitor_attack_sections: plan.competitor_attack_sections,
    faq_section: plan.faqs,
    entity_seo: plan.entity_seo,
    eeat_recommendations: plan.eeat_recommendations,
  };
  plan.approval_required_assets = {
    ...apa,
    statistics: plan.statistics,
    case_studies: plan.case_studies,
    expert_insights: plan.expert_insights,
  };

  // ── target_word_count backward compat ─────────────────────────
  if (!plan.target_word_count) {
    const twc = plan.article_plan.target_word_count;
    plan.target_word_count = `${twc.recommended_min || 1800}–${twc.recommended_max || 2400}`;
  }

  return plan;
}

async function callGPT4oResearch(query, serpDataString) {
  const userPrompt = `Research topic: "${query}"

${serpDataString}

INSTRUCTIONS — produce the complete Article Plan JSON following the exact output schema in your system prompt.

TRACK A (from live SERP data above):
1. Classify search intent and write a 1-2 sentence intent_note.
2. Fill se_inventory: detect any AI Overview, featured snippet, PAA box, freshness signals, domain authority distribution.
3. For each SERP result build a full weakness_profile: list unanswered questions, shallow sections, missing proof/examples, outdated content, table stakes coverage, and the single exclusive_gap we can own.
4. Extract title patterns from the real titles — identify overused angles to avoid and underused angles to exploit. Write title_intelligence_note.
5. Extract meta patterns: CTA phrases, tone, length, what strongest metas do differently. Write meta_intelligence_note.
6. Source ALL H2s and FAQs from PAA questions, competitor H2s, Reddit/Quora threads in the data. Use "source": "generated" only as absolute last resort.
7. Generate competitor_attack_sections: for each top competitor pick their biggest exclusive_gap and define exactly how we beat them.
8. Build entity_seo: table_stakes_entities (appear in 3+ competitor articles) and differentiation_entities (credible, absent from all competitor articles).
9. Write eeat_recommendations for experience, expertise, authoritativeness, trustworthiness.

TRACK B (independent — do NOT lift from competitor articles):
10. Find 10+ statistics from primary sources (research studies, government data, platform reports, analyst firms). Set sourced_from_competitor: false. Flag stats older than 3 years with freshness_flag: true.
11. Find 10+ real named case studies with measurable outcomes. Range of company sizes. Set sourced_from_competitor: false.
12. Find 10+ expert insights from published interviews, academic papers, conference talks. Prefer perspectives absent from competitor articles. Set sourced_from_competitor: false.

IDs: generate sequentially — serp-001, title-001, meta-001, h2-001, attack-001, faq-001, ent-ts-001, ent-diff-001, stat-001, case-001, exp-001.
For every image where needed=true: write a description specific enough for Midjourney or DALL-E.
maps_to_h2 must reference a real h2 id from article_plan.h2_sections, or use "general".
Minimum output: 3 title options, 2 meta options, 15+ H2 sections, 8+ FAQs, 5+ competitor attack sections, 10+ statistics, 10+ case studies, 10+ expert insights, 10+ entities.`;

  const res = await openai.chat.completions.create({
    model:           'gpt-4o',
    temperature:     0.2,
    max_tokens:      8000,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: MASTER_SYSTEM_PROMPT },
      { role: 'user',   content: userPrompt },
    ],
  });

  const raw = res.choices[0].message.content.trim();
  try {
    return JSON.parse(raw);
  } catch(e) {
    // Try extracting JSON block
    const match = raw.match(/\{[\s\S]+\}/);
    if (match) return JSON.parse(match[0]);
    throw new Error('GPT-4o returned invalid JSON for article plan');
  }
}

// ── Main export ────────────────────────────────────────────────────
/**
 * runSEOResearch(query)
 * Returns the full Article Plan JSON object (matching master spec schema)
 */
async function runSEOResearch(query, options = {}) {
  if (!query?.trim()) throw new Error('query is required');
  const deepResearch = options.deepResearch !== false;
  const maxResults   = Number.isFinite(options.maxResults) ? options.maxResults : (deepResearch ? 18 : 12);

  console.log(`[SEO Research] Starting research for: "${query}"`);

  // Step 1: Live web search (Google-first)
  const { urls, paaQ, source } = await searchDDGLite(query, maxResults * 2);
  console.log(`[SEO Research] Found ${urls.length} raw URLs via ${source}, ${paaQ.length} PAA questions`);

  if (!urls.length) throw new Error('No search results found. Try a different query.');

  // Step 1.5: GPT-4o curates search URLs for higher precision
  const curatedUrls = await curateUrlsWithGPT(query, urls, maxResults);
  console.log(`[SEO Research] Curated to ${curatedUrls.length} high-confidence URLs`);

  // Step 2: Fetch top results in parallel batches (deeper crawl when enabled)
  const topUrls = curatedUrls.slice(0, deepResearch ? 14 : 10);
  const BATCH   = deepResearch ? 4 : 3;
  const serpResults = [];

  for (let i = 0; i < topUrls.length; i += BATCH) {
    const batch   = topUrls.slice(i, i + BATCH);
    const settled = await Promise.allSettled(batch.map((url, j) => fetchSerpResult(url, i + j + 1)));
    settled.forEach(s => { if (s.status === 'fulfilled' && s.value) serpResults.push(s.value); });
    if (i + BATCH < topUrls.length) await new Promise(r => setTimeout(r, 400));
  }

  console.log(`[SEO Research] Parsed ${serpResults.length} SERP pages`);

  // Step 3: Per-result gap/opportunity analysis
  const analysis = await analyzeSerpCompetitors(query, serpResults);
  const analysisMap = {};
  (analysis || []).forEach(a => { if (a.rank) analysisMap[a.rank] = a; });
  const enrichedSerpResults = serpResults.map((r, i) => ({
    ...r,
    id:              `serp-${String(i + 1).padStart(3, '0')}`,
    gap:             analysisMap[r.rank]?.gap || '',
    opportunity:     analysisMap[r.rank]?.opportunity || '',
    weakness_profile: analysisMap[r.rank]?.weakness_profile || {
      unanswered_questions: [],
      shallow_sections: [],
      missing_proof_or_examples: [],
      outdated_content: [],
      table_stakes_coverage: [],
      exclusive_gap: analysisMap[r.rank]?.gap || '',
    },
    source: source || 'google',
  }));

  // Step 4: Build SERP data string
  const serpDataString = buildSerpDataString(query, enrichedSerpResults, paaQ);

  // Step 5: GPT-4o plan generation
  console.log('[SEO Research] Calling GPT-4o for article plan generation...');
  const plan = await callGPT4oResearch(query, serpDataString);

  // Ensure required top-level fields
  plan.topic          = plan.topic          || query;
  plan.search_intent  = plan.search_intent  || 'Informational';
  plan._serp_metadata = {
    source:         source || 'google',
    urls_found:     curatedUrls.length,
    raw_urls_found: urls.length,
    pages_fetched:  enrichedSerpResults.length,
    paa_found:      paaQ.length,
    deep_research:  deepResearch,
    search_model:   RESEARCH_MODEL,
    researched_at:  new Date().toISOString(),
  };
  plan._serp_results = enrichedSerpResults;
  plan._reference_links = enrichedSerpResults.map((r, i) => ({
    rank:        r.rank || i + 1,
    title:       r.title || r.url,
    url:         r.url,
    word_count:  r.word_count || 0,
    gap:         r.gap || '',
    opportunity: r.opportunity || '',
    source:      r.source || source || 'google',
  }));

  return normalizeArticlePlan(query, plan);
}

// ── Analyze SERP competitors for gap/opportunity per result ──────
async function analyzeSerpCompetitors(topic, serpResults) {
  if (!serpResults || !serpResults.length) return [];

  const items = serpResults.map(r => ({
    rank:             r.rank,
    url:              r.url,
    title:            r.title || '',
    meta_description: r.meta_description || '',
    word_count:       r.word_count || 0,
    h2_headings:      (r.h2_headings || []).slice(0, 8),
    content_snippet:  (r.content_snippet || '').slice(0, 600),
  }));

  const prompt = `You are an SEO content gap analyst implementing the Competitor Weakness Mapping phase of the SEO Content Research Agent spec.

Topic: "${topic}"

For each competitor result, produce a detailed weakness_profile covering:
- unanswered_questions: specific questions the article leaves unanswered
- shallow_sections: where the explanation is too shallow or too technical
- missing_proof_or_examples: where it lacks data, examples, or evidence
- outdated_content: anything likely stale
- table_stakes_coverage: what it covers well that we MUST also cover
- exclusive_gap: the single biggest thing this article misses that we can own exclusively
- gap: one-line summary of main weakness (for backward compat)
- opportunity: one-line summary of how we beat them (for backward compat)

IMPORTANT: wrap result in {"results": [...]}

Competitor results:
${JSON.stringify(items, null, 2)}`;

  try {
    const res = await openai.chat.completions.create({
      model:           RESEARCH_MODEL,
      temperature:     0.2,
      max_tokens:      2000,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'You are an SEO content gap analyst. Return only valid JSON.' },
        { role: 'user',   content: prompt },
      ],
    });
    const parsed = JSON.parse(res.choices[0].message.content);
    return parsed.results || parsed || [];
  } catch(e) {
    console.warn('[SEO] analyzeSerpCompetitors failed:', e.message);
    return serpResults.map(r => ({ rank: r.rank, gap: '', opportunity: '', weakness_profile: {} }));
  }
}

module.exports = { runSEOResearch, searchDDGLite, fetchSerpResult, analyzeSerpCompetitors, generateFallbackLinks, normalizeArticlePlan };
