/**
 * wordpress.js — WordPress REST API client
 * Uses native fetch (Node 18+). No extra dependencies needed.
 *
 * WordPress setup:
 *  1. Install WP locally (e.g. LocalWP, XAMPP, or Docker)
 *  2. In WP Admin → Users → Your Profile → Application Passwords → create one
 *  3. Set WP_URL, WP_USERNAME, WP_APP_PASSWORD in product config
 */

const db = require('../database');

// ──────────────────────────────────────────────
// Build auth header from product config
// ──────────────────────────────────────────────
function getAuthHeader(config = null) {
  const cfg = config || db.getProductConfig();
  if (!cfg.wp_username || !cfg.wp_app_password) throw new Error('WordPress credentials not configured');
  const token = Buffer.from(`${cfg.wp_username}:${cfg.wp_app_password}`).toString('base64');
  return `Basic ${token}`;
}

function getBaseUrl(config = null) {
  const cfg = config || db.getProductConfig();
  if (!cfg.wp_url) throw new Error('WordPress URL not configured');
  const base = cfg.wp_url.replace(/\/$/, '');
  return `${base}/wp-json/wp/v2`;
}

// ──────────────────────────────────────────────
// Core fetch wrapper
// ──────────────────────────────────────────────
async function wpFetch(path, options = {}, config = null) {
  const url = `${getBaseUrl(config)}${path}`;
  const headers = {
    'Content-Type': 'application/json',
    Authorization:  getAuthHeader(config),
    ...options.headers,
  };
  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`WP API error ${res.status}: ${text}`);
  }
  return res.json();
}

// ──────────────────────────────────────────────
// Test connection — returns basic site info
// ──────────────────────────────────────────────
async function testConnection(config = null) {
  const cfg = config || db.getProductConfig();
  const baseUrl = cfg.wp_url?.replace(/\/$/, '');
  if (!baseUrl) throw new Error('WordPress URL not set');

  // Try unauthenticated site info first
  const infoRes = await fetch(`${baseUrl}/wp-json`);
  if (!infoRes.ok) throw new Error(`Cannot reach ${baseUrl}/wp-json — is WordPress running?`);
  const info = await infoRes.json();

  // Then verify credentials by fetching current user
  const userRes = await fetch(`${baseUrl}/wp-json/wp/v2/users/me`, {
    headers: { Authorization: getAuthHeader(cfg) },
  });
  if (!userRes.ok) throw new Error('WordPress credentials are invalid. Check username + application password.');
  const user = await userRes.json();

  return { site_name: info.name, site_url: info.url, wp_version: info.generator, user: user.name };
}

// ──────────────────────────────────────────────
// Fetch all registered WP authors (users with posts)
// ──────────────────────────────────────────────
async function fetchAuthors(config = null) {
  // who_published=true only returns users that have published posts
  const users = await wpFetch('/users?per_page=100&who=authors&_fields=id,name,slug,description,url,avatar_urls', {}, config);
  return users.map(u => ({
    wp_user_id:   u.id,
    name:         u.name,
    slug:         u.slug,
    bio:          u.description || '',
    avatar_url:   u.avatar_urls?.['96'] || u.avatar_urls?.['48'] || '',
    profile_url:  u.url || '',
  }));
}

// ──────────────────────────────────────────────
// Fetch published posts for a specific author
// ──────────────────────────────────────────────
async function fetchAuthorPosts(wpUserId, perPage = 10, config = null) {
  const posts = await wpFetch(
    `/posts?author=${wpUserId}&per_page=${perPage}&status=publish&_fields=id,title,content,link,date,slug`,
    {}, config
  );
  return posts.map(p => ({
    id:      p.id,
    title:   p.title?.rendered || '',
    content: stripHtml(p.content?.rendered || ''),
    url:     p.link,
    slug:    p.slug,
    date:    p.date,
  }));
}

// ──────────────────────────────────────────────
// Fetch published posts (for style analysis)
// ──────────────────────────────────────────────
async function fetchPosts({ perPage = 20, page = 1, status = 'publish', type = 'posts' } = {}) {
  const endpoint = type === 'pages' ? '/pages' : '/posts';
  const posts = await wpFetch(
    `${endpoint}?per_page=${perPage}&page=${page}&status=${status}&_fields=id,title,content,excerpt,link,date,categories,tags,slug`
  );
  return posts.map(p => ({
    id:       p.id,
    title:    p.title?.rendered || '',
    content:  stripHtml(p.content?.rendered || ''),
    excerpt:  stripHtml(p.excerpt?.rendered || ''),
    url:      p.link,
    slug:     p.slug,
    date:     p.date,
  }));
}

// ──────────────────────────────────────────────
// Fetch a single post's full HTML content
// ──────────────────────────────────────────────
async function fetchPost(wpPostId) {
  const post = await wpFetch(`/posts/${wpPostId}?_fields=id,title,content,link,date,slug`);
  return {
    id:      post.id,
    title:   post.title?.rendered || '',
    content: stripHtml(post.content?.rendered || ''),
    html:    post.content?.rendered || '',
    url:     post.link,
    slug:    post.slug,
    date:    post.date,
  };
}

