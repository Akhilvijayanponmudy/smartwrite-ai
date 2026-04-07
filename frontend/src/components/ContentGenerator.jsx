import { useState, useEffect } from 'react';
import axios from 'axios';
import ReactMarkdown from 'react-markdown';
import {
  Sparkles, Copy, Check, RefreshCw, Download, GitBranch,
  FileText, BookOpen, Globe, CheckCircle, AlertCircle,
  Info, X, Save, ChevronRight, Plus, Minus, Image,
} from 'lucide-react';

const API = '/api';

// ─────────────────────────────────────────────────────────────
// Tab definitions
// ─────────────────────────────────────────────────────────────
const TABS = [
  {
    id:    'blog',
    label: 'Blog Post',
    icon:  FileText,
    color: 'text-blue-400',
    accent: 'brand',
    desc:  'SEO-optimised article with intro, sections, and CTA',
  },
  {
    id:    'documentation',
    label: 'Documentation',
    icon:  BookOpen,
    color: 'text-purple-400',
    accent: 'purple',
    desc:  'Step-by-step technical docs with prerequisites and examples',
  },
  {
    id:    'landing_page',
    label: 'Landing Page',
    icon:  Globe,
    color: 'text-emerald-400',
    accent: 'emerald',
    desc:  'Hero, feature highlights, social proof, and CTA copy',
  },
];

const ACCENT_STYLES = {
  brand:   { tab: 'bg-brand-600',   ring: 'ring-brand-500',   badge: 'bg-brand-500/20 text-brand-300',   info: 'border-brand-500/20 bg-brand-500/5',   infoText: 'text-brand-400'   },
  purple:  { tab: 'bg-purple-600',  ring: 'ring-purple-500',  badge: 'bg-purple-500/20 text-purple-300',  info: 'border-purple-500/20 bg-purple-500/5',  infoText: 'text-purple-400'  },
  emerald: { tab: 'bg-emerald-600', ring: 'ring-emerald-500', badge: 'bg-emerald-500/20 text-emerald-300',info: 'border-emerald-500/20 bg-emerald-500/5',infoText: 'text-emerald-400' },
};

// ─────────────────────────────────────────────────────────────
// Default form states per type
// ─────────────────────────────────────────────────────────────
const DEFAULT_BLOG = {
  topic: '', keyPoints: '', targetAudience: '', tone: 'Professional and approachable',
  seoKeywords: '', ctaGoal: '', length: 'medium', announcementContext: '',
};
const DEFAULT_DOCS = {
  featureName: '', featureDescription: '', targetUser: 'End-user',
  prerequisites: '', steps: '', codeExamples: '',
  warnings: '', versionInfo: '',
};
const DEFAULT_LANDING = {
  productName: '', heroDirection: '',
  benefit1: '', benefit2: '', benefit3: '',
  painPoints: '', targetAudience: '', socialProof: '',
  ctaText: '', ctaUrgency: 'neutral', tone: 'Confident and professional',
};

const TONES_BLOG    = ['Professional and approachable', 'Casual and friendly', 'Technical and precise', 'Enthusiastic and inspiring', 'Concise and direct', 'Use WordPress style profile'];
const TONES_LANDING = ['Confident and professional', 'Bold and direct', 'Warm and empathetic', 'Urgent and action-oriented', 'Playful and conversational', 'Use WordPress style profile'];
const TARGET_USERS  = ['End-user', 'Developer', 'Admin / IT', 'Business user', 'Non-technical user'];
const LENGTHS       = [{ value:'short', label:'Short (~500 words)' }, { value:'medium', label:'Medium (~900 words)' }, { value:'long', label:'Long (~1500 words)' }];
const CTA_URGENCY   = [{ value:'neutral', label:'Neutral' }, { value:'moderate', label:'Moderate urgency' }, { value:'high', label:'High urgency' }];

