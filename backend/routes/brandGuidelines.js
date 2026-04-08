/**
 * brandGuidelines.js
 *
 * POST /api/brand-guidelines/upload  — { filename, content_base64 }
 * GET  /api/brand-guidelines         — preview / metadata
 * DELETE /api/brand-guidelines       — clear
 *
 * PDF extraction chain (first success wins):
 *   1. pdftotext  (poppler — Linux pkg / macOS homebrew)
 *   2. python3 pdfminer.high_level
 *   3. python3 pypdf
 *   4. Native Node.js BT/ET stream reader (no deps, works for most text PDFs)
 */

const express   = require('express');
const router    = express.Router();
const db        = require('../database');
const OpenAI    = require('openai');
const fs        = require('fs');
const path      = require('path');
const os        = require('os');
const { exec }  = require('child_process');
const { promisify } = require('util');
const execAsync = promisify(exec);

let _openaiClient = null;
function getOpenAIClient() {
  if (_openaiClient) return _openaiClient;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || !apiKey.trim()) throw new Error('OPENAI_API_KEY is missing.');
  _openaiClient = new OpenAI({ apiKey });
  return _openaiClient;
}

// ── PDF: pdftotext (try common install locations) ─────────────────
const PDFTOTEXT_CANDIDATES = [
  'pdftotext',                         // already on PATH
  '/usr/bin/pdftotext',                // Linux apt/poppler
  '/usr/local/bin/pdftotext',          // macOS homebrew (Intel)
  '/opt/homebrew/bin/pdftotext',       // macOS homebrew (Apple Silicon)
];

async function tryPdftotext(tmpPdf, tmpTxt) {
  for (const bin of PDFTOTEXT_CANDIDATES) {
    try {
      await execAsync(`"${bin}" "${tmpPdf}" "${tmpTxt}"`, { timeout: 15000 });
      if (fs.existsSync(tmpTxt)) {
        const t = fs.readFileSync(tmpTxt, 'utf-8').trim();
        if (t) return t;
      }
    } catch (_) { /* try next */ }
  }
  return null;
}

// ── PDF: python3 pdfminer ─────────────────────────────────────────
async function tryPythonPdfminer(tmpPdf) {
  const script = `
import sys
try:
    from pdfminer.high_level import extract_text
    print(extract_text(sys.argv[1]), end='')
except Exception as e:
    sys.stderr.write(str(e))
    sys.exit(1)
`.trim();
  try {
    const { stdout } = await execAsync(`python3 -c ${JSON.stringify(script)} "${tmpPdf}"`, { timeout: 30000 });
    return stdout.trim() || null;
  } catch (_) { return null; }
}

// ── PDF: python3 pypdf ────────────────────────────────────────────
async function tryPythonPypdf(tmpPdf) {
  const script = `
import sys, warnings
warnings.filterwarnings('ignore')
try:
    import pypdf
    r = pypdf.PdfReader(sys.argv[1])
    print('\\n'.join(p.extract_text() or '' for p in r.pages), end='')
except Exception:
    try:
        import PyPDF2
        r = PyPDF2.PdfReader(sys.argv[1])
        print('\\n'.join(p.extract_text() or '' for p in r.pages), end='')
    except Exception as e:
        sys.stderr.write(str(e)); sys.exit(1)
`.trim();
  try {
    const { stdout } = await execAsync(`python3 -c ${JSON.stringify(script)} "${tmpPdf}"`, { timeout: 30000 });
    return stdout.trim() || null;
  } catch (_) { return null; }
}