// ──────────────────────────────────────────────
// Categories — fetch all
// ──────────────────────────────────────────────
async function getCategories(config = null) {
  // WordPress returns max 100 per page — loop until done
  const all = [];
  let page  = 1;
  while (true) {
    const batch = await wpFetch(`/categories?per_page=100&page=${page}&_fields=id,name,slug,count,parent`, {}, config);
    if (!batch.length) break;
    all.push(...batch.map(c => ({ id: c.id, name: c.name, slug: c.slug, count: c.count, parent: c.parent })));
    if (batch.length < 100) break;
    page++;
  }
  return all;
}

// ──────────────────────────────────────────────
// ensureCategory — find by name (case-insensitive) or create it
// Returns the category ID
// ──────────────────────────────────────────────
async function ensureCategory(name, config = null) {
  if (!name?.trim()) return null;
  const trimmed = name.trim();

  // Check if already exists
  const existing = await getCategories(config);
  const found = existing.find(c => c.name.toLowerCase() === trimmed.toLowerCase() || c.slug === trimmed.toLowerCase().replace(/\s+/g, '-'));
  if (found) return found.id;

  // Create new category
  const created = await wpFetch('/categories', {
    method: 'POST',
    body: JSON.stringify({ name: trimmed }),
  }, config);
  return created.id;
}

// ──────────────────────────────────────────────
// Upload an image URL as a WordPress media item
// Returns the media ID to use as featured_media
// ──────────────────────────────────────────────
async function uploadImageFromUrl(imageUrl, filename = 'featured-image.jpg', config = null) {
  const cfg = config || db.getProductConfig();
  const baseUrl = cfg.wp_url?.replace(/\/$/, '');
  if (!baseUrl) throw new Error('WordPress URL not configured');

  // Fetch the image as a buffer
  const imgRes = await fetch(imageUrl, {
    headers: { 'User-Agent': 'SmartWriteAI/1.0' },
    signal: AbortSignal.timeout(20000),
  });
  if (!imgRes.ok) throw new Error(`Failed to fetch image: ${imgRes.status}`);
  const contentType = imgRes.headers.get('content-type') || 'image/jpeg';
  const imageBuffer = Buffer.from(await imgRes.arrayBuffer());

  // Upload to WP media library
  const uploadRes = await fetch(`${baseUrl}/wp-json/wp/v2/media`, {
    method: 'POST',
    headers: {
      Authorization:        getAuthHeader(cfg),
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Type':        contentType,
    },
    body: imageBuffer,
  });
  if (!uploadRes.ok) {
    const txt = await uploadRes.text().catch(() => uploadRes.statusText);
    throw new Error(`WP media upload failed ${uploadRes.status}: ${txt}`);
  }
  const media = await uploadRes.json();
  return media.id; // featured_media ID
}

// ──────────────────────────────────────────────
// Publish a new post
// ──────────────────────────────────────────────
async function publishPost({ title, content, status = 'publish', tags = [], excerpt = '', categoryIds = [], featuredImageUrl = null, wpAuthorId = null }) {
  const body = { title, content: markdownToHtml(content), status, excerpt };
  if (categoryIds.length)  body.categories = categoryIds;
  if (wpAuthorId)          body.author      = wpAuthorId;

  // Upload featured image and set as featured_media
  if (featuredImageUrl) {
    try {
      const slug    = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
      const mediaId = await uploadImageFromUrl(featuredImageUrl, `${slug}-featured.jpg`);
      body.featured_media = mediaId;
    } catch(e) {
      console.warn('[publishPost] featured image upload failed, publishing without it:', e.message);
    }
  }

  const post = await wpFetch('/posts', { method: 'POST', body: JSON.stringify(body) });
  return { wp_post_id: post.id, wp_post_url: post.link, slug: post.slug };
}

// ──────────────────────────────────────────────
// Update an existing post
// ──────────────────────────────────────────────
async function updatePost(wpPostId, { title, content }) {
  const body = { content: markdownToHtml(content) };
  if (title) body.title = title;
  const post = await wpFetch(`/posts/${wpPostId}`, { method: 'PUT', body: JSON.stringify(body) });
  return { wp_post_id: post.id, wp_post_url: post.link };
}

// ──────────────────────────────────────────────
// Fetch ALL published posts (for bulk update scan)
// ──────────────────────────────────────────────
async function fetchAllPosts() {
  const all = [];
  let page = 1;
  while (true) {
    const batch = await fetchPosts({ perPage: 100, page, status: 'publish' });
    if (!batch.length) break;
    all.push(...batch);
    if (batch.length < 100) break;
    page++;
  }
  return all;
}

// ──────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────
function stripHtml(html) {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/h[1-6]>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function markdownToHtml(md) {
  // Basic markdown → HTML conversion (no deps)
  return md
    .replace(/^#### (.+)$/gm, '<h4>$1</h4>')
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/^\- (.+)$/gm, '<li>$1</li>')
    .replace(/^\d+\. (.+)$/gm, '<li>$1</li>')
    .replace(/\n\n/g, '</p><p>')
    .replace(/^(?!<[h|l|u|o])(.+)$/gm, (m) => m.startsWith('<') ? m : `<p>${m}</p>`)
    .replace(/<\/li>\n<li>/g, '</li><li>')
    .replace(/(<li>.*<\/li>)/gs, '<ul>$1</ul>');
}

module.exports = { testConnection, fetchPosts, fetchPost, fetchAllPosts, publishPost, updatePost, stripHtml, getCategories, ensureCategory, fetchAuthors, fetchAuthorPosts };