// ─────────────────────────────────────────────────────────────
// Main component
// ─────────────────────────────────────────────────────────────
export default function ContentGenerator() {
  const [activeTab, setActiveTab] = useState('blog');
  const [blogForm,    setBlogForm]    = useState(DEFAULT_BLOG);
  const [docsForm,    setDocsForm]    = useState(DEFAULT_DOCS);
  const [landingForm, setLandingForm] = useState(DEFAULT_LANDING);

  const [result,   setResult]   = useState(null);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState('');
  const [copied,   setCopied]   = useState(false);
  const [mode,     setMode]     = useState('draft'); // 'draft' | 'direct'
  const [draftDone, setDraftDone] = useState(null);

  // Blog image (blog tab only)
  const [blogImage,    setBlogImage]    = useState(null);  // { url, credit }
  const [generatingImg, setGeneratingImg] = useState(false);

  const [productCfg,    setProductCfg]    = useState(null);
  const [styleProfile,  setStyleProfile]  = useState(null);

  useEffect(() => {
    Promise.all([
      axios.get(`${API}/product`),
      axios.get(`${API}/wordpress/style-profile`),
    ]).then(([pRes, spRes]) => {
      const p = pRes.data;
      setProductCfg(p);
      // Pre-fill product name where relevant
      if (p.name) {
        setBlogForm(f    => ({ ...f, targetAudience: p.target_audience || f.targetAudience }));
        setDocsForm(f    => ({ ...f, featureName: p.name, featureDescription: p.description || '' }));
        setLandingForm(f => ({ ...f, productName: p.name, targetAudience: p.target_audience || f.targetAudience }));
      }
      if (spRes.data.analyzed_at) setStyleProfile(spRes.data);
    }).catch(() => {});
  }, []);

  // ── Build payload per tab ────────────────────
  function buildPayload() {
    if (activeTab === 'blog') {
      if (!blogForm.topic || !blogForm.targetAudience) throw new Error('Topic and Target Audience are required');
      return {
        contentType: 'blog',
        productName: productCfg?.name || blogForm.topic,
        features:    blogForm.keyPoints,
        targetAudience: blogForm.targetAudience,
        tone:        blogForm.tone,
        keywords:    blogForm.seoKeywords.split(',').map(k => k.trim()).filter(Boolean),
        featureContext: blogForm.announcementContext,
        extraMeta: {
          topic: blogForm.topic,
          ctaGoal: blogForm.ctaGoal,
          length: blogForm.length,
        },
      };
    }
    if (activeTab === 'documentation') {
      if (!docsForm.featureName || !docsForm.steps) throw new Error('Feature Name and Steps are required');
      return {
        contentType: 'documentation',
        productName: docsForm.featureName,
        features:    docsForm.featureDescription,
        targetAudience: docsForm.targetUser,
        tone: 'Technical and precise',
        featureContext: docsForm.warnings,
        extraMeta: {
          prerequisites: docsForm.prerequisites,
          steps:         docsForm.steps,
          codeExamples:  docsForm.codeExamples,
          warnings:      docsForm.warnings,
          versionInfo:   docsForm.versionInfo,
        },
      };
    }
    if (activeTab === 'landing_page') {
      if (!landingForm.productName || !landingForm.benefit1) throw new Error('Product Name and at least one Benefit are required');
      return {
        contentType: 'landing_page',
        productName: landingForm.productName,
        features:    [landingForm.benefit1, landingForm.benefit2, landingForm.benefit3].filter(Boolean).join('\n'),
        targetAudience: landingForm.targetAudience,
        tone:        landingForm.tone,
        featureContext: landingForm.heroDirection,
        extraMeta: {
          painPoints:  landingForm.painPoints,
          socialProof: landingForm.socialProof,
          ctaText:     landingForm.ctaText,
          ctaUrgency:  landingForm.ctaUrgency,
        },
      };
    }
  }

  const generate = async () => {
    setError(''); setResult(null); setDraftDone(null);
    let payload;
    try { payload = buildPayload(); } catch(e) { setError(e.message); return; }
    setLoading(true);
    try {
      if (mode === 'draft') {
        const { data } = await axios.post(`${API}/drafts`, payload);
        setDraftDone(data);
      } else {
        const { data } = await axios.post(`${API}/content/generate`, payload);
        setResult(data);
      }
    } catch(e) {
      setError(e.response?.data?.error || 'Generation failed. Check your API key.');
    } finally { setLoading(false); }
  };

  const copy = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(result.content);
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  };

  const download = () => {
    if (!result) return;
    const blob = new Blob([result.content], { type: 'text/markdown' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url;
    a.download = `${result.title?.replace(/[^a-z0-9]/gi, '-').toLowerCase() || activeTab}.md`;
    a.click(); URL.revokeObjectURL(url);
  };

  const tab = TABS.find(t => t.id === activeTab);
  const ac  = ACCENT_STYLES[tab.accent];

  return (
    <div className="p-6 space-y-5 animate-slide-up">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <Sparkles size={24} className="text-brand-400" /> AI Content Generator
        </h1>
        <p className="text-slate-400 text-sm mt-1">Three dedicated forms — each tailored to its content type</p>
      </div>

      {/* Context status */}
      <div className="flex items-center gap-2 flex-wrap">
        {productCfg?.name
          ? <span className="badge badge-blue"><CheckCircle size={10}/> Product: {productCfg.name}</span>
          : <span className="badge bg-slate-700/50 text-slate-500">No product configured</span>}
        {styleProfile?.analyzed_at
          ? <span className="badge badge-purple"><CheckCircle size={10}/> Style profile active ({styleProfile.posts_analyzed} posts)</span>
          : <span className="badge bg-amber-500/10 text-amber-400 border border-amber-500/20"><AlertCircle size={10}/> No style profile yet</span>}
      </div>

      {/* Type tabs */}
      <div className="flex gap-1 bg-slate-800/60 rounded-xl p-1 w-fit">
        {TABS.map(t => {
          const a = ACCENT_STYLES[t.accent];
          return (
            <button key={t.id} onClick={() => { setActiveTab(t.id); setResult(null); setDraftDone(null); setError(''); setBlogImage(null); }}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold transition-all duration-150
                ${activeTab === t.id ? `${a.tab} text-white shadow-lg` : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700/50'}`}>
              <t.icon size={15}/>
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Mode toggle + tab description */}
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-500">{tab.desc}</p>
        <div className="flex gap-1 bg-slate-800 rounded-lg p-1">
          <button onClick={() => setMode('draft')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-all ${mode==='draft' ? 'bg-brand-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}>
            <GitBranch size={11}/> Save to Pipeline
          </button>
          <button onClick={() => setMode('direct')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-all ${mode==='direct' ? 'bg-brand-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}>
            <Sparkles size={11}/> Preview Only
          </button>
        </div>
      </div>

      {/* ── Main two-column layout ── */}
      <div className="grid grid-cols-5 gap-6">

        {/* LEFT: Form */}
        <div className="col-span-2">
          <div className={`card border ${activeTab==='blog' ? 'border-brand-500/20' : activeTab==='documentation' ? 'border-purple-500/20' : 'border-emerald-500/20'}`}>

            {/* ═══ BLOG FORM ═══ */}
            {activeTab === 'blog' && (
              <BlogForm form={blogForm} setForm={setBlogForm} />
            )}

            {/* ═══ DOCS FORM ═══ */}
            {activeTab === 'documentation' && (
              <DocsForm form={docsForm} setForm={setDocsForm} />
            )}

            {/* ═══ LANDING PAGE FORM ═══ */}
            {activeTab === 'landing_page' && (
              <LandingForm form={landingForm} setForm={setLandingForm} />
            )}

            {/* Error */}
            {error && (
              <div className="mt-4 text-xs text-red-400 bg-red-500/10 rounded-lg px-3 py-2 flex items-center gap-2">
                <AlertCircle size={12}/> {error}
              </div>
            )}

            {/* Generate button */}
            <button onClick={generate} disabled={loading}
              className={`mt-4 w-full flex items-center justify-center gap-2 py-3 rounded-lg font-semibold text-sm text-white transition-all disabled:opacity-50
                ${activeTab==='blog' ? 'bg-brand-600 hover:bg-brand-700' : activeTab==='documentation' ? 'bg-purple-600 hover:bg-purple-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}>
              {loading
                ? <><RefreshCw size={16} className="animate-spin"/> Generating with GPT-4o…</>
                : <><tab.icon size={16}/> Generate {tab.label} {mode==='draft' ? '→ Pipeline' : ''}</>}
            </button>

            {/* RAG info */}
            <div className={`mt-3 card border ${ac.info} p-3 text-xs space-y-1`}>
              <p className={`font-semibold ${ac.infoText} flex items-center gap-1`}><Info size={10}/> What GPT-4o receives</p>
              <p className="text-slate-500">✦ Company knowledge base (RAG)</p>
              {styleProfile?.analyzed_at && <p className="text-slate-500">✦ WordPress style profile</p>}
              {productCfg?.name && <p className="text-slate-500">✦ Product context: {productCfg.name}</p>}
              <p className="text-slate-500">✦ All fields from this form</p>
            </div>
          </div>
        </div>

        {/* RIGHT: Result */}
        <div className="col-span-3">

          {/* Draft sent confirmation */}
          {draftDone && (
            <div className="card space-y-4 animate-slide-up h-full flex flex-col justify-center">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-emerald-500/20 flex items-center justify-center shrink-0">
                  <CheckCircle size={24} className="text-emerald-400"/>
                </div>
                <div>
                  <p className="font-bold text-white text-base">Draft saved to pipeline!</p>
                  <p className="text-xs text-slate-400 mt-0.5">Open Content Pipeline to review, edit, approve, and publish to WordPress.</p>
                </div>
              </div>
              <div className="bg-slate-800 rounded-lg p-3 space-y-1">
                <p className="text-xs text-slate-500">Draft title</p>
                <p className="text-sm font-semibold text-white">{draftDone.title}</p>
                <p className="text-xs text-slate-500 mt-1">Type: {tab.label} · Status: Pending Review</p>
              </div>
              <div className="flex gap-2">
                <button onClick={() => { setDraftDone(null); setError(''); }} className="btn-secondary flex-1 justify-center">
                  Generate Another
                </button>
              </div>
            </div>
          )}

          {/* Direct preview */}
          {result && !draftDone && (
            <div className="card space-y-4 h-full">
              {/* Blog image — only shown for blog tab */}
              {activeTab === 'blog' && (
                <div>
                  {blogImage ? (
                    <div className="relative rounded-xl overflow-hidden border border-slate-700/50 group mb-1">
                      <img src={blogImage.url} alt="Blog hero" className="w-full h-44 object-cover"/>
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-all flex items-center justify-center opacity-0 group-hover:opacity-100 gap-2">
                        <button onClick={() => { setBlogImage(null); }}
                          className="btn-secondary text-xs py-1.5 backdrop-blur-sm"><X size={11}/> Remove</button>
                        <button onClick={async () => {
                          setGeneratingImg(true);
                          try {
                            const { data } = await axios.post(`${API}/drafts/${result.id}/generate-image`);
                            setBlogImage({ url: data.image_url, credit: data.credit });
                          } catch(e) { alert('Regenerate failed'); }
                          finally { setGeneratingImg(false); }
                        }} disabled={generatingImg} className="btn-secondary text-xs py-1.5 backdrop-blur-sm">
                          <RefreshCw size={11} className={generatingImg ? 'animate-spin' : ''}/> Regenerate
                        </button>
                      </div>
                      {blogImage.credit && <p className="absolute bottom-1 right-2 text-[9px] text-white/50">{blogImage.credit}</p>}
                    </div>
                  ) : (
                    <button onClick={async () => {
                      setGeneratingImg(true);
                      try {
                        const { data } = await axios.post(`${API}/drafts/${result.id}/generate-image`);
                        setBlogImage({ url: data.image_url, credit: data.credit });
                      } catch(e) { alert(e.response?.data?.error || 'Image failed'); }
                      finally { setGeneratingImg(false); }
                    }} disabled={generatingImg || !result.id}
                      className="w-full h-24 rounded-xl border border-dashed border-slate-700 flex flex-col items-center justify-center gap-1.5 text-slate-500 hover:border-brand-500/50 hover:text-brand-400 transition-all mb-3">
                      {generatingImg
                        ? <><RefreshCw size={18} className="animate-spin text-brand-400"/><span className="text-xs">Finding image…</span></>
                        : <><Image size={18}/><span className="text-xs font-medium">Add Blog Hero Image (free)</span><span className="text-[10px]">Pexels stock photos · no cost</span></>}
                    </button>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between border-b border-slate-700 pb-3">
                <div>
                  <div className="flex items-center gap-2 mb-0.5">
                    <tab.icon size={13} className={tab.color}/>
                    <span className="text-xs text-slate-500">{tab.label} · Preview</span>
                  </div>
                  <p className="font-semibold text-white text-sm leading-tight">{result.title}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button onClick={copy} className="btn-secondary text-xs py-1.5">
                    {copied ? <><Check size={12} className="text-emerald-400"/>Copied</> : <><Copy size={12}/>Copy</>}
                  </button>
                  <button onClick={download} className="btn-secondary text-xs py-1.5">
                    <Download size={12}/>.md
                  </button>
                  <button onClick={generate} disabled={loading} className="btn-ghost text-xs py-1.5">
                    <RefreshCw size={12}/>
                  </button>
                </div>
              </div>
              <div className="prose-dark overflow-y-auto max-h-[65vh] pr-1">
                <ReactMarkdown>{result.content}</ReactMarkdown>
              </div>
            </div>
          )}

          {/* Empty state */}
          {!result && !draftDone && (
            <div className="card h-full min-h-96 flex flex-col items-center justify-center text-center space-y-4 py-20">
              <div className={`w-16 h-16 rounded-2xl flex items-center justify-center ${activeTab==='blog' ? 'bg-brand-500/10' : activeTab==='documentation' ? 'bg-purple-500/10' : 'bg-emerald-500/10'}`}>
                <tab.icon size={28} className={tab.color}/>
              </div>
              <div className="space-y-1">
                <p className="text-slate-300 font-medium">Ready to generate {tab.label}</p>
                <p className="text-slate-500 text-sm">Fill in the form and hit Generate</p>
              </div>
              <div className="flex flex-wrap gap-2 justify-center max-w-xs">
                {activeTab === 'blog'          && ['SEO-optimised', 'Brand-voice matched', 'CTA included'].map(l=><span key={l} className="badge badge-blue">{l}</span>)}
                {activeTab === 'documentation' && ['Step-by-step', 'Code examples', 'Prerequisites section'].map(l=><span key={l} className="badge badge-purple">{l}</span>)}
                {activeTab === 'landing_page'  && ['Hero copy', '3 benefits', 'Social proof', 'CTA'].map(l=><span key={l} className="badge badge-green">{l}</span>)}
              </div>
              <p className="text-slate-600 text-xs max-w-xs">
                {mode === 'draft' ? 'Content will be saved as a draft in the Content Pipeline for approval.' : 'Content will be shown here as a preview only.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// BLOG FORM
// ─────────────────────────────────────────────────────────────
function BlogForm({ form, setForm }) {
  const f = (field) => (e) => setForm(p => ({ ...p, [field]: e.target.value }));
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 pb-2 border-b border-slate-800">
        <FileText size={15} className="text-blue-400"/>
        <span className="font-semibold text-white text-sm">Blog Post Details</span>
      </div>

      <div>
        <label className="label">Blog Topic / Title Idea <span className="text-red-400">*</span></label>
        <input className="input" placeholder="e.g. How SmartWrite AI reduces content maintenance by 70%" value={form.topic} onChange={f('topic')}/>
        <p className="text-xs text-slate-600 mt-1">Be specific — a clear topic leads to better structure</p>
      </div>

      <div>
        <label className="label">Key Points to Cover</label>
        <textarea className="textarea h-24" placeholder={"What should the blog cover? e.g.:\n- The problem with manual content updates\n- How RAG grounding works\n- Step-by-step demo walkthrough\n- Pricing and CTA"} value={form.keyPoints} onChange={f('keyPoints')}/>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Target Audience <span className="text-red-400">*</span></label>
          <input className="input" placeholder="e.g. SaaS content managers" value={form.targetAudience} onChange={f('targetAudience')}/>
        </div>
        <div>
          <label className="label">Article Length</label>
          <select className="input" value={form.length} onChange={f('length')}>
            {LENGTHS.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}
          </select>
        </div>
      </div>

      <div>
        <label className="label">SEO Keywords <span className="text-slate-600 font-normal normal-case">(comma-separated)</span></label>
        <input className="input" placeholder="ai content generation, auto-update blog, RAG writing tool…" value={form.seoKeywords} onChange={f('seoKeywords')}/>
      </div>

      <div>
        <label className="label">Announcement Context <span className="text-slate-600 font-normal normal-case">(optional)</span></label>
        <input className="input" placeholder="e.g. Announcing the new WordPress auto-publish feature" value={form.announcementContext} onChange={f('announcementContext')}/>
      </div>

      <div>
        <label className="label">CTA Goal</label>
        <input className="input" placeholder="e.g. Get readers to start a free trial" value={form.ctaGoal} onChange={f('ctaGoal')}/>
      </div>

      <div>
        <label className="label">Tone</label>
        <select className="input" value={form.tone} onChange={f('tone')}>
          {TONES_BLOG.map(t => <option key={t}>{t}</option>)}
        </select>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// DOCUMENTATION FORM
// ─────────────────────────────────────────────────────────────
function DocsForm({ form, setForm }) {
  const f = (field) => (e) => setForm(p => ({ ...p, [field]: e.target.value }));
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 pb-2 border-b border-slate-800">
        <BookOpen size={15} className="text-purple-400"/>
        <span className="font-semibold text-white text-sm">Documentation Details</span>
      </div>

      <div>
        <label className="label">Feature / Module Name <span className="text-red-400">*</span></label>
        <input className="input" placeholder="e.g. CSV Export, WordPress Integration, FAQ Ranker" value={form.featureName} onChange={f('featureName')}/>
      </div>

      <div>
        <label className="label">What it does</label>
        <textarea className="textarea h-16" placeholder="Brief description of this feature's purpose…" value={form.featureDescription} onChange={f('featureDescription')}/>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Target User <span className="text-red-400">*</span></label>
          <select className="input" value={form.targetUser} onChange={f('targetUser')}>
            {TARGET_USERS.map(u => <option key={u}>{u}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Version / Platform <span className="text-slate-600 font-normal normal-case">(optional)</span></label>
          <input className="input" placeholder="e.g. v2.0, macOS, Node 18+" value={form.versionInfo} onChange={f('versionInfo')}/>
        </div>
      </div>

      <div>
        <label className="label">Prerequisites</label>
        <textarea className="textarea h-16" placeholder={"What does the user need before starting?\ne.g. WordPress 6.0+, Admin access, API key configured"} value={form.prerequisites} onChange={f('prerequisites')}/>
      </div>

      <div>
        <label className="label">Steps / Usage Walkthrough <span className="text-red-400">*</span></label>
        <textarea className="textarea h-32" placeholder={"Describe the steps the user takes:\n1. Navigate to Settings → WordPress\n2. Enter your site URL and application password\n3. Click Connect\n4. Run Style Analysis to extract writing patterns"} value={form.steps} onChange={f('steps')}/>
      </div>

      <div>
        <label className="label">Code Examples <span className="text-slate-600 font-normal normal-case">(optional)</span></label>
        <textarea className="textarea h-24 font-mono text-xs" placeholder={"// Paste example code, API calls, config snippets…\nconst response = await fetch('/api/drafts', {\n  method: 'POST',\n  body: JSON.stringify({ contentType: 'blog' })\n});"} value={form.codeExamples} onChange={f('codeExamples')}/>
      </div>

      <div>
        <label className="label">Important Notes / Warnings <span className="text-slate-600 font-normal normal-case">(optional)</span></label>
        <textarea className="textarea h-16" placeholder="e.g. Requires WordPress Application Password (not regular password). Do not share your credentials." value={form.warnings} onChange={f('warnings')}/>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// LANDING PAGE FORM
// ─────────────────────────────────────────────────────────────
function LandingForm({ form, setForm }) {
  const f = (field) => (e) => setForm(p => ({ ...p, [field]: e.target.value }));
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 pb-2 border-b border-slate-800">
        <Globe size={15} className="text-emerald-400"/>
        <span className="font-semibold text-white text-sm">Landing Page Details</span>
      </div>

      <div>
        <label className="label">Product / Feature Name <span className="text-red-400">*</span></label>
        <input className="input" placeholder="e.g. SmartWrite AI" value={form.productName} onChange={f('productName')}/>
      </div>

      <div>
        <label className="label">Hero Headline Direction</label>
        <input className="input" placeholder="e.g. Focus on time saved, or emphasise the auto-update angle" value={form.heroDirection} onChange={f('heroDirection')}/>
        <p className="text-xs text-slate-600 mt-1">Guides the angle of the hero section — leave blank to let AI decide</p>
      </div>

      {/* 3 Benefits */}
      <div>
        <label className="label">3 Key Benefits <span className="text-red-400">*</span></label>
        <div className="space-y-2">
          {[
            { field: 'benefit1', placeholder: 'Benefit 1 — e.g. Generate brand-accurate blogs in under 60 seconds' },
            { field: 'benefit2', placeholder: 'Benefit 2 — e.g. Auto-detects outdated content across all posts' },
            { field: 'benefit3', placeholder: 'Benefit 3 — e.g. Learns your writing style from existing WordPress posts' },
          ].map(({ field, placeholder }, i) => (
            <div key={field} className="flex items-center gap-2">
              <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${i===0 ? 'bg-brand-500/20 text-brand-400' : i===1 ? 'bg-purple-500/20 text-purple-400' : 'bg-emerald-500/20 text-emerald-400'}`}>{i+1}</span>
              <input className="input flex-1" placeholder={placeholder} value={form[field]} onChange={f(field)}/>
            </div>
          ))}
        </div>
      </div>

      <div>
        <label className="label">Pain Points It Solves</label>
        <textarea className="textarea h-16" placeholder={"e.g. Content teams waste hours updating outdated blog posts when product features change"} value={form.painPoints} onChange={f('painPoints')}/>
      </div>

      <div>
        <label className="label">Target Audience</label>
        <input className="input" placeholder="e.g. Content managers at SaaS companies with 10–200 employees" value={form.targetAudience} onChange={f('targetAudience')}/>
      </div>

      <div>
        <label className="label">Social Proof / Credibility</label>
        <input className="input" placeholder="e.g. Trusted by 200+ content teams · Saves avg 5 hours/week" value={form.socialProof} onChange={f('socialProof')}/>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Primary CTA Text</label>
          <input className="input" placeholder="e.g. Start Free Trial" value={form.ctaText} onChange={f('ctaText')}/>
        </div>
        <div>
          <label className="label">CTA Urgency</label>
          <select className="input" value={form.ctaUrgency} onChange={f('ctaUrgency')}>
            {CTA_URGENCY.map(u => <option key={u.value} value={u.value}>{u.label}</option>)}
          </select>
        </div>
      </div>

      <div>
        <label className="label">Tone</label>
        <select className="input" value={form.tone} onChange={f('tone')}>
          {TONES_LANDING.map(t => <option key={t}>{t}</option>)}
        </select>
      </div>
    </div>
  );
}
