import { useState, useEffect } from 'react';
import axios from 'axios';
import { useWriter } from '../context/WriterContext.jsx';
import ReactMarkdown from 'react-markdown';
import {
  Sparkles, Copy, Check, RefreshCw, Download, GitBranch,
  FileText, BookOpen, Globe, CheckCircle, XCircle, AlertCircle,
  Info, X, Save, ChevronRight, ChevronDown, Plus, Minus, Image,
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
  productName: 'WebYes Accessibility',
  topicOfferGoal: 'Free accessibility checker with monitoring and AI fixes. Makes accessibility manageable, simplifies the full journey, and gives clear next steps to move forward.',
  targetAudience: 'Website owners, agencies, freelancers',
  ctaText: 'Start for Free',
  tone: 'Confident and professional',
  stage: 'build',
  sectionPlanApproved: true,
};

const TONES_BLOG    = ['Professional and approachable', 'Casual and friendly', 'Technical and precise', 'Enthusiastic and inspiring', 'Concise and direct', 'Use WordPress style profile'];
const TONES_LANDING = ['Confident and professional', 'Bold and direct', 'Warm and empathetic', 'Urgent and action-oriented', 'Playful and conversational', 'Use WordPress style profile'];
const TARGET_USERS  = ['End-user', 'Developer', 'Admin / IT', 'Business user', 'Non-technical user'];
const LENGTHS       = [{ value:'short', label:'Short (~500 words)' }, { value:'medium', label:'Medium (~900 words)' }, { value:'long', label:'Long (~1500 words)' }];
// ─────────────────────────────────────────────────────────────
// Main component
// ─────────────────────────────────────────────────────────────
export default function ContentGenerator() {
  const { activeWriterId, activeWriter } = useWriter();
  const [activeTab, setActiveTab] = useState('blog');
  const [blogForm,    setBlogForm]    = useState(DEFAULT_BLOG);
  const [docsForm,    setDocsForm]    = useState(DEFAULT_DOCS);
  const [landingForm, setLandingForm] = useState(DEFAULT_LANDING);

  const [result,   setResult]   = useState(null);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState('');
  const [copied,   setCopied]   = useState(false);
  const [lpTab,    setLpTab]    = useState('preview'); // 'preview' | 'source'
  const [mode,     setMode]     = useState('draft'); // 'draft' | 'direct'
  const [draftDone, setDraftDone] = useState(null);

  // Blog image (blog tab only)
  const [blogImage,    setBlogImage]    = useState(null);  // { url, credit }
  const [generatingImg, setGeneratingImg] = useState(false);

  const [productCfg,    setProductCfg]    = useState(null);
  const [styleProfile,  setStyleProfile]  = useState(null);

  const extractHtmlDoc = (content = '') => {
    let text = String(content || '').trim();
    // Strip fenced code blocks anywhere in the string
    const fenced = text.match(/```(?:html)?\s*([\s\S]*?)```/i);
    if (fenced) text = fenced[1].trim();
    // Find DOCTYPE anywhere (AI sometimes prefixes text before HTML)
    const doctypeIdx = text.search(/<!DOCTYPE\s+html/i);
    if (doctypeIdx !== -1) return text.slice(doctypeIdx);
    const htmlIdx = text.search(/<html[\s>]/i);
    if (htmlIdx !== -1) return text.slice(htmlIdx);
    const bodyIdx = text.search(/<body[\s>]/i);
    if (bodyIdx !== -1) return `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>Landing Preview</title></head>${text.slice(bodyIdx)}</html>`;
    return '';
  };

  useEffect(() => {
    Promise.all([
      axios.get(`${API}/product`),
      axios.get(`${API}/wordpress/style-profile`),
      axios.get(`${API}/brand-guidelines/landing`).catch(() => ({ data: null })),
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
    }).then(async () => {
      try {
        const { data } = await axios.get(`${API}/brand-guidelines/landing`);
        if (data) {
          setLandingForm(f => ({
            ...f,
            designReferenceUrl: data.design_reference_url || f.designReferenceUrl,
            primaryColors: Array.isArray(data.primary_colors) ? data.primary_colors.join(', ') : f.primaryColors,
            landingGuidelinesText: data.raw_text || f.landingGuidelinesText,
          }));
        }
      } catch (_) {}
    }).catch(() => {});
  }, []);

  // ── Blog: plan → approve → generate (via research route) ─────
  const [planStep,    setPlanStep]    = useState(null);  // null | 'planning' | 'approving' | 'writing'
  const [planId,      setPlanId]      = useState(null);
  const [articlePlan, setArticlePlan] = useState(null);

  const generateBlogViaplan = async () => {
    if (!blogForm.topic.trim()) { setError('Blog title / topic is required'); return; }
    setError(''); setResult(null); setDraftDone(null);
    setPlanStep('planning'); setLoading(true);
    try {
      const { data } = await axios.post(`${API}/research/start`, {
        topic:     blogForm.topic.trim(),
        writer_id: activeWriterId || undefined,
      });
      setPlanId(data.plan.id);
      setArticlePlan(data.plan.article_plan || {});
      setPlanStep('approving');
    } catch(e) {
      setError(e.response?.data?.error || 'Plan generation failed');
      setPlanStep(null);
    } finally { setLoading(false); }
  };

  const approvePlanAndGenerate = async () => {
    if (!planId) return;
    setLoading(true); setPlanStep('writing');
    try {
      await axios.patch(`${API}/research/plans/${planId}`, { article_plan: articlePlan });
      const { data } = await axios.post(`${API}/research/plans/${planId}/generate`);
      setDraftDone(data.draft);
      setPlanStep(null); setPlanId(null); setArticlePlan(null);
    } catch(e) {
      setError(e.response?.data?.error || 'Blog generation failed');
      setPlanStep('approving');
    } finally { setLoading(false); }
  };

  // ── Docs & Landing: build payload ─────────────
  function buildPayload() {
    if (activeTab === 'documentation') {
      if (!docsForm.featureName || !docsForm.steps) throw new Error('Feature Name and Steps are required');
      return {
        contentType: 'documentation',
        productName: docsForm.featureName,
        features:    docsForm.featureDescription || docsForm.featureName,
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
      if (!landingForm.productName) throw new Error('Product / Feature Name is required');
      if (!landingForm.topicOfferGoal) throw new Error('Topic, offer, and goal are required');
      const safeAudience = landingForm.targetAudience?.trim() || 'Website owners and teams';
      const safeFeatures = landingForm.topicOfferGoal
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
        .slice(0, 6)
        .join('\n') || landingForm.topicOfferGoal;
      return {
        contentType: 'landing_page',
        productName: landingForm.productName,
        features:    safeFeatures,
        targetAudience: safeAudience,
        tone:        landingForm.tone,
        keywords:    [],
        extraMeta: {
          stitchMode: true,
          topicOfferGoal: landingForm.topicOfferGoal,
          ctaText:     landingForm.ctaText,
          stage: 'build',
          sectionPlanApproved: true,
        },
      };
    }
  }

  const generate = async () => {
    // Blog always goes through plan flow
    if (activeTab === 'blog') { generateBlogViaplan(); return; }

    setError(''); setResult(null); setDraftDone(null);
    let payload;
    try { payload = buildPayload(); } catch(e) { setError(e.message); return; }
    setLoading(true);
    try {
      if (activeTab === 'landing_page') {
        const { data } = await axios.post(`${API}/content/generate`, payload);
        setResult(data);
      } else if (mode === 'draft') {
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
    const text = activeTab === 'landing_page' ? (extractHtmlDoc(result.content) || result.content) : result.content;
    await navigator.clipboard.writeText(text);
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  };

  const download = () => {
    if (!result) return;
    const landingHtml = activeTab === 'landing_page' ? extractHtmlDoc(result.content) : '';
    const isHtml = !!landingHtml;
    const blob = new Blob([isHtml ? landingHtml : result.content], { type: isHtml ? 'text/html' : 'text/markdown' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url;
    a.download = `${result.title?.replace(/[^a-z0-9]/gi, '-').toLowerCase() || activeTab}.${isHtml ? 'html' : 'md'}`;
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
        {activeTab !== 'landing_page' && (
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
        )}
      </div>

      {/* ── Main two-column layout ── */}
      <div className="grid grid-cols-5 gap-6">

        {/* LEFT: Form */}
        <div className="col-span-2">
          <div className={`card border ${activeTab==='blog' ? 'border-brand-500/20' : activeTab==='documentation' ? 'border-purple-500/20' : 'border-emerald-500/20'}`}>

            {/* ═══ BLOG FORM ═══ */}
            {activeTab === 'blog' && (
              <>
                {activeWriter && (
                  <div className="flex items-center gap-2 text-xs text-brand-400 bg-brand-500/10 border border-brand-500/20 rounded-lg px-3 py-2 mb-4">
                    <Sparkles size={11}/> Writing in <strong>{activeWriter.name}</strong>'s voice (change in sidebar)
                  </div>
                )}
                <BlogForm form={blogForm} setForm={setBlogForm}/>
              </>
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
            <button onClick={generate} disabled={loading || planStep === 'approving'}
              className={`mt-4 w-full flex items-center justify-center gap-2 py-3 rounded-lg font-semibold text-sm text-white transition-all disabled:opacity-50
                ${activeTab==='blog' ? 'bg-brand-600 hover:bg-brand-700' : activeTab==='documentation' ? 'bg-purple-600 hover:bg-purple-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}>
              {loading && planStep === 'planning'
                ? <><RefreshCw size={16} className="animate-spin"/> Building plan…</>
                : loading
                  ? <><RefreshCw size={16} className="animate-spin"/> Generating…</>
                  : activeTab === 'blog'
                    ? <><Sparkles size={16}/> Generate Plan</>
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
                    <Download size={12}/>
                    {activeTab === 'landing_page' && /<html[\s>]/i.test(result.content) ? '.html' : '.md'}
                  </button>
                  <button onClick={generate} disabled={loading} className="btn-ghost text-xs py-1.5">
                    <RefreshCw size={12}/>
                  </button>
                </div>
              </div>
              {activeTab === 'landing_page' ? (
                (() => {
                  const htmlDoc = extractHtmlDoc(result.content);
                  return (
                    <div className="space-y-3">
                      {/* Preview / Source tabs */}
                      <div className="flex items-center justify-between border-b border-slate-700 pb-2">
                        <div className="flex gap-0">
                          {[['preview','Preview'],['source','HTML Source']].map(([id,label]) => (
                            <button key={id} onClick={() => setLpTab(id)}
                              className={`px-4 py-1.5 text-xs font-medium border-b-2 transition-colors -mb-[9px]
                                ${lpTab===id ? 'border-emerald-500 text-emerald-400' : 'border-transparent text-slate-500 hover:text-slate-300'}`}>
                              {label}
                            </button>
                          ))}
                        </div>
                        {!htmlDoc && (
                          <span className="text-[11px] text-amber-400 flex items-center gap-1">
                            <AlertCircle size={11}/> No HTML detected — regenerate
                          </span>
                        )}
                      </div>

                      {lpTab === 'preview' ? (
                        htmlDoc ? (
                          <iframe
                            key={result.id}
                            title="Landing page preview"
                            srcDoc={htmlDoc}
                            sandbox="allow-scripts allow-same-origin"
                            className="w-full rounded-xl border border-slate-700 bg-white"
                            style={{ height: '70vh' }}
                          />
                        ) : (
                          <div className="flex items-center justify-center flex-col gap-3 py-16 text-center" style={{ height: '70vh' }}>
                            <Globe size={32} className="text-slate-600"/>
                            <p className="text-slate-400 text-sm font-medium">Preview not available</p>
                            <p className="text-slate-500 text-xs max-w-xs">The AI didn't return valid HTML. Click <strong>Regenerate</strong> and ensure the Landing Page form is filled in.</p>
                          </div>
                        )
                      ) : (
                        <pre className="overflow-auto text-[10px] text-slate-300 bg-slate-800/60 rounded-xl p-4 border border-slate-700 font-mono leading-relaxed whitespace-pre-wrap" style={{ height: '70vh' }}>
                          {htmlDoc || result.content}
                        </pre>
                      )}
                    </div>
                  );
                })()
              ) : (
                <div className="prose-dark overflow-y-auto max-h-[65vh] pr-1">
                  <ReactMarkdown>{result.content}</ReactMarkdown>
                </div>
              )}
            </div>
          )}

          {/* ── Blog plan approval panel ── */}
          {activeTab === 'blog' && planStep === 'approving' && articlePlan && (
            <div className="card h-full flex flex-col animate-slide-up">
              {/* Header */}
              <div className="flex items-center justify-between mb-3 flex-shrink-0">
                <div>
                  <p className="font-bold text-white text-sm">Review Article Plan</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">Toggle approve/reject on each item, then click Generate Blog</p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {[{ label:'Intent', val: articlePlan.search_intent }, { label:'Length', val: articlePlan.target_word_count }].map(x => (
                    <div key={x.label} className="bg-slate-800/60 border border-slate-700/50 rounded px-2 py-1">
                      <p className="text-[9px] text-slate-600">{x.label}</p>
                      <p className="text-[10px] font-semibold text-slate-300">{x.val || '—'}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Inline plan tabs */}
              <div className="flex-1 overflow-hidden">
                <InlinePlanReview ap={articlePlan} onChange={setArticlePlan}/>
              </div>

              {/* Approve & generate button */}
              <div className="pt-3 mt-3 border-t border-slate-800 flex-shrink-0 flex gap-3">
                <button onClick={() => { setPlanStep(null); setPlanId(null); setArticlePlan(null); }}
                  className="btn-secondary px-4 justify-center">← Back</button>
                <button onClick={approvePlanAndGenerate} disabled={loading}
                  className="btn-primary flex-1 justify-center">
                  {loading && planStep === 'writing'
                    ? <><RefreshCw size={14} className="animate-spin"/> Writing blog…</>
                    : <><Sparkles size={14}/> Generate Blog → Pipeline</>}
                </button>
              </div>
            </div>
          )}

          {/* Empty state */}
          {!result && !draftDone && planStep !== 'approving' && (
            <div className="card h-full min-h-96 flex flex-col items-center justify-center text-center space-y-4 py-20">
              <div className={`w-16 h-16 rounded-2xl flex items-center justify-center ${activeTab==='blog' ? 'bg-brand-500/10' : activeTab==='documentation' ? 'bg-purple-500/10' : 'bg-emerald-500/10'}`}>
                <tab.icon size={28} className={tab.color}/>
              </div>
              <div className="space-y-1">
                <p className="text-slate-300 font-medium">Ready to generate {tab.label}</p>
                <p className="text-slate-500 text-sm">{activeTab === 'blog' ? 'Enter a title — AI builds the plan, you approve it, then the blog is written' : 'Fill in the form and hit Generate'}</p>
              </div>
              <div className="flex flex-wrap gap-2 justify-center max-w-xs">
                {activeTab === 'blog'          && ['Plan → Approve → Write', 'Master SEO instructions', 'PAS intro + EEAT'].map(l=><span key={l} className="badge badge-blue">{l}</span>)}
                {activeTab === 'documentation' && ['Step-by-step', 'Code examples', 'Prerequisites section'].map(l=><span key={l} className="badge badge-purple">{l}</span>)}
                {activeTab === 'landing_page'  && ['Uses Settings Landing KB', 'Image-based style', 'HTML output'].map(l=><span key={l} className="badge badge-green">{l}</span>)}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Inline plan review (approve toggles) shown in right panel
// ─────────────────────────────────────────────────────────────
function AToggle({ approved, onChange }) {
  const on = approved !== false;
  return (
    <button onClick={() => onChange(!on)}
      className={`flex-shrink-0 w-5 h-5 rounded-full flex items-center justify-center transition-colors
        ${on ? 'bg-emerald-500/20 text-emerald-400 hover:bg-red-500/20 hover:text-red-400'
              : 'bg-red-500/20 text-red-400 hover:bg-emerald-500/20 hover:text-emerald-400'}`}>
      {on ? <CheckCircle size={12}/> : <XCircle size={12}/>}
    </button>
  );
}

function InlinePlanReview({ ap, onChange }) {
  const [tab, setTab] = useState('serp');
  const serpResults = ap._serp_results || ap._reference_links || [];
  const TABS = [
    { id: 'serp',      label: `Research Links ${serpResults.length ? `(${serpResults.length})` : ''}` },
    { id: 'titles',    label: 'Titles'    },
    { id: 'structure', label: 'Structure' },
    { id: 'faq',       label: 'FAQ'       },
    { id: 'assets',    label: 'Assets'    },
  ];

  const titles   = ap.title_options || [];
  const metas    = ap.meta_description_options || [];
  const sections = ap.h2_sections || [];
  const faqs     = ap.faqs || [];
  const stats    = ap.statistics || [];
  const cases    = ap.case_studies || [];
  const experts  = ap.expert_insights || [];
  const [expSec, setExpSec] = useState({});

  return (
    <div className="flex flex-col h-full">
      <div className="flex gap-0 border-b border-slate-700/60 mb-3 flex-shrink-0 flex-wrap">
        {TABS.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`px-3 py-1.5 text-[11px] font-medium border-b-2 transition-colors
              ${tab === t.id ? 'border-brand-500 text-brand-400' : 'border-transparent text-slate-500 hover:text-slate-300'}`}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto space-y-2 pr-1">

        {tab === 'serp' && (
          <>
            {serpResults.length === 0 ? (
              <div className="py-6 text-center space-y-1">
                <p className="text-[11px] text-slate-500 italic">No external research links available.</p>
                <p className="text-[10px] text-slate-600">Links appear when the plan is generated with live SERP data.</p>
              </div>
            ) : (
              <>
                {/* Compact links list */}
                {(() => {
                  const isAI = serpResults.some(r => r.source === 'ai-research');
                  return (
                <div className="rounded-lg border border-slate-700/40 bg-slate-800/20 overflow-hidden mb-3">
                  <div className="px-3 py-2 border-b border-slate-700/40 flex items-center justify-between">
                    <span className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Researched Blog Titles & Links</span>
                    <div className="flex items-center gap-2">
                      {isAI && <span className="text-[9px] bg-purple-500/20 text-purple-400 border border-purple-500/30 px-1.5 py-0.5 rounded font-medium">AI Research</span>}
                      {!isAI && <span className="text-[9px] bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-1.5 py-0.5 rounded font-medium">Live SERP</span>}
                      <span className="text-[10px] text-slate-600">{serpResults.length} pages</span>
                    </div>
                  </div>
                  <div className="divide-y divide-slate-700/30">
                    {serpResults.map((r) => (
                      <div key={r.rank} className="flex items-center gap-2.5 px-3 py-2 hover:bg-slate-700/20 transition-colors">
                        <span className="flex-shrink-0 text-[10px] text-slate-600 font-mono w-4 text-right">{r.rank}</span>
                        <div className="min-w-0 flex-1">
                          <a href={r.url} target="_blank" rel="noreferrer"
                            className="text-[11px] text-brand-400 hover:text-brand-300 hover:underline font-medium line-clamp-1 block">
                            {r.title || r.url}
                          </a>
                          <p className="text-[9px] text-slate-600 truncate">{r.url}</p>
                        </div>
                        {r.word_count > 0 && (
                          <span className="flex-shrink-0 text-[9px] text-slate-500 whitespace-nowrap">
                            ~{r.word_count.toLocaleString()}w
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
                  );
                })()}

                {/* Gap analysis */}
                {serpResults.some(r => r.gap || r.opportunity) && (
                  <>
                    <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1.5">Gap & Opportunity Analysis</p>
                    {serpResults.filter(r => r.gap || r.opportunity).map((r) => (
                      <div key={`gap-${r.rank}`} className="rounded-lg border border-slate-700/50 bg-slate-800/30 p-3 text-xs space-y-2 mb-1.5">
                        <div className="flex items-center gap-2">
                          <span className="flex-shrink-0 w-5 h-5 rounded-full bg-slate-700/80 text-slate-300 text-[10px] flex items-center justify-center font-bold">{r.rank}</span>
                          <a href={r.url} target="_blank" rel="noreferrer"
                            className="text-brand-400 hover:text-brand-300 font-semibold line-clamp-1 text-[11px]">
                            {r.title || r.url}
                          </a>
                        </div>
                        {r.meta_description && (
                          <p className="text-slate-500 text-[10px] leading-relaxed line-clamp-2 pl-7 italic">{r.meta_description}</p>
                        )}
                        <div className="pl-7 grid grid-cols-2 gap-2">
                          {r.gap && (
                            <div className="rounded bg-red-900/20 border border-red-700/30 px-2 py-1.5">
                              <p className="text-[9px] text-red-400 uppercase tracking-wider font-semibold mb-0.5">Gap / Weakness</p>
                              <p className="text-[10px] text-slate-300 leading-snug">{r.gap}</p>
                            </div>
                          )}
                          {r.opportunity && (
                            <div className="rounded bg-emerald-900/20 border border-emerald-700/30 px-2 py-1.5">
                              <p className="text-[9px] text-emerald-400 uppercase tracking-wider font-semibold mb-0.5">Opportunity</p>
                              <p className="text-[10px] text-slate-300 leading-snug">{r.opportunity}</p>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </>
            )}
          </>
        )}

        {tab === 'titles' && (
          <>
            <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-2">Title Options</p>
            {titles.map((t, i) => (
              <div key={i} className={`flex items-start gap-2 rounded-lg p-2.5 border text-xs transition-colors
                ${t.approved !== false ? 'border-emerald-500/25 bg-emerald-500/5' : 'border-slate-700/40 bg-slate-800/20 opacity-50'}`}>
                <AToggle approved={t.approved !== false}
                  onChange={v => { const u=[...titles]; u[i]={...u[i],approved:v}; onChange({...ap,title_options:u}); }}/>
                <p className="text-slate-200">{t.title}</p>
              </div>
            ))}
            <p className="text-[10px] text-slate-500 uppercase tracking-wider mt-3 mb-2">Meta Descriptions</p>
            {metas.map((m, i) => (
              <div key={i} className={`flex items-start gap-2 rounded-lg p-2.5 border text-xs transition-colors
                ${m.approved !== false ? 'border-emerald-500/25 bg-emerald-500/5' : 'border-slate-700/40 bg-slate-800/20 opacity-50'}`}>
                <AToggle approved={m.approved !== false}
                  onChange={v => { const u=[...metas]; u[i]={...u[i],approved:v}; onChange({...ap,meta_description_options:u}); }}/>
                <p className="text-slate-300">{m.description}</p>
              </div>
            ))}
          </>
        )}

        {tab === 'structure' && (
          <>
            <div className="flex items-center justify-between mb-2">
              <p className="text-[10px] text-slate-500">{sections.filter(s => s.approved !== false).length}/{sections.length} approved</p>
              <button onClick={() => { const allOn = sections.every(s => s.approved !== false); onChange({...ap,h2_sections:sections.map(s=>({...s,approved:!allOn}))}); }}
                className="text-[10px] text-brand-400 hover:text-brand-300">Toggle all</button>
            </div>
            {sections.map((s, i) => (
              <div key={i} className={`rounded-lg border overflow-hidden ${s.approved !== false ? 'border-slate-700/60 bg-slate-800/30' : 'border-slate-700/30 bg-slate-800/10 opacity-50'}`}>
                <div className="flex items-center gap-2 px-2.5 py-2">
                  <AToggle approved={s.approved !== false}
                    onChange={v => { const u=[...sections]; u[i]={...u[i],approved:v}; onChange({...ap,h2_sections:u}); }}/>
                  <p className="text-xs font-semibold text-slate-200 flex-1 truncate">{s.heading}</p>
                  <span className="text-[10px] text-slate-600">{s.word_count_target ? `~${s.word_count_target}w` : ''}</span>
                  <button onClick={() => setExpSec(e => ({...e,[i]:!e[i]}))} className="text-slate-600 hover:text-slate-400">
                    {expSec[i] ? <ChevronDown size={12}/> : <ChevronRight size={12}/>}
                  </button>
                </div>
                {expSec[i] && s.brief && (
                  <div className="border-t border-slate-700/40 px-2.5 py-2 text-[11px] text-slate-500">{s.brief}</div>
                )}
              </div>
            ))}
          </>
        )}

        {tab === 'faq' && (
          <>
            <p className="text-[10px] text-slate-500 mb-2">{faqs.filter(f=>f.approved!==false).length}/{faqs.length} FAQs approved</p>
            {faqs.map((f, i) => (
              <div key={i} className={`flex items-start gap-2 rounded-lg p-2.5 border text-xs transition-colors
                ${f.approved !== false ? 'border-slate-700/60 bg-slate-800/30' : 'border-slate-700/30 bg-slate-800/10 opacity-50'}`}>
                <AToggle approved={f.approved !== false}
                  onChange={v => { const u=[...faqs]; u[i]={...u[i],approved:v}; onChange({...ap,faqs:u}); }}/>
                <div>
                  <p className="text-slate-200 font-semibold">{f.question}</p>
                  <p className="text-slate-500 text-[10px] mt-0.5 leading-relaxed">{f.answer}</p>
                </div>
              </div>
            ))}
          </>
        )}

        {tab === 'assets' && (
          <>
            {[['Statistics', stats, 'statistics', s => s.statistic],
              ['Case Studies', cases, 'case_studies', c => c.headline],
              ['Expert Insights', experts, 'expert_insights', e => e.quote]].map(([label, arr, field, getText]) => (
              <div key={label}>
                <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1.5">{label} ({arr.filter(x=>x.approved!==false).length}/{arr.length})</p>
                {arr.map((item, i) => (
                  <div key={i} className={`flex items-start gap-2 rounded-lg p-2.5 border text-xs mb-1.5 transition-colors
                    ${item.approved !== false ? 'border-slate-700/60 bg-slate-800/30' : 'border-slate-700/30 bg-slate-800/10 opacity-50'}`}>
                    <AToggle approved={item.approved !== false}
                      onChange={v => { const u=arr.map((x,idx)=>idx===i?{...x,approved:v}:x); onChange({...ap,[field]:u}); }}/>
                    <p className="text-slate-300 line-clamp-2">{getText(item)}</p>
                  </div>
                ))}
                {arr.length === 0 && <p className="text-[11px] text-slate-600 italic mb-3">None generated</p>}
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// BLOG FORM — title only; plan is generated & approved separately
// ─────────────────────────────────────────────────────────────
function BlogForm({ form, setForm }) {
  const f = (field) => (e) => setForm(p => ({ ...p, [field]: e.target.value }));
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 pb-2 border-b border-slate-800">
        <FileText size={15} className="text-blue-400"/>
        <span className="font-semibold text-white text-sm">Blog Post</span>
      </div>

      <div>
        <label className="label">Blog Title / Topic <span className="text-red-400">*</span></label>
        <input className="input" placeholder="e.g. EAA Compliance for SaaS Products" value={form.topic} onChange={f('topic')}/>
        <p className="text-xs text-slate-500 mt-1.5">
          AI will generate a full article plan — titles, structure, FAQs, and assets — then write the blog once you approve it.
        </p>
      </div>

      <div className="bg-purple-500/10 border border-purple-500/20 rounded-lg p-3 text-xs text-slate-400 flex items-start gap-2">
        <Sparkles size={11} className="text-purple-400 mt-0.5 shrink-0"/>
        Uses your knowledge base + product context. The plan is created first so you can review and approve before anything is written.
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
        <span className="font-semibold text-white text-sm">Landing Page Builder</span>
      </div>
      <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-3 text-xs text-emerald-300">
        Prefilled with WebYes content. Keep the uploaded Landing KB design/image references and edit only text if needed.
      </div>

      <div>
        <label className="label">Product / Feature Name <span className="text-red-400">*</span></label>
        <input className="input" placeholder="e.g. WebYes Accessibility" value={form.productName} onChange={f('productName')}/>
      </div>

      <div>
        <label className="label">Topic, Offer, and Goal <span className="text-red-400">*</span></label>
        <textarea className="textarea h-16" placeholder="e.g. Free accessibility audit for SMB websites; goal is trial signups" value={form.topicOfferGoal} onChange={f('topicOfferGoal')}/>
      </div>

      <div>
        <label className="label">Target Audience</label>
        <input className="input" placeholder="e.g. Website owners, agencies, freelancers" value={form.targetAudience} onChange={f('targetAudience')}/>
      </div>

      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className="label">Primary CTA Text</label>
          <input className="input" placeholder="e.g. Start Free Accessibility Scan" value={form.ctaText} onChange={f('ctaText')}/>
        </div>
      </div>

      <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-3 text-xs text-emerald-300">
        Uses the uploaded references from <strong>Settings → Landing KB</strong> (colors, design link, and landing images) automatically.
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