// ── PDF: native Node.js BT/ET stream extractor ───────────────────
// Works for most non-encrypted, non-compressed PDFs (including most Word-exported PDFs).
function extractPdfNative(buffer) {
  const raw = buffer.toString('latin1'); // latin1 preserves all bytes
  const parts = [];

  // Decompress FlateDecode streams where zlib is available
  // (skipped here — we only read plain text streams)

  // Match all BT...ET text blocks
  const btEt = /BT[\s\S]*?ET/g;
  let block;
  while ((block = btEt.exec(raw)) !== null) {
    const blk = block[0];

    // Tj  — single string: (hello) Tj
    const tjRe = /\(([^)]*)\)\s*Tj/g;
    let m;
    while ((m = tjRe.exec(blk)) !== null) parts.push(decodePdfStr(m[1]));

    // TJ  — array: [(str) num (str)] TJ
    const tjArrRe = /\[([\s\S]*?)\]\s*TJ/g;
    while ((m = tjArrRe.exec(blk)) !== null) {
      const arrSrc = m[1];
      const strRe = /\(([^)]*)\)/g;
      let sm;
      while ((sm = strRe.exec(arrSrc)) !== null) parts.push(decodePdfStr(sm[1]));
    }

    // Td / T* line breaks — insert newlines
    if (/T[d*]/.test(blk)) parts.push('\n');
  }

  return parts.join('')
    .replace(/\\n/g, '\n').replace(/\\r/g, '\n').replace(/\\t/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function decodePdfStr(s) {
  // Handle common PDF string escapes
  return s
    .replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(').replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\')
    .replace(/\\([0-7]{3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));
}

// ── Main extractText ──────────────────────────────────────────────
async function extractText(filename, buffer) {
  const ext = path.extname(filename).toLowerCase();

  // ── Plain text / Markdown ───────────────────────────────────────
  if (['.txt', '.md', '.text'].includes(ext)) {
    return buffer.toString('utf-8');
  }

  // ── DOCX ────────────────────────────────────────────────────────
  if (ext === '.docx') {
    const tmpFile = path.join(os.tmpdir(), `bg_${Date.now()}.docx`);
    try {
      fs.writeFileSync(tmpFile, buffer);
      const { stdout } = await execAsync(`unzip -p "${tmpFile}" word/document.xml`, { timeout: 15000 });
      const text = stdout
        .replace(/<w:br[^/]*/g, '\n')
        .replace(/<\/w:p>/g, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#039;/g, "'")
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      if (!text) throw new Error('No text found in DOCX');
      return text;
    } finally {
      try { fs.unlinkSync(tmpFile); } catch (_) {}
    }
  }

  // ── PDF: multi-strategy ─────────────────────────────────────────
  if (ext === '.pdf') {
    const ts      = Date.now();
    const tmpPdf  = path.join(os.tmpdir(), `bg_${ts}.pdf`);
    const tmpTxt  = path.join(os.tmpdir(), `bg_${ts}.txt`);
    try {
      fs.writeFileSync(tmpPdf, buffer);

      // 1. pdftotext
      let text = await tryPdftotext(tmpPdf, tmpTxt);
      if (text) { console.log('[brand-guidelines] PDF extracted via pdftotext'); return text; }

      // 2. pdfminer
      text = await tryPythonPdfminer(tmpPdf);
      if (text) { console.log('[brand-guidelines] PDF extracted via pdfminer'); return text; }

      // 3. pypdf / PyPDF2
      text = await tryPythonPypdf(tmpPdf);
      if (text) { console.log('[brand-guidelines] PDF extracted via pypdf'); return text; }

      // 4. Native BT/ET reader
      text = extractPdfNative(buffer);
      if (text && text.length > 20) { console.log('[brand-guidelines] PDF extracted via native reader'); return text; }

      throw new Error(
        'Could not extract text from this PDF. ' +
        'For best results install poppler: brew install poppler (macOS) or apt install poppler-utils (Linux). ' +
        'Alternatively, copy your guidelines into a .txt file and upload that.'
      );
    } finally {
      try { fs.unlinkSync(tmpPdf); } catch (_) {}
      try { fs.unlinkSync(tmpTxt); } catch (_) {}
    }
  }

  throw new Error(`Unsupported file type "${ext}". Use .txt, .docx, or .pdf`);
}

// ── Routes ────────────────────────────────────────────────────────

// GET /api/brand-guidelines
router.get('/', (req, res) => {
  const g = db.getBrandGuidelines();
  if (!g?.raw_text) return res.json({ exists: false });
  const { raw_text, filename, uploaded_at } = g;
  res.json({
    exists: true,
    filename,
    uploaded_at,
    preview: raw_text.slice(0, 600) + (raw_text.length > 600 ? '…' : ''),
    char_count: raw_text.length,
    word_count: raw_text.split(/\s+/).filter(Boolean).length,
  });
});

// POST /api/brand-guidelines/upload
router.post('/upload', async (req, res) => {
  const { filename, content_base64 } = req.body;
  if (!filename || !content_base64) {
    return res.status(400).json({ error: 'filename and content_base64 are required' });
  }

  let buffer;
  try {
    buffer = Buffer.from(content_base64, 'base64');
  } catch (_) {
    return res.status(400).json({ error: 'content_base64 is not valid base64' });
  }

  if (buffer.length > 5 * 1024 * 1024) {
    return res.status(400).json({ error: 'File too large. Maximum 5 MB.' });
  }

  try {
    const raw_text = await extractText(filename, buffer);
    if (!raw_text?.trim()) {
      return res.status(400).json({ error: 'Could not extract any text from the file. Ensure it contains readable text.' });
    }
    db.setBrandGuidelines({ raw_text: raw_text.trim(), filename });
    res.json({
      success: true,
      filename,
      char_count: raw_text.length,
      word_count: raw_text.split(/\s+/).filter(Boolean).length,
      preview: raw_text.slice(0, 400) + (raw_text.length > 400 ? '…' : ''),
    });
  } catch (err) {
    console.error('[brand-guidelines upload]', err.message);
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/brand-guidelines
router.delete('/', (req, res) => {
  db.clearBrandGuidelines();
  res.json({ success: true, message: 'Brand guidelines cleared' });
});

// ── Landing-page design guidelines (persistent defaults) ─────────
// GET /api/brand-guidelines/landing
router.get('/landing', (req, res) => {
  const g = db.getLandingPageGuidelines();
  const hasAny = !!(g.design_reference_url || (g.primary_colors || []).length || g.raw_text || (g.reference_images || []).length);
  res.json({
    exists: hasAny,
    design_reference_url: g.design_reference_url || '',
    primary_colors: Array.isArray(g.primary_colors) ? g.primary_colors : [],
    secondary_color: g.secondary_color || '',
    cta_button_color: g.cta_button_color || '',
    raw_text: g.raw_text || '',
    logo_url: g.logo_url || '',
    logo_notes: g.logo_notes || '',
    logo_asset: g.logo_asset || null,
    logo_data_url: g.logo_asset?.content_base64
      ? `data:${g.logo_asset?.mime_type || 'image/png'};base64,${g.logo_asset.content_base64}`
      : '',
    reference_images: Array.isArray(g.reference_images) ? g.reference_images : [],
    updated_at: g.updated_at || null,
  });
});

// PUT /api/brand-guidelines/landing
router.put('/landing', (req, res) => {
  const {
    design_reference_url = '',
    primary_colors = [],
    secondary_color = '',
    cta_button_color = '',
    raw_text = '',
    logo_url = '',
    logo_notes = '',
    reference_images = null,
  } = req.body || {};
  const colors = Array.isArray(primary_colors)
    ? primary_colors
        .map(c => String(c || '').trim())
        .filter(Boolean)
        .map(c => c.toUpperCase())
        .filter(c => /^#([0-9A-F]{3}|[0-9A-F]{6})$/.test(c))
    : [];
  const secColor = String(secondary_color || '').trim().toUpperCase();
  const ctaColor = String(cta_button_color || '').trim().toUpperCase();
  const hexRx = /^#([0-9A-F]{3}|[0-9A-F]{6})$/;

  const sanitizedImages = Array.isArray(reference_images)
    ? reference_images.slice(0, 20).map(img => ({
        id: String(img.id || ''),
        filename: String(img.filename || 'reference-image'),
        extracted_notes: String(img.extracted_notes || ''),
        image_assets: Array.isArray(img.image_assets) ? img.image_assets.map(x => String(x || '').trim()).filter(Boolean) : [],
        uploaded_at: String(img.uploaded_at || new Date().toISOString()),
      }))
    : db.getLandingPageGuidelines().reference_images || [];

  const saved = db.setLandingPageGuidelines({
    design_reference_url: String(design_reference_url || '').trim(),
    primary_colors: colors,
    secondary_color: hexRx.test(secColor) ? secColor : '',
    cta_button_color: hexRx.test(ctaColor) ? ctaColor : '',
    raw_text: String(raw_text || '').trim(),
    logo_url: String(logo_url || '').trim(),
    logo_notes: String(logo_notes || '').trim(),
    logo_asset: db.getLandingPageGuidelines().logo_asset || null,
    reference_images: sanitizedImages,
  });
  res.json({ success: true, ...saved });
});

// POST /api/brand-guidelines/landing/upload-logo
// body: { filename, content_base64 }
router.post('/landing/upload-logo', async (req, res) => {
  const { filename, content_base64 } = req.body || {};
  if (!filename || !content_base64) {
    return res.status(400).json({ error: 'filename and content_base64 are required' });
  }
  const ext = path.extname(filename).toLowerCase();
  const mimeMap = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
  };
  const mime = mimeMap[ext];
  if (!mime) {
    return res.status(400).json({ error: 'Unsupported logo type. Use png, jpg, jpeg, webp, gif, svg.' });
  }
  let buffer;
  try { buffer = Buffer.from(content_base64, 'base64'); }
  catch { return res.status(400).json({ error: 'content_base64 is not valid base64' }); }
  if (buffer.length > 2 * 1024 * 1024) {
    return res.status(400).json({ error: 'Logo too large. Maximum 2 MB.' });
  }

  const updated = db.setLandingLogoAsset({
    filename: String(filename),
    mime_type: mime,
    content_base64: String(content_base64),
  });
  res.json({
    success: true,
    logo_asset: updated.logo_asset,
    logo_data_url: `data:${updated.logo_asset?.mime_type || 'image/png'};base64,${updated.logo_asset?.content_base64 || ''}`,
    updated_at: updated.updated_at,
  });
});

// DELETE /api/brand-guidelines/landing/logo
router.delete('/landing/logo', (req, res) => {
  const current = db.getLandingPageGuidelines();
  const saved = db.setLandingPageGuidelines({
    design_reference_url: current.design_reference_url || '',
    primary_colors: current.primary_colors || [],
    secondary_color: current.secondary_color || '',
    cta_button_color: current.cta_button_color || '',
    raw_text: current.raw_text || '',
    logo_url: current.logo_url || '',
    logo_notes: current.logo_notes || '',
    logo_asset: null,
    reference_images: current.reference_images || [],
  });
  res.json({ success: true, logo_asset: saved.logo_asset, updated_at: saved.updated_at });
});

// POST /api/brand-guidelines/landing/upload-image
// body: { filename, content_base64 }
router.post('/landing/upload-image', async (req, res) => {
  const { filename, content_base64 } = req.body || {};
  if (!filename || !content_base64) {
    return res.status(400).json({ error: 'filename and content_base64 are required' });
  }
  const ext = path.extname(filename).toLowerCase();
  const mimeMap = {
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.webp': 'image/webp', '.gif': 'image/gif',
  };
  const mime = mimeMap[ext];
  if (!mime) return res.status(400).json({ error: 'Unsupported image type. Use png, jpg, jpeg, webp, gif.' });

  let buffer;
  try { buffer = Buffer.from(content_base64, 'base64'); }
  catch { return res.status(400).json({ error: 'content_base64 is not valid base64' }); }
  if (buffer.length > 5 * 1024 * 1024) {
    return res.status(400).json({ error: 'Image too large. Maximum 5 MB.' });
  }

  try {
    const dataUrl = `data:${mime};base64,${content_base64}`;
    const vision = await getOpenAIClient().chat.completions.create({
      model: 'gpt-4o-mini',
      temperature: 0.2,
      max_tokens: 450,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: 'You are a landing-page design analyst. Return concise JSON only.',
        },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `Analyze this landing-page reference image and extract reusable design guidance for future landing pages.
Return JSON with keys:
{
  "style_summary": "2-3 lines",
  "section_pattern": "ordered section flow",
  "layout_notes": ["..."],
  "typography_notes": ["..."],
  "color_notes": ["..."],
  "cta_notes": ["..."],
  "image_assets": ["specific visual assets to reuse, e.g. dashboard screenshot style, icon style, testimonial headshots style"]
}`,
            },
            { type: 'image_url', image_url: { url: dataUrl } },
          ],
        },
      ],
    });

    const parsed = JSON.parse(vision.choices[0].message.content || '{}');
    const notes = [
      parsed.style_summary ? `Style summary: ${parsed.style_summary}` : '',
      parsed.section_pattern ? `Section pattern: ${parsed.section_pattern}` : '',
      Array.isArray(parsed.layout_notes) && parsed.layout_notes.length ? `Layout: ${parsed.layout_notes.join(' | ')}` : '',
      Array.isArray(parsed.typography_notes) && parsed.typography_notes.length ? `Typography: ${parsed.typography_notes.join(' | ')}` : '',
      Array.isArray(parsed.color_notes) && parsed.color_notes.length ? `Color: ${parsed.color_notes.join(' | ')}` : '',
      Array.isArray(parsed.cta_notes) && parsed.cta_notes.length ? `CTA: ${parsed.cta_notes.join(' | ')}` : '',
    ].filter(Boolean).join('\n');
    const imageAssets = Array.isArray(parsed.image_assets)
      ? parsed.image_assets.map(x => String(x || '').trim()).filter(Boolean).slice(0, 12)
      : [];

    const updated = db.addLandingReferenceImage({
      filename: String(filename),
      extracted_notes: notes,
      image_assets: imageAssets,
    });

    res.json({
      success: true,
      extracted_notes: notes,
      image_assets: imageAssets,
      reference_images: updated.reference_images || [],
      updated_at: updated.updated_at,
    });
  } catch (err) {
    console.error('[landing upload-image]', err.message);
    res.status(500).json({ error: 'Failed to analyze image reference' });
  }
});

// DELETE /api/brand-guidelines/landing
router.delete('/landing', (req, res) => {
  db.clearLandingPageGuidelines();
  res.json({ success: true, message: 'Landing-page guidelines cleared' });
});

module.exports = router;
