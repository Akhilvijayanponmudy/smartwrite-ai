import { useState, useEffect } from 'react';
import axios from 'axios';
import {
  Globe, CheckCircle, XCircle, RefreshCw, Sparkles,
  Settings, User, Lock, Link, BookOpen, Zap, ChevronRight,
  FileText, Target, Tag, Save, AlertCircle, Brain, Trash2,
  ExternalLink, PlusCircle, Search, Database, Scan, ChevronDown, ChevronUp,
  BarChart2, X, Upload, ShieldCheck,
} from 'lucide-react';

const API = '/api';

const SOURCE_TYPES = [
  { value: 'product',          label: 'Product / Landing Page',  color: 'brand'   },
  { value: 'blog',             label: 'Blog / Article',          color: 'blue'    },
  { value: 'documentation',    label: 'Documentation',           color: 'purple'  },
  { value: 'competitor',       label: 'Competitor Site',         color: 'amber'   },
  { value: 'brand_guidelines', label: 'Brand Guidelines',        color: 'emerald' },
];

export default function WordPressSetup() {
  const [tab, setTab]           = useState('product');
  const [product, setProduct]   = useState({ name:'', description:'', features:'', target_audience:'' });
  const [wpCreds, setWpCreds]   = useState({ wp_url:'', wp_username:'', wp_app_password:'' });
  const [wpStatus, setWpStatus] = useState(null);
  const [style, setStyle]       = useState(null);
  const [saving, setSaving]     = useState(false);
  const [connecting, setConnecting]     = useState(false);
  const [analyzingStyle, setAnalyzing]  = useState(false);
  const [msg, setMsg]           = useState({ type: '', text: '' });

  // Skill Up — single URL state
  const [urlInput, setUrlInput]       = useState('');
  const [urlLabel, setUrlLabel]       = useState('');
  const [urlType, setUrlType]         = useState('product');
  const [learning, setLearning]       = useState(false);
  const [sources, setSources]         = useState([]);
  const [expandedSource, setExpanded] = useState(null);

  // Skill Up — crawl entire site state
  const [crawlUrl, setCrawlUrl]       = useState('');
  const [crawlType, setCrawlType]     = useState('blog');
  const [crawlMax, setCrawlMax]       = useState(30);
  const [crawling, setCrawling]       = useState(false);
  const [crawlResult, setCrawlResult] = useState(null);

  // Skill Up — web search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchType, setSearchType]   = useState('product');
  const [searching, setSearching]     = useState(false);
  const [searchResult, setSearchResult] = useState(null);

  // Brand guidelines state
  const [brand, setBrand]             = useState(null);   // { exists, filename, uploaded_at, preview, char_count, word_count }
  const [brandUploading, setBrandUploading] = useState(false);
  const [brandDragging, setBrandDragging]   = useState(false);
  const [landingKB, setLandingKB] = useState({
    design_reference_url: '',
    primary_colors: [],
    secondary_color: '',
    cta_button_color: '',
    raw_text: '',
    logo_url: '',
    logo_notes: '',
    logo_asset: null,
    logo_data_url: '',
    reference_images: [],
  });
  const [landingSaving, setLandingSaving] = useState(false);
  const [landingUploading, setLandingUploading] = useState(false);
  const [logoUploading, setLogoUploading] = useState(false);

  useEffect(() => { loadAll(); }, []);

  async function loadAll() {
    try {
      const [pRes, wpRes, spRes, srcRes, bgRes, lkbRes] = await Promise.all([
        axios.get(`${API}/product`),
        axios.get(`${API}/wordpress/status`),
        axios.get(`${API}/wordpress/style-profile`),
        axios.get(`${API}/skillup/sources`),
        axios.get(`${API}/brand-guidelines`),
        axios.get(`${API}/brand-guidelines/landing`),
      ]);
      const p = pRes.data;
      setProduct({ name: p.name||'', description: p.description||'', features: p.features||'', target_audience: p.target_audience||'' });
      setWpCreds({ wp_url: p.wp_url||'', wp_username: p.wp_username||'', wp_app_password: '' });
      setWpStatus(wpRes.data);
      if (spRes.data.analyzed_at) setStyle(spRes.data);
      setSources(srcRes.data.sources || []);
      setBrand(bgRes.data);
      setLandingKB({
        design_reference_url: lkbRes.data?.design_reference_url || '',
        primary_colors: Array.isArray(lkbRes.data?.primary_colors) ? lkbRes.data.primary_colors : [],
        secondary_color: lkbRes.data?.secondary_color || '',
        cta_button_color: lkbRes.data?.cta_button_color || '',
        raw_text: lkbRes.data?.raw_text || '',
        logo_url: lkbRes.data?.logo_url || '',
        logo_notes: lkbRes.data?.logo_notes || '',
        logo_asset: lkbRes.data?.logo_asset || null,
        logo_data_url: lkbRes.data?.logo_data_url || '',
        reference_images: Array.isArray(lkbRes.data?.reference_images) ? lkbRes.data.reference_images : [],
      });
    } catch(e) { console.error(e); }
  }

  async function uploadBrandFile(file) {
    if (!file) return;
    const ext = file.name.split('.').pop().toLowerCase();
    if (!['txt','docx','pdf','md'].includes(ext)) {
      setMsg({ type:'error', text: 'Only .txt, .docx, .pdf, or .md files are supported' });
      return;
    }
    setBrandUploading(true); setMsg({});
    try {
      const reader = new FileReader();
      reader.onload = async (ev) => {
        try {
          const content_base64 = ev.target.result.split(',')[1]; // strip data:...;base64,
          const { data } = await axios.post(`${API}/brand-guidelines/upload`, {
            filename: file.name,
            content_base64,
          });
          setBrand({ exists: true, ...data });
          setMsg({ type:'success', text: `Brand guidelines uploaded — ${data.word_count.toLocaleString()} words extracted from "${data.filename}"` });
        } catch(e) {
          setMsg({ type:'error', text: e.response?.data?.error || 'Upload failed' });
        } finally { setBrandUploading(false); }
      };
      reader.readAsDataURL(file);
    } catch(e) {
      setBrandUploading(false);
      setMsg({ type:'error', text: e.message });
    }
  }

  async function clearBrandGuidelines() {
    try {
      await axios.delete(`${API}/brand-guidelines`);
      setBrand({ exists: false });
      setMsg({ type:'success', text: 'Brand guidelines cleared' });
    } catch(e) { setMsg({ type:'error', text: 'Clear failed' }); }
  }

  async function saveLandingKB() {
    setLandingSaving(true); setMsg({});
    try {
      const { data } = await axios.put(`${API}/brand-guidelines/landing`, {
        design_reference_url: landingKB.design_reference_url,
        primary_colors: landingKB.primary_colors,
        secondary_color: landingKB.secondary_color,
        cta_button_color: landingKB.cta_button_color,
        raw_text: landingKB.raw_text,
        logo_url: landingKB.logo_url,
        logo_notes: landingKB.logo_notes,
        logo_asset: landingKB.logo_asset || null,
        reference_images: landingKB.reference_images || [],
      });
      setLandingKB({
        design_reference_url: data.design_reference_url || '',
        primary_colors: Array.isArray(data.primary_colors) ? data.primary_colors : [],
        secondary_color: data.secondary_color || '',
        cta_button_color: data.cta_button_color || '',
        raw_text: data.raw_text || '',
        logo_url: data.logo_url || '',
        logo_notes: data.logo_notes || '',
        logo_asset: data.logo_asset || null,
        logo_data_url: data.logo_asset?.content_base64 ? `data:${data.logo_asset?.mime_type || 'image/png'};base64,${data.logo_asset.content_base64}` : '',
        reference_images: Array.isArray(data.reference_images) ? data.reference_images : [],
      });
      setMsg({ type: 'success', text: 'Landing page knowledge base saved' });
    } catch(e) { setMsg({ type:'error', text: e.response?.data?.error || 'Failed to save landing KB' }); }
    finally { setLandingSaving(false); }
  }

  async function uploadLandingReferenceImage(file) {
    if (!file) return;
    const ext = file.name.split('.').pop().toLowerCase();
    if (!['png','jpg','jpeg','webp','gif'].includes(ext)) {
      setMsg({ type:'error', text:'Only image files are supported (.png, .jpg, .jpeg, .webp, .gif)' });
      return;
    }
    setLandingUploading(true); setMsg({});
    try {
      const reader = new FileReader();
      reader.onload = async (ev) => {
        try {
          const content_base64 = ev.target.result.split(',')[1];
          const { data } = await axios.post(`${API}/brand-guidelines/landing/upload-image`, {
            filename: file.name,
            content_base64,
          });
          setLandingKB(s => ({ ...s, reference_images: data.reference_images || s.reference_images }));
          setMsg({ type:'success', text:`Reference image analyzed and added: ${file.name}` });
        } catch(e) {
          setMsg({ type:'error', text: e.response?.data?.error || 'Landing image upload failed' });
        } finally { setLandingUploading(false); }
      };
      reader.readAsDataURL(file);
    } catch(e) {
      setLandingUploading(false);
      setMsg({ type:'error', text: e.message });
    }
  }

  async function uploadLandingLogo(file) {
    if (!file) return;
    const ext = file.name.split('.').pop().toLowerCase();
    if (!['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)) {
      setMsg({ type:'error', text:'Only logo images are supported (.png, .jpg, .jpeg, .webp, .gif, .svg)' });
      return;
    }
    setLogoUploading(true); setMsg({});
    try {
      const reader = new FileReader();
      reader.onload = async (ev) => {
        try {
          const content_base64 = ev.target.result.split(',')[1];
          const { data } = await axios.post(`${API}/brand-guidelines/landing/upload-logo`, {
            filename: file.name,
            content_base64,
          });
          setLandingKB(s => ({
            ...s,
            logo_asset: data.logo_asset || null,
            logo_data_url: data.logo_data_url || '',
          }));
          setMsg({ type:'success', text:`Logo uploaded: ${file.name}` });
        } catch(e) {
          setMsg({ type:'error', text: e.response?.data?.error || 'Logo upload failed' });
        } finally { setLogoUploading(false); }
      };
      reader.readAsDataURL(file);
    } catch(e) {
      setLogoUploading(false);
      setMsg({ type:'error', text: e.message });
    }
  }

  async function removeLandingLogo() {
    try {
      await axios.delete(`${API}/brand-guidelines/landing/logo`);
      setLandingKB(s => ({ ...s, logo_asset: null, logo_data_url: '' }));
      setMsg({ type:'success', text:'Landing logo removed' });
    } catch(e) {
      setMsg({ type:'error', text:'Failed to remove landing logo' });
    }
  }

  async function saveProduct() {
    setSaving(true); setMsg({});
    try {
      await axios.put(`${API}/product`, product);
      setMsg({ type: 'success', text: 'Product config saved!' });
    } catch(e) { setMsg({ type: 'error', text: e.response?.data?.error || 'Save failed' }); }
    finally { setSaving(false); }
  }

  async function connectWP() {
    if (!wpCreds.wp_url || !wpCreds.wp_username || !wpCreds.wp_app_password)
      return setMsg({ type:'error', text:'Fill in all WordPress credentials' });
    setConnecting(true); setMsg({});
    try {
      const { data } = await axios.post(`${API}/wordpress/connect`, wpCreds);
      setWpStatus({ connected: true, ...data });
      // also save URL + username (not password) to product config
      await axios.put(`${API}/product`, { wp_url: wpCreds.wp_url, wp_username: wpCreds.wp_username, wp_app_password: wpCreds.wp_app_password });
      setMsg({ type:'success', text: `Connected to "${data.site_name}" as ${data.user}!` });
    } catch(e) { setWpStatus({ connected: false }); setMsg({ type:'error', text: e.response?.data?.error || e.message }); }
    finally { setConnecting(false); }
  }

  async function analyzeStyle() {
    setAnalyzing(true); setMsg({});
    try {
      const { data } = await axios.post(`${API}/wordpress/analyze-style`);
      setStyle(data.profile);
      setMsg({ type:'success', text: `Style profile extracted from ${data.profile.posts_analyzed} posts!` });
    } catch(e) { setMsg({ type:'error', text: e.response?.data?.error || 'Style analysis failed' }); }
    finally { setAnalyzing(false); }
  }

  async function learnUrl() {
    if (!urlInput.trim()) return setMsg({ type:'error', text: 'Enter a URL to learn from' });
    setLearning(true); setMsg({});
    try {
      const { data } = await axios.post(`${API}/skillup/learn`, {
        url: urlInput.trim(), label: urlLabel.trim() || undefined, source_type: urlType,
      });
      setSources(s => [data.source, ...s]);
      setUrlInput(''); setUrlLabel('');
      setMsg({ type:'success', text: `Learned from "${data.source.title}" — AI will now use this for content generation.` });
    } catch(e) {
      const err = e.response?.data?.error || e.message;
      if (e.response?.status === 409) {
        setMsg({ type:'error', text: 'This URL was already learned.' });
      } else {
        setMsg({ type:'error', text: err });
      }
    }
    finally { setLearning(false); }
  }

  async function webSearchHandler() {
    if (!searchQuery.trim()) return setMsg({ type:'error', text: 'Enter a search query' });
    setSearching(true); setSearchResult(null); setMsg({});
    try {
      const { data } = await axios.post(`${API}/skillup/web-search`, {
        query: searchQuery.trim(), source_type: searchType, max_results: 5,
      });
      setSearchResult(data);
      const srcRes = await axios.get(`${API}/skillup/sources`);
      setSources(srcRes.data.sources || []);
      setMsg({ type:'success', text: data.message });
    } catch(e) {
      setSearchResult({ error: e.response?.data?.error || e.message });
      setMsg({ type:'error', text: e.response?.data?.error || 'Search failed' });
    } finally { setSearching(false); }
  }

  async function crawlSiteHandler() {
    if (!crawlUrl.trim()) return setMsg({ type:'error', text: 'Enter a website URL to crawl' });
    setCrawling(true); setCrawlResult(null); setMsg({});
    try {
      const { data } = await axios.post(`${API}/skillup/crawl-site`, {
        url: crawlUrl.trim(), source_type: crawlType, max_pages: crawlMax,
      });
      setCrawlResult(data);
      // Refresh sources list
      const srcRes = await axios.get(`${API}/skillup/sources`);
      setSources(srcRes.data.sources || []);
      setMsg({ type:'success', text: data.message });
      setCrawlUrl('');
    } catch(e) {
      const err = e.response?.data?.error || e.message;
      setCrawlResult({ error: err });
      setMsg({ type:'error', text: err });
    } finally { setCrawling(false); }
  }

  async function deleteSource(id) {
    try {
      await axios.delete(`${API}/skillup/sources/${id}`);
      setSources(s => s.filter(x => x.id !== id));
      if (expandedSource === id) setExpanded(null);
    } catch(e) { setMsg({ type:'error', text: 'Delete failed' }); }
  }

  const SOURCE_COLOR = { product:'text-brand-400 bg-brand-500/10 border-brand-500/20', blog:'text-blue-400 bg-blue-500/10 border-blue-500/20', documentation:'text-purple-400 bg-purple-500/10 border-purple-500/20', competitor:'text-amber-400 bg-amber-500/10 border-amber-500/20', brand_guidelines:'text-emerald-400 bg-emerald-500/10 border-emerald-500/20' };

  const TABS = [
    { id: 'product',   label: 'Product Config',    icon: Settings    },
    { id: 'wordpress', label: 'WordPress',          icon: Globe       },
    { id: 'style',     label: 'Style Profile',      icon: Sparkles    },
    { id: 'skillup',   label: 'Skill Up',           icon: Brain       },
    { id: 'brand',     label: 'Brand Guidelines',   icon: ShieldCheck },
    { id: 'landingkb', label: 'Landing KB',         icon: Globe       },
  ];

  return (
    <div className="p-6 space-y-6 animate-slide-up">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <Zap size={24} className="text-brand-400" /> Setup & Configuration
        </h1>
        <p className="text-slate-400 text-sm mt-1">Connect your WordPress site, describe your product, and extract your writing style</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-slate-800/50 rounded-xl p-1 w-fit">
        {TABS.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${tab===t.id ? 'bg-brand-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'}`}>
            <t.icon size={14} />{t.label}
          </button>
        ))}
      </div>

      {/* Message banner */}
      {msg.text && (
        <div className={`flex items-center gap-2 px-4 py-3 rounded-lg text-sm ${msg.type==='success' ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-300' : 'bg-red-500/10 border border-red-500/20 text-red-300'}`}>
          {msg.type==='success' ? <CheckCircle size={14}/> : <AlertCircle size={14}/>} {msg.text}
        </div>
      )}

      {/* ── Product Config tab ── */}
      {tab === 'product' && (
        <div className="grid grid-cols-2 gap-6">
          <div className="card space-y-4">
            <h2 className="font-semibold text-white flex items-center gap-2"><Settings size={16} className="text-brand-400"/>Product Information</h2>
            <p className="text-xs text-slate-500">This is injected into every AI prompt to ensure on-brand, accurate content generation.</p>
            <div>
              <label className="label">Product Name *</label>
              <input className="input" placeholder="e.g. SmartWrite AI" value={product.name} onChange={e=>setProduct(p=>({...p,name:e.target.value}))}/>
            </div>
            <div>
              <label className="label">Product Description</label>
              <textarea className="textarea h-20" placeholder="Brief description of what your product does…" value={product.description} onChange={e=>setProduct(p=>({...p,description:e.target.value}))}/>
            </div>
            <div>
              <label className="label">Key Features / Capabilities</label>
              <textarea className="textarea h-24" placeholder="List the main features, capabilities, and USPs…" value={product.features} onChange={e=>setProduct(p=>({...p,features:e.target.value}))}/>
            </div>
            <div>
              <label className="label">Target Audience</label>
              <input className="input" placeholder="e.g. Content managers at SaaS companies" value={product.target_audience} onChange={e=>setProduct(p=>({...p,target_audience:e.target.value}))}/>
            </div>
            <button onClick={saveProduct} disabled={saving} className="btn-primary w-full justify-center">
              {saving ? <><RefreshCw size={14} className="animate-spin"/>Saving…</> : <><Save size={14}/>Save Product Config</>}
            </button>
          </div>

          {/* How it's used */}
          <div className="space-y-4">
            <div className="card border-brand-500/20 bg-brand-500/5">
              <p className="text-xs font-semibold text-brand-400 mb-3">How product config is used</p>
              {[
                { icon: FileText, label: 'Content Generation', desc: 'Product name + features are used as the subject of every blog, doc, and landing page' },
                { icon: Target,   label: 'Audience Targeting', desc: 'Target audience shapes the tone, vocabulary level, and examples used in generated content' },
                { icon: BookOpen, label: 'Knowledge Base RAG', desc: 'Combined with your knowledge base entries to build grounding context for GPT-4o' },
                { icon: RefreshCw,label: 'Auto-Update Campaigns', desc: 'Product name used to scope WordPress post scanning and update relevance checks' },
              ].map(item => (
                <div key={item.label} className="flex items-start gap-3 mb-3">
                  <item.icon size={14} className="text-brand-400 mt-0.5 shrink-0"/>
                  <div>
                    <p className="text-xs font-medium text-slate-200">{item.label}</p>
                    <p className="text-xs text-slate-500">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── WordPress tab ── */}
      {tab === 'wordpress' && (
        <div className="grid grid-cols-2 gap-6">
          <div className="card space-y-4">
            <h2 className="font-semibold text-white flex items-center gap-2">
              <Globe size={16} className="text-emerald-400"/>WordPress Connection
              {wpStatus?.connected && <span className="badge badge-green ml-auto">Connected</span>}
              {wpStatus && !wpStatus.connected && <span className="badge badge-red ml-auto">Disconnected</span>}
            </h2>

            {wpStatus?.connected && (
              <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-3 text-xs">
                <p className="text-emerald-400 font-semibold mb-1 flex items-center gap-1"><CheckCircle size={12}/> Connected</p>
                <p className="text-slate-300">Site: <strong>{wpStatus.site_name}</strong></p>
                <p className="text-slate-300">User: {wpStatus.user}</p>
                <p className="text-slate-300">URL: {wpStatus.site_url}</p>
              </div>
            )}

            <div>
              <label className="label"><Link size={11} className="inline mr-1"/>WordPress URL</label>
              <input className="input" placeholder="http://localhost:8080 or https://yoursite.com" value={wpCreds.wp_url} onChange={e=>setWpCreds(p=>({...p,wp_url:e.target.value}))}/>
            </div>
            <div>
              <label className="label"><User size={11} className="inline mr-1"/>Username</label>
              <input className="input" placeholder="admin" value={wpCreds.wp_username} onChange={e=>setWpCreds(p=>({...p,wp_username:e.target.value}))}/>
            </div>
            <div>
              <label className="label"><Lock size={11} className="inline mr-1"/>Application Password</label>
              <input className="input" type="password" placeholder="xxxx xxxx xxxx xxxx xxxx xxxx" value={wpCreds.wp_app_password} onChange={e=>setWpCreds(p=>({...p,wp_app_password:e.target.value}))}/>
              <p className="text-xs text-slate-500 mt-1">Generate in WP Admin → Users → Profile → Application Passwords</p>
            </div>
            <button onClick={connectWP} disabled={connecting} className="btn-primary w-full justify-center">
              {connecting ? <><RefreshCw size={14} className="animate-spin"/>Connecting…</> : <><Globe size={14}/>Connect WordPress</>}
            </button>
          </div>

          <div className="card border-amber-500/20 bg-amber-500/5 space-y-3">
            <p className="text-xs font-semibold text-amber-400">WordPress Application Password Setup</p>
            {[
              'Go to your WordPress Admin (wp-admin)',
              'Navigate to Users → Your Profile',
              'Scroll to "Application Passwords" section',
              'Type a name (e.g. "SmartWrite AI") and click Add',
              'Copy the generated password (spaces included) into the field on the left',
            ].map((step, i) => (
              <div key={i} className="flex items-start gap-2 text-xs text-slate-400">
                <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center text-[10px] font-bold shrink-0">{i+1}</span>
                {step}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Skill Up tab ── */}
      {tab === 'skillup' && (
        <div className="space-y-6">

          {/* ── SECTION 1: Crawl Entire Website ── */}
          <div className="card border-emerald-500/20 bg-emerald-500/5 space-y-4">
            <div className="flex items-start gap-3">
              <Scan size={22} className="text-emerald-400 shrink-0 mt-0.5"/>
              <div>
                <p className="text-sm font-semibold text-white">Crawl Entire Website — Learn All Blogs & Docs</p>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Enter your company website URL. SmartWrite will discover every blog post and documentation page via the sitemap, then extract writing style and key content from each one automatically.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="label">Company Website URL *</label>
                <input className="input" placeholder="https://yourcompany.com  or  https://yourcompany.com/blog"
                  value={crawlUrl} onChange={e => setCrawlUrl(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && !crawling && crawlSiteHandler()}/>
              </div>
              <div>
                <label className="label">Content Type</label>
                <select className="input" value={crawlType} onChange={e => setCrawlType(e.target.value)}>
                  {SOURCE_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2 flex-1">
                <label className="label mb-0 shrink-0">Max pages:</label>
                <input type="range" min={5} max={60} step={5} value={crawlMax}
                  onChange={e => setCrawlMax(Number(e.target.value))}
                  className="flex-1 accent-emerald-500"/>
                <span className="text-sm font-semibold text-emerald-400 w-8">{crawlMax}</span>
              </div>
              <button onClick={crawlSiteHandler} disabled={crawling || !crawlUrl.trim()}
                className="shrink-0 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-2 transition-colors">
                {crawling
                  ? <><RefreshCw size={15} className="animate-spin"/>Crawling… this takes a minute</>
                  : <><Scan size={15}/>Crawl & Learn All Pages</>}
              </button>
            </div>

            {/* Crawl result summary */}
            {crawlResult && !crawlResult.error && (
              <div className="bg-slate-900/60 rounded-xl border border-slate-700/50 p-4 space-y-3">
                <div className="flex items-center gap-6 text-sm">
                  <div className="text-center">
                    <p className="text-xl font-bold text-white">{crawlResult.discovered}</p>
                    <p className="text-xs text-slate-500">pages found</p>
                  </div>
                  <div className="text-center">
                    <p className="text-xl font-bold text-emerald-400">{crawlResult.stored}</p>
                    <p className="text-xs text-slate-500">learned</p>
                  </div>
                  <div className="text-center">
                    <p className="text-xl font-bold text-slate-400">{crawlResult.skipped}</p>
                    <p className="text-xs text-slate-500">duplicates</p>
                  </div>
                  {crawlResult.failed > 0 && (
                    <div className="text-center">
                      <p className="text-xl font-bold text-red-400">{crawlResult.failed}</p>
                      <p className="text-xs text-slate-500">failed</p>
                    </div>
                  )}
                </div>
                <p className="text-xs text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle size={12}/> {crawlResult.message}
                </p>
                {crawlResult.failed_urls?.length > 0 && (
                  <details className="text-xs text-slate-500">
                    <summary className="cursor-pointer hover:text-slate-300">{crawlResult.failed} pages failed to load</summary>
                    <ul className="mt-1 space-y-0.5 pl-3">
                      {crawlResult.failed_urls.map((f,i) => (
                        <li key={i} className="truncate text-red-400/70">{f.url} — {f.error}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}
            {crawlResult?.error && (
              <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-3 text-xs text-red-300 flex items-start gap-2">
                <AlertCircle size={13} className="shrink-0 mt-0.5"/>{crawlResult.error}
              </div>
            )}
          </div>

          {/* ── SECTION 2: Web Search Fill ── */}
          <div className="card border-blue-500/20 bg-blue-500/5 space-y-4">
            <div className="flex items-start gap-3">
              <Search size={20} className="text-blue-400 shrink-0 mt-0.5"/>
              <div>
                <p className="text-sm font-semibold text-white">Fill Knowledge Gap — Search the Web</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  If your site or WordPress doesn't have enough context, search the web. SmartWrite will fetch top results and extract intelligence automatically.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="label">Search Query *</label>
                <input className="input" placeholder='e.g. "Mozilor product features documentation" or "SaaS onboarding best practices"'
                  value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && !searching && webSearchHandler()}/>
              </div>
              <div>
                <label className="label">Source Type</label>
                <select className="input" value={searchType} onChange={e => setSearchType(e.target.value)}>
                  {SOURCE_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>
            </div>
            <button onClick={webSearchHandler} disabled={searching || !searchQuery.trim()}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-2 transition-colors">
              {searching
                ? <><RefreshCw size={15} className="animate-spin"/>Searching & learning…</>
                : <><Search size={15}/>Search & Learn</>}
            </button>
            {searchResult && !searchResult.error && (
              <div className="bg-slate-900/60 rounded-xl border border-slate-700/50 p-3 flex items-center gap-6 text-sm">
                <div className="text-center"><p className="text-lg font-bold text-white">{searchResult.urls_found}</p><p className="text-xs text-slate-500">found</p></div>
                <div className="text-center"><p className="text-lg font-bold text-blue-400">{searchResult.stored}</p><p className="text-xs text-slate-500">learned</p></div>
                {searchResult.failed > 0 && <div className="text-center"><p className="text-lg font-bold text-red-400">{searchResult.failed}</p><p className="text-xs text-slate-500">failed</p></div>}
                <p className="text-xs text-slate-400 flex-1">{searchResult.message}</p>
              </div>
            )}
            {searchResult?.error && (
              <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">{searchResult.error}</p>
            )}
          </div>

          {/* ── DIVIDER ── */}
          <div className="flex items-center gap-3">
            <div className="flex-1 h-px bg-slate-800"/>
            <span className="text-xs text-slate-600 font-medium">OR ADD A SINGLE URL</span>
            <div className="flex-1 h-px bg-slate-800"/>
          </div>

          {/* ── SECTION 2: Single URL ── */}
          <div className="card space-y-4">
            <h2 className="font-semibold text-white flex items-center gap-2"><PlusCircle size={16} className="text-brand-400"/>Add a Single URL to Learn From</h2>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="label">URL *</label>
                <input className="input" placeholder="https://yourproduct.com or https://competitor.com/about"
                  value={urlInput} onChange={e => setUrlInput(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && !learning && learnUrl()}/>
              </div>
              <div>
                <label className="label">Source Type</label>
                <select className="input" value={urlType} onChange={e => setUrlType(e.target.value)}>
                  {SOURCE_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="label">Label (optional)</label>
              <input className="input" placeholder="e.g. Our homepage, Competitor X pricing, Brand voice guide…"
                value={urlLabel} onChange={e => setUrlLabel(e.target.value)}/>
            </div>
            <button onClick={learnUrl} disabled={learning || !urlInput.trim()} className="btn-primary w-full justify-center py-3">
              {learning
                ? <><RefreshCw size={15} className="animate-spin"/>Fetching page & extracting intelligence with GPT-4o…</>
                : <><Brain size={15}/>Learn from this URL</>}
            </button>
          </div>

          {/* Learned sources list */}
          <div className="card space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-white flex items-center gap-2"><Database size={15} className="text-slate-400"/>Learned Sources
                <span className="badge">{sources.length}</span>
              </h2>
              {sources.length > 0 && (
                <p className="text-xs text-slate-500">All sources are automatically injected into every AI prompt</p>
              )}
            </div>

            {sources.length === 0 ? (
              <div className="flex flex-col items-center py-14 text-center space-y-2">
                <Brain size={32} className="text-slate-700"/>
                <p className="text-slate-400 text-sm">No URLs learned yet</p>
                <p className="text-slate-600 text-xs">Add your product site, competitor pages, or brand guidelines above</p>
              </div>
            ) : (
              <div className="space-y-2">
                {sources.map(src => (
                  <div key={src.id} className="border border-slate-700/50 rounded-xl overflow-hidden">
                    {/* Source header row */}
                    <div className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-slate-800/40 transition-colors"
                      onClick={() => setExpanded(expandedSource === src.id ? null : src.id)}>
                      <div className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${SOURCE_COLOR[src.source_type] || SOURCE_COLOR.product}`}>
                        {SOURCE_TYPES.find(t => t.value === src.source_type)?.label || src.source_type}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-slate-200 truncate">{src.label || src.title || src.url}</p>
                        <p className="text-xs text-slate-500 truncate">{src.url}</p>
                      </div>
                      <p className="text-xs text-slate-600 shrink-0">{new Date(src.created_at).toLocaleDateString()}</p>
                      <div className="flex items-center gap-1 shrink-0">
                        <a href={src.url} target="_blank" rel="noopener noreferrer" onClick={e=>e.stopPropagation()}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-300 hover:bg-slate-700 transition-colors">
                          <ExternalLink size={13}/>
                        </a>
                        <button onClick={e=>{e.stopPropagation();deleteSource(src.id);}}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10 transition-colors">
                          <Trash2 size={13}/>
                        </button>
                      </div>
                    </div>

                    {/* Expanded detail */}
                    {expandedSource === src.id && (
                      <div className="border-t border-slate-700/50 px-4 py-4 bg-slate-900/40 space-y-3">
                        {src.summary && (
                          <div>
                            <p className="text-[10px] text-slate-500 font-semibold uppercase tracking-wide mb-1">Summary</p>
                            <p className="text-xs text-slate-300 leading-relaxed">{src.summary}</p>
                          </div>
                        )}
                        {src.style_notes && (
                          <div>
                            <p className="text-[10px] text-slate-500 font-semibold uppercase tracking-wide mb-1">Writing Style Extracted</p>
                            <p className="text-xs text-slate-300 leading-relaxed">{src.style_notes}</p>
                          </div>
                        )}
                        {src.key_content && (
                          <div>
                            <p className="text-[10px] text-slate-500 font-semibold uppercase tracking-wide mb-1">Key Content / Facts</p>
                            <p className="text-xs text-slate-300 leading-relaxed">{src.key_content}</p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Style Profile tab ── */}
      {tab === 'style' && (
        <div className="grid grid-cols-2 gap-6">
          <div className="card space-y-4">
            <h2 className="font-semibold text-white flex items-center gap-2">
              <Sparkles size={16} className="text-purple-400"/>Extract Writing Style
            </h2>
            <p className="text-sm text-slate-400">SmartWrite fetches your existing WordPress posts and uses GPT-4o to extract your exact writing style. All future generated content will automatically match this style.</p>

            {!wpStatus?.connected && (
              <div className="bg-amber-500/10 border border-amber-500/20 rounded-lg p-3 text-xs text-amber-300 flex items-center gap-2">
                <AlertCircle size={12}/> Connect WordPress first before analyzing style.
              </div>
            )}

            <button onClick={analyzeStyle} disabled={analyzingStyle || !wpStatus?.connected} className="btn-primary w-full justify-center py-3">
              {analyzingStyle
                ? <><RefreshCw size={16} className="animate-spin"/>Fetching posts & analysing with GPT-4o…</>
                : <><Sparkles size={16}/>Analyse WordPress Style</>}
            </button>

            {style && (
              <div className="text-xs text-slate-500 text-center">
                Last analysed: {new Date(style.analyzed_at).toLocaleString()} · {style.posts_analyzed} posts
              </div>
            )}
          </div>

          {/* Style profile display */}
          <div>
            {style?.analyzed_at ? (
              <div className="card space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-white text-sm">Extracted Style Profile</h3>
                  <span className="badge badge-purple">{style.posts_analyzed} posts analysed</span>
                </div>
                {[
                  { label: 'Tone',             value: style.tone },
                  { label: 'Vocabulary',       value: style.vocabulary_level },
                  { label: 'Headings',         value: style.heading_structure },
                  { label: 'Intro Style',      value: style.intro_style },
                  { label: 'Paragraph Length', value: style.paragraph_length },
                  { label: 'CTA Style',        value: style.cta_style },
                  { label: 'Avg Word Count',   value: `${style.avg_word_count} words per post` },
                ].map(item => (
                  <div key={item.label}>
                    <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-0.5">{item.label}</p>
                    <p className="text-sm text-slate-300">{item.value || '—'}</p>
                  </div>
                ))}
                {style.common_phrases?.length > 0 && (
                  <div>
                    <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-1">Common Phrases</p>
                    <div className="flex flex-wrap gap-1">{style.common_phrases.map(p=><span key={p} className="badge badge-purple">{p}</span>)}</div>
                  </div>
                )}
                <div className="bg-purple-500/10 border border-purple-500/20 rounded-lg p-3">
                  <p className="text-xs font-semibold text-purple-400 mb-1">AI Prompt Injection (content_summary)</p>
                  <p className="text-xs text-slate-400 leading-relaxed">{style.content_summary}</p>
                </div>
              </div>
            ) : (
              <div className="card h-full flex flex-col items-center justify-center py-20 text-center space-y-3">
                <Sparkles size={32} className="text-slate-700"/>
                <p className="text-slate-400 text-sm">No style profile yet</p>
                <p className="text-slate-600 text-xs">Connect WordPress and click "Analyse WordPress Style" to get started</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Brand Guidelines tab ── */}
      {tab === 'brand' && (
        <div className="grid grid-cols-2 gap-6">
          {/* Upload card */}
          <div className="card space-y-4">
            <h2 className="font-semibold text-white flex items-center gap-2">
              <ShieldCheck size={16} className="text-emerald-400"/>Brand Guidelines
              {brand?.exists && <span className="badge badge-green ml-auto">Active</span>}
            </h2>
            <p className="text-xs text-slate-500">
              Upload your brand guidelines document (.txt, .docx, .pdf). SmartWrite AI will inject these as a mandatory constraint into every blog, landing page, and content generation prompt.
            </p>

            {/* Drop zone */}
            <label
              htmlFor="brand-upload"
              onDragOver={e => { e.preventDefault(); setBrandDragging(true); }}
              onDragLeave={() => setBrandDragging(false)}
              onDrop={e => {
                e.preventDefault(); setBrandDragging(false);
                const f = e.dataTransfer.files[0];
                if (f) uploadBrandFile(f);
              }}
              className={`flex flex-col items-center justify-center gap-3 border-2 border-dashed rounded-xl p-10 cursor-pointer transition-all ${brandDragging ? 'border-emerald-400 bg-emerald-500/10' : 'border-slate-700 hover:border-emerald-500/50 hover:bg-emerald-500/5'}`}
            >
              <Upload size={28} className={brandDragging ? 'text-emerald-400' : 'text-slate-500'}/>
              <div className="text-center">
                <p className="text-sm font-medium text-slate-300">
                  {brandUploading ? 'Extracting text…' : 'Drop file here or click to browse'}
                </p>
                <p className="text-xs text-slate-500 mt-1">.txt, .docx, .pdf, .md — max 5 MB</p>
              </div>
              <input
                id="brand-upload" type="file" accept=".txt,.docx,.pdf,.md" className="hidden"
                disabled={brandUploading}
                onChange={e => { const f = e.target.files[0]; if (f) uploadBrandFile(f); e.target.value = ''; }}
              />
            </label>

            {brandUploading && (
              <div className="flex items-center gap-2 text-xs text-emerald-400">
                <RefreshCw size={12} className="animate-spin"/> Uploading and extracting text…
              </div>
            )}

            {/* Current guidelines summary */}
            {brand?.exists && (
              <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FileText size={14} className="text-emerald-400"/>
                    <span className="text-sm font-medium text-emerald-300">{brand.filename}</span>
                  </div>
                  <button onClick={clearBrandGuidelines} className="text-slate-500 hover:text-red-400 transition-colors" title="Remove brand guidelines">
                    <Trash2 size={14}/>
                  </button>
                </div>
                <div className="flex gap-3 text-xs text-slate-400">
                  <span>{brand.word_count?.toLocaleString()} words</span>
                  <span>·</span>
                  <span>{brand.char_count?.toLocaleString()} characters</span>
                  <span>·</span>
                  <span>Uploaded {new Date(brand.uploaded_at).toLocaleDateString()}</span>
                </div>
                <div className="mt-2">
                  <p className="text-[10px] text-slate-500 uppercase tracking-wide font-semibold mb-1">Preview</p>
                  <p className="text-xs text-slate-400 leading-relaxed bg-slate-800/50 rounded p-2 max-h-32 overflow-y-auto font-mono whitespace-pre-wrap">{brand.preview}</p>
                </div>
              </div>
            )}
          </div>

          {/* Explanation card */}
          <div className="space-y-4">
            <div className="card border-emerald-500/20 bg-emerald-500/5 space-y-4">
              <p className="text-xs font-semibold text-emerald-400">How brand guidelines are applied</p>
              {[
                { icon: Sparkles, label: 'Every generation prompt', desc: 'Injected as a MANDATORY block before all other context — GPT-4o must follow it in every output' },
                { icon: FileText, label: 'Blogs & landing pages', desc: 'Tone, voice, terminology, forbidden words, formatting rules — all enforced automatically' },
                { icon: Target,   label: 'Content corrections', desc: 'When using AI Correct on a draft, brand guidelines are re-applied to ensure consistency' },
                { icon: BookOpen, label: 'Plan → Article pipeline', desc: 'Research plans and full SEO articles also respect the brand guidelines document' },
              ].map(item => (
                <div key={item.label} className="flex items-start gap-3">
                  <item.icon size={14} className="text-emerald-400 mt-0.5 shrink-0"/>
                  <div>
                    <p className="text-xs font-medium text-slate-200">{item.label}</p>
                    <p className="text-xs text-slate-500">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="card border-slate-700 space-y-2">
              <p className="text-xs font-semibold text-slate-300">What to include in your guidelines</p>
              {['Brand tone & voice (formal, casual, authoritative…)', 'Terminology — preferred terms and words to avoid', 'Formatting rules (oxford comma, sentence case vs title case…)', 'Target audience persona summary', 'USPs to always highlight', 'Competitor names to never mention'].map(item => (
                <div key={item} className="flex items-center gap-2 text-xs text-slate-400">
                  <CheckCircle size={10} className="text-emerald-500 shrink-0"/> {item}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── Landing KB tab ── */}
      {tab === 'landingkb' && (
        <div className="grid grid-cols-2 gap-6">
          <div className="card space-y-4">
            <h2 className="font-semibold text-white flex items-center gap-2">
              <Globe size={16} className="text-emerald-400"/>Landing Page Knowledge Base
            </h2>
            <p className="text-xs text-slate-500">
              Save landing-page design references here. These defaults are reused on every landing page generation.
            </p>

            <div>
              <label className="label">Figma / Design Link</label>
              <input
                className="input"
                placeholder="https://www.figma.com/file/... (optional)"
                value={landingKB.design_reference_url}
                onChange={e => setLandingKB(s => ({ ...s, design_reference_url: e.target.value }))}
              />
            </div>

            <div>
              <label className="label">Primary Colors (Hex)</label>
              <input
                className="input"
                placeholder="#0B5FFF, #111827, #F3F6FF"
                value={(landingKB.primary_colors || []).join(', ')}
                onChange={e => {
                  const colors = e.target.value.split(',').map(c => c.trim()).filter(Boolean);
                  setLandingKB(s => ({ ...s, primary_colors: colors }));
                }}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Secondary Color</label>
                <input
                  className="input"
                  placeholder="#EAF2FF"
                  value={landingKB.secondary_color || ''}
                  onChange={e => setLandingKB(s => ({ ...s, secondary_color: e.target.value }))}
                />
              </div>
              <div>
                <label className="label">CTA Button Color</label>
                <input
                  className="input"
                  placeholder="#0B66E4"
                  value={landingKB.cta_button_color || ''}
                  onChange={e => setLandingKB(s => ({ ...s, cta_button_color: e.target.value }))}
                />
              </div>
            </div>

            <div>
              <label className="label">Landing Design Guidelines</label>
              <textarea
                className="textarea h-24"
                placeholder="Reusable layout/visual rules for all landing pages."
                value={landingKB.raw_text}
                onChange={e => setLandingKB(s => ({ ...s, raw_text: e.target.value }))}
              />
            </div>

            <div className="border-t border-slate-800 pt-3 space-y-3">
              <p className="text-xs font-semibold text-slate-300">Logo</p>
              <div>
                <label className="label">Upload Logo (local file)</label>
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,.gif,.svg"
                  className="input"
                  disabled={logoUploading}
                  onChange={e => { const f = e.target.files?.[0]; if (f) uploadLandingLogo(f); e.target.value=''; }}
                />
                <p className="text-xs text-slate-500 mt-1">Upload from your computer. Stored in Landing KB and reused for generation.</p>
              </div>
              <div>
                <label className="label">Logo Usage Notes</label>
                <textarea
                  className="textarea h-16"
                  placeholder="e.g. Use monochrome white logo on dark backgrounds."
                  value={landingKB.logo_notes}
                  onChange={e => setLandingKB(s => ({ ...s, logo_notes: e.target.value }))}
                />
              </div>
              {landingKB.logo_data_url && (
                <div className="border border-slate-700/50 rounded-lg p-3 bg-slate-800/40">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-medium text-slate-200">
                      {landingKB.logo_asset?.filename || 'Uploaded logo'}
                    </p>
                    <button onClick={removeLandingLogo} className="text-slate-500 hover:text-red-400 transition-colors" title="Remove logo">
                      <Trash2 size={14}/>
                    </button>
                  </div>
                  <img src={landingKB.logo_data_url} alt="Uploaded logo preview" className="max-h-20 object-contain bg-white rounded p-2" />
                  {landingKB.logo_asset?.uploaded_at && (
                    <p className="text-[10px] text-slate-500 mt-2">Uploaded {new Date(landingKB.logo_asset.uploaded_at).toLocaleString()}</p>
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="label">Upload Landing Reference Image</label>
              <input
                type="file"
                accept=".png,.jpg,.jpeg,.webp,.gif"
                className="input"
                disabled={landingUploading}
                onChange={e => { const f = e.target.files?.[0]; if (f) uploadLandingReferenceImage(f); e.target.value=''; }}
              />
              <p className="text-xs text-slate-500 mt-1">
                If Figma is not available, upload a landing screenshot/design. AI will extract reusable style notes.
              </p>
            </div>

            <button onClick={saveLandingKB} disabled={landingSaving} className="btn-primary w-full justify-center">
              {landingSaving ? <><RefreshCw size={14} className="animate-spin"/>Saving…</> : <><Save size={14}/>Save Landing KB</>}
            </button>
          </div>

          <div className="card space-y-3">
            <h3 className="font-semibold text-white text-sm">Reference Images</h3>
            {(landingKB.reference_images || []).length === 0 ? (
              <p className="text-xs text-slate-500">No landing reference images uploaded yet.</p>
            ) : (
              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {(landingKB.reference_images || []).map(img => (
                  <div key={img.id} className="border border-slate-700/50 rounded-lg p-3 bg-slate-800/40">
                    <p className="text-xs font-medium text-slate-200">{img.filename}</p>
                    <p className="text-[10px] text-slate-500 mt-0.5">Uploaded {new Date(img.uploaded_at).toLocaleString()}</p>
                    <p className="text-xs text-slate-400 mt-2 whitespace-pre-wrap">{img.extracted_notes || 'No extracted notes.'}</p>
                    {Array.isArray(img.image_assets) && img.image_assets.length > 0 && (
                      <div className="mt-2">
                        <p className="text-[10px] text-slate-500 uppercase tracking-wide mb-1">Extracted image assets</p>
                        <div className="flex flex-wrap gap-1">
                          {img.image_assets.map((asset, idx) => (
                            <span key={`${img.id}-${idx}`} className="badge badge-green">{asset}</span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
