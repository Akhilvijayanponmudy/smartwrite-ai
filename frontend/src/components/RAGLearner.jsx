/**
 * RAGLearner.jsx — RAG Knowledge Learning Center
 *
 * Sections:
 *  1. Status dashboard — learned sources count, KB entries, readiness indicator
 *  2. Initial Setup Banner — guided first-time setup if no sources exist
 *  3. Website Scanner — enter a URL, scan entire site, progress + results
 *  4. Single URL learner — add one URL at a time with type override
 *  5. Source browser — list all learned sources, expand details, delete
 */

import { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  Brain, Globe, Link, Trash2, RefreshCw, CheckCircle,
  AlertCircle, ChevronDown, ChevronUp, Search, X,
  BookOpen, FileText, Code2, Tag, Zap, Plus,
  BarChart2, Database, Cpu, ArrowRight, FolderOpen,
  Info, Package, Users, DollarSign, Star, ExternalLink,
} from 'lucide-react';

const API = '/api';

const SOURCE_TYPE_META = {
  homepage:      { label: 'Homepage',      color: 'bg-brand-500/20 text-brand-300 border-brand-500/30',     icon: Globe    },
  product:       { label: 'Product',       color: 'bg-purple-500/20 text-purple-300 border-purple-500/30',  icon: Package  },
  features:      { label: 'Features',      color: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',        icon: Star     },
  documentation: { label: 'Docs',          color: 'bg-blue-500/20 text-blue-300 border-blue-500/30',        icon: BookOpen },
  blog:          { label: 'Blog',          color: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30', icon: FileText },
  pricing:       { label: 'Pricing',       color: 'bg-amber-500/20 text-amber-300 border-amber-500/30',     icon: DollarSign },
  about:         { label: 'About',         color: 'bg-pink-500/20 text-pink-300 border-pink-500/30',        icon: Users    },
  competitor:    { label: 'Competitor',    color: 'bg-red-500/20 text-red-300 border-red-500/30',           icon: Tag      },
  general:       { label: 'General',       color: 'bg-slate-500/20 text-slate-300 border-slate-500/30',     icon: Link     },
};

const TYPE_OPTIONS = [
  { value: '',              label: 'Auto-detect' },
  { value: 'homepage',     label: 'Homepage / Product Overview' },
  { value: 'documentation',label: 'Documentation / Guide' },
  { value: 'blog',         label: 'Blog / Article' },
  { value: 'features',     label: 'Features / Product Page' },
  { value: 'pricing',      label: 'Pricing Page' },
  { value: 'about',        label: 'About / Company' },
  { value: 'competitor',   label: 'Competitor Research' },
];

export default function RAGLearner() {
  const [status, setStatus]     = useState(null);
  const [sources, setSources]   = useState([]);
  const [totalSources, setTotalSources] = useState(0);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [loadingSources, setLoadingSources] = useState(false);
  const [typeFilter, setTypeFilter] = useState('');
  const [searchQ, setSearchQ]   = useState('');

  const loadStatus = useCallback(async () => {
    try {
      const { data } = await axios.get(`${API}/rag/status`);
      setStatus(data);
    } catch(e) { console.error(e); }
    finally { setLoadingStatus(false); }
  }, []);

  const loadSources = useCallback(async () => {
    setLoadingSources(true);
    try {
      const params = new URLSearchParams({ limit: 100 });
      if (typeFilter) params.set('type', typeFilter);
      if (searchQ)    params.set('search', searchQ);
      const { data } = await axios.get(`${API}/rag/sources?${params}`);
      setSources(data.sources || []);
      setTotalSources(data.total || 0);
    } catch(e) { console.error(e); }
    finally { setLoadingSources(false); }
  }, [typeFilter, searchQ]);

  useEffect(() => { loadStatus(); }, [loadStatus]);
  useEffect(() => { loadSources(); }, [loadSources]);

  const refresh = () => { loadStatus(); loadSources(); };

  return (
    <div className="p-6 space-y-6 animate-slide-up">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Brain size={24} className="text-purple-400"/> RAG Learning Center
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Teach the AI about your product by scanning websites — used in every content generation
          </p>
        </div>
        <button onClick={refresh} className="btn-secondary text-xs">
          <RefreshCw size={13}/> Refresh
        </button>
      </div>

      {/* Status Dashboard */}
      {!loadingStatus && status && (
        <RAGStatusBar status={status} onReset={refresh}/>
      )}

      {/* Initial setup banner (when no sources yet) */}
      {!loadingStatus && status && !status.is_ready && (
        <InitialSetupBanner/>
      )}

      {/* Two-column layout: scanner + source list */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6 items-start">
        {/* Left: input panels */}
        <div className="xl:col-span-2 space-y-5">
          <WebsiteScanner onComplete={refresh}/>
          <SingleURLLearner onComplete={refresh}/>
        </div>

        {/* Right: source browser */}
        <div className="xl:col-span-3">
          <SourceBrowser
            sources={sources}
            total={totalSources}
            loading={loadingSources}
            typeFilter={typeFilter}
            searchQ={searchQ}
            onTypeFilter={setTypeFilter}
            onSearch={setSearchQ}
            onDelete={refresh}
          />
        </div>
      </div>
    </div>
  );
}

// ── Status bar ────────────────────────────────
function RAGStatusBar({ status, onReset }) {
  const [resetting, setResetting] = useState(false);

  async function handleReset() {
    if (!confirm(`Reset ALL RAG data? This removes ${status.total_sources} URL sources and ${status.rag_kb_entries} KB entries and cannot be undone.`)) return;
    setResetting(true);
    try {
      await axios.delete(`${API}/rag/reset`);
      onReset();
    } catch(e) { alert(e.response?.data?.error || 'Reset failed'); }
    finally { setResetting(false); }
  }

  const ready = status.setup_complete;

  return (
    <div className="card space-y-4">
      {/* Readiness indicator */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {ready
            ? <><CheckCircle size={16} className="text-emerald-400"/><span className="text-sm font-semibold text-emerald-300">RAG System Ready</span></>
            : <><AlertCircle size={16} className="text-amber-400"/><span className="text-sm font-semibold text-amber-300">RAG Learning in Progress</span></>
          }
        </div>
        {status.total_sources > 0 && (
          <button onClick={handleReset} disabled={resetting} className="btn-ghost text-red-400 text-xs py-1">
            {resetting ? <RefreshCw size={11} className="animate-spin"/> : <Trash2 size={11}/>} Reset All
          </button>
        )}
      </div>

      {/* Stat grid */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'URL Sources', value: status.total_sources, icon: Globe,    color: 'text-purple-400' },
          { label: 'KB Entries',  value: status.rag_kb_entries, icon: Database, color: 'text-blue-400'   },
          { label: 'Total KB',    value: status.total_kb_entries, icon: Brain,  color: 'text-emerald-400' },
        ].map(s => (
          <div key={s.label} className="bg-slate-800/40 rounded-xl p-3 flex items-center gap-3">
            <s.icon size={20} className={s.color}/>
            <div>
              <p className="text-xl font-bold text-white">{s.value}</p>
              <p className="text-[10px] text-slate-500">{s.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Source breakdown by type */}
      {Object.keys(status.sources_by_type || {}).length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[10px] text-slate-600">Sources:</span>
          {Object.entries(status.sources_by_type).map(([type, count]) => {
            const meta = SOURCE_TYPE_META[type] || SOURCE_TYPE_META.general;
            return (
              <span key={type} className={`badge border text-[10px] ${meta.color}`}>
                <meta.icon size={8} className="inline mr-0.5"/>{meta.label} ({count})
              </span>
            );
          })}
        </div>
      )}

      {/* Product detected */}
      {status.product_name && (
        <div className="bg-purple-500/10 border border-purple-500/20 rounded-lg px-3 py-2 text-xs">
          <span className="text-purple-400 font-semibold">Detected product: </span>
          <span className="text-slate-300">{status.product_name}</span>
          {status.detected_product && (
            <p className="text-slate-500 mt-0.5 text-[10px] line-clamp-2">{status.detected_product}</p>
          )}
        </div>
      )}

      {!ready && (
        <p className="text-[10px] text-slate-600">
          Add at least 3 URL sources and scan your homepage + docs to activate full RAG capabilities.
        </p>
      )}
    </div>
  );
}

// ── Initial setup banner ──────────────────────
function InitialSetupBanner() {
  return (
    <div className="rounded-2xl border border-purple-500/30 bg-gradient-to-br from-purple-500/10 to-brand-500/10 p-6">
      <div className="flex items-start gap-4">
        <div className="w-12 h-12 rounded-xl bg-purple-500/20 flex items-center justify-center shrink-0">
          <Brain size={24} className="text-purple-400"/>
        </div>
        <div className="flex-1 space-y-2">
          <h2 className="text-lg font-bold text-white">Set Up RAG Learning</h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            The AI writes better content when it knows your product. Scan your website and the AI will automatically understand your features, audience, writing style, and documentation — then use that knowledge in every blog post, doc, and landing page it generates.
          </p>
          <div className="flex items-center gap-6 text-xs text-slate-500 pt-1">
            {[
              { icon: Globe,    text: 'Scan entire website' },
              { icon: Database, text: 'Auto-builds Knowledge Base' },
              { icon: Cpu,      text: 'Injected into every AI prompt' },
            ].map(s => (
              <span key={s.text} className="flex items-center gap-1.5">
                <s.icon size={11} className="text-purple-400"/>{s.text}
              </span>
            ))}
          </div>
          <div className="flex items-center gap-2 mt-3 p-3 bg-purple-500/10 rounded-lg border border-purple-500/20">
            <ArrowRight size={14} className="text-purple-400 shrink-0"/>
            <p className="text-xs text-slate-300">
              <strong className="text-purple-300">Quick start:</strong> Enter your product website URL in the Website Scanner below and click "Scan Website". Takes ~2–3 minutes.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Website scanner ───────────────────────────
function WebsiteScanner({ onComplete }) {
  const [url, setUrl]             = useState('');
  const [maxPages, setMaxPages]   = useState(30);
  const [includeBlog, setIncludeBlog]   = useState(true);
  const [includeDocs, setIncludeDocs]   = useState(true);
  const [scanning, setScanning]   = useState(false);
  const [result, setResult]       = useState(null);
  const [error, setError]         = useState('');

  async function scan() {
    if (!url.trim()) return;
    setScanning(true); setResult(null); setError('');
    try {
      const { data } = await axios.post(`${API}/rag/scan-site`, {
        url: url.trim(), maxPages, includeBlog, includeDocs,
      }, { timeout: 300000 }); // 5 min timeout for large sites
      setResult(data); onComplete();
    } catch(e) {
      setError(e.response?.data?.error || 'Scan failed — check the URL and try again');
    } finally { setScanning(false); }
  }

  return (
    <div className="card space-y-4">
      <div className="flex items-center gap-2">
        <div className="w-8 h-8 rounded-lg bg-purple-500/20 flex items-center justify-center">
          <Globe size={16} className="text-purple-400"/>
        </div>
        <div>
          <h2 className="text-sm font-bold text-white">Scan Entire Website</h2>
          <p className="text-[11px] text-slate-500">Crawl homepage, docs, blog, features — build complete product knowledge</p>
        </div>
      </div>

      {/* URL input */}
      <div>
        <label className="label text-xs">Website URL *</label>
        <div className="flex gap-2">
          <input
            className="input flex-1 text-sm"
            placeholder="https://yourproduct.com"
            value={url}
            onChange={e => setUrl(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !scanning && scan()}
            disabled={scanning}
          />
        </div>
      </div>

      {/* Options */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label text-xs">Max pages to scan</label>
          <input type="range" min="5" max="60" step="5" value={maxPages}
            onChange={e => setMaxPages(Number(e.target.value))}
            className="w-full accent-purple-500" disabled={scanning}/>
          <div className="flex justify-between text-[10px] text-slate-600 mt-0.5">
            <span>5</span><span className="text-purple-300 font-bold">{maxPages}</span><span>60</span>
          </div>
        </div>
        <div className="space-y-2 pt-1">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={includeBlog} onChange={e => setIncludeBlog(e.target.checked)} className="accent-purple-500" disabled={scanning}/>
            <span className="text-xs text-slate-400">Include blog posts</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={includeDocs} onChange={e => setIncludeDocs(e.target.checked)} className="accent-purple-500" disabled={scanning}/>
            <span className="text-xs text-slate-400">Include documentation</span>
          </label>
        </div>
      </div>

      {/* Scanning progress note */}
      {scanning && (
        <div className="bg-purple-500/10 border border-purple-500/20 rounded-lg p-3 flex items-start gap-3">
          <RefreshCw size={14} className="text-purple-400 animate-spin shrink-0 mt-0.5"/>
          <div className="text-xs text-slate-400 space-y-0.5">
            <p className="text-purple-300 font-semibold">Scanning in progress…</p>
            <p>Discovering pages → fetching content → extracting knowledge → building KB entries</p>
            <p className="text-slate-600">Large sites may take 2–4 minutes. Please wait.</p>
          </div>
        </div>
      )}

      {/* Result */}
      {result && !scanning && (
        <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-3 space-y-2">
          <p className="text-xs text-emerald-400 font-semibold flex items-center gap-1">
            <CheckCircle size={12}/> Scan complete for {result.base_url}
          </p>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[
              { val: result.discovered, label: 'Discovered' },
              { val: result.learned,    label: 'Learned'    },
              { val: result.kb_entries, label: 'KB Entries' },
            ].map(s => (
              <div key={s.label} className="bg-slate-800/50 rounded-lg py-2">
                <p className="text-lg font-bold text-white">{s.val}</p>
                <p className="text-[10px] text-slate-500">{s.label}</p>
              </div>
            ))}
          </div>
          {result.failed > 0 && (
            <p className="text-[10px] text-slate-500">{result.failed} pages failed to load (skipped)</p>
          )}
        </div>
      )}

      {error && (
        <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-3 text-xs text-red-400">
          {error}
        </div>
      )}

      <button onClick={scan} disabled={scanning || !url.trim()}
        className="btn-primary w-full justify-center bg-purple-600 hover:bg-purple-700 disabled:opacity-50">
        {scanning
          ? <><RefreshCw size={14} className="animate-spin"/> Scanning website…</>
          : <><Globe size={14}/> Scan Website</>
        }
      </button>

      {/* What gets scanned */}
      {!scanning && !result && (
        <div className="text-[10px] text-slate-600 space-y-0.5">
          <p className="font-semibold text-slate-500">What the scanner covers:</p>
          {[
            '✦ Homepage — product identity, tagline, key features',
            '✦ Features pages — individual feature descriptions',
            '✦ Pricing — plan tiers, pricing model',
            '✦ About / Company — brand voice, mission',
            includeDocs ? '✦ Documentation — guides, API reference, tutorials' : null,
            includeBlog ? '✦ Blog posts — writing style, content pillars' : null,
          ].filter(Boolean).map(t => <p key={t}>{t}</p>)}
        </div>
      )}
    </div>
  );
}

// ── Single URL learner ─────────────────────────
function SingleURLLearner({ onComplete }) {
  const [url, setUrl]     = useState('');
  const [label, setLabel] = useState('');
  const [type, setType]   = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult]   = useState(null);
  const [error, setError]     = useState('');

  async function learn() {
    if (!url.trim()) return;
    setLoading(true); setResult(null); setError('');
    try {
      const { data } = await axios.post(`${API}/rag/learn-url`, {
        url: url.trim(), label: label.trim() || undefined, forceType: type || undefined,
      }, { timeout: 60000 });
      setResult(data); setUrl(''); setLabel(''); setType(''); onComplete();
    } catch(e) {
      if (e.response?.status === 409) {
        setError('This URL has already been learned.');
      } else {
        setError(e.response?.data?.error || 'Learning failed');
      }
    } finally { setLoading(false); }
  }

  return (
    <div className="card space-y-3">
      <div className="flex items-center gap-2">
        <div className="w-8 h-8 rounded-lg bg-blue-500/20 flex items-center justify-center">
          <Link size={15} className="text-blue-400"/>
        </div>
        <div>
          <h2 className="text-sm font-bold text-white">Learn from Single URL</h2>
          <p className="text-[11px] text-slate-500">Add a specific page for targeted knowledge extraction</p>
        </div>
      </div>

      <div>
        <label className="label text-xs">URL *</label>
        <input className="input text-sm" placeholder="https://example.com/docs/getting-started"
          value={url} onChange={e => setUrl(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && !loading && learn()}
          disabled={loading}/>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label text-xs">Label (optional)</label>
          <input className="input text-sm" placeholder="e.g. Getting Started Guide"
            value={label} onChange={e => setLabel(e.target.value)} disabled={loading}/>
        </div>
        <div>
          <label className="label text-xs">Type</label>
          <select className="input text-sm" value={type} onChange={e => setType(e.target.value)} disabled={loading}>
            {TYPE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
      </div>

      {result && !loading && (
        <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-2.5 text-xs text-emerald-400">
          <CheckCircle size={11} className="inline mr-1"/>Learned "<strong>{result.source_record?.title}</strong>"
          {result.kb_entries_saved > 0 && <span className="ml-1 text-slate-400">· {result.kb_entries_saved} KB entries added</span>}
        </div>
      )}
      {error && (
        <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-2.5 text-xs text-red-400">{error}</div>
      )}

      <button onClick={learn} disabled={loading || !url.trim()} className="btn-primary w-full justify-center disabled:opacity-50">
        {loading ? <><RefreshCw size={13} className="animate-spin"/> Learning…</> : <><Brain size={13}/> Learn URL</>}
      </button>
    </div>
  );
}

// ── Source browser ────────────────────────────
function SourceBrowser({ sources, total, loading, typeFilter, searchQ, onTypeFilter, onSearch, onDelete }) {
  const [expanded, setExpanded] = useState(null);
  const [deleting, setDeleting] = useState(null);

  async function handleDelete(id) {
    if (!confirm('Delete this source and its associated KB entries?')) return;
    setDeleting(id);
    try {
      await axios.delete(`${API}/rag/sources/${id}`);
      onDelete();
    } catch(e) { alert(e.response?.data?.error || 'Delete failed'); }
    finally { setDeleting(null); }
  }

  const typeOptions = ['', 'homepage', 'product', 'features', 'documentation', 'blog', 'pricing', 'about', 'competitor', 'general'];

  return (
    <div className="card space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-white flex items-center gap-2">
          <FolderOpen size={15} className="text-slate-400"/> Learned Sources
          <span className="text-slate-600 font-normal text-xs">({total})</span>
        </h2>
      </div>

      {/* Filters */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500"/>
          <input className="input pl-7 text-xs" placeholder="Search sources…"
            value={searchQ} onChange={e => onSearch(e.target.value)}/>
        </div>
        <select className="input text-xs w-36" value={typeFilter} onChange={e => onTypeFilter(e.target.value)}>
          <option value="">All types</option>
          {typeOptions.slice(1).map(t => (
            <option key={t} value={t}>{SOURCE_TYPE_META[t]?.label || t}</option>
          ))}
        </select>
      </div>

      {/* Source list */}
      {loading ? (
        <div className="space-y-2">{Array(4).fill(0).map((_,i) => <div key={i} className="h-16 rounded-xl shimmer"/>)}</div>
      ) : sources.length === 0 ? (
        <div className="text-center py-12 text-slate-600">
          <Brain size={32} className="mx-auto mb-3 opacity-30"/>
          <p className="text-sm font-medium">No sources learned yet</p>
          <p className="text-xs mt-1">Use the Website Scanner or add a single URL to get started</p>
        </div>
      ) : (
        <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
          {sources.map(source => {
            const meta    = SOURCE_TYPE_META[source.source_type] || SOURCE_TYPE_META.general;
            const isOpen  = expanded === source.id;
            return (
              <div key={source.id}
                className={`rounded-xl border transition-all ${isOpen ? 'border-slate-600 bg-slate-800/40' : 'border-slate-800 hover:border-slate-700 bg-slate-900/30'}`}>
                {/* Row */}
                <div className="flex items-start gap-2.5 p-3">
                  <div className={`mt-0.5 w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${meta.color.split(' ').slice(0,1).join(' ')}`}>
                    <meta.icon size={12} className={meta.color.split(' ').slice(1,2).join(' ')}/>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span className={`badge border text-[9px] ${meta.color}`}>{meta.label}</span>
                    </div>
                    <p className="text-xs font-semibold text-slate-200 truncate">{source.title || source.url}</p>
                    {source.summary && (
                      <p className="text-[10px] text-slate-500 mt-0.5 line-clamp-1">{source.summary}</p>
                    )}
                    <a href={source.url} target="_blank" rel="noopener noreferrer"
                      className="text-[9px] text-slate-600 hover:text-brand-400 flex items-center gap-0.5 mt-0.5 truncate transition-colors">
                      <ExternalLink size={8}/>{source.url}
                    </a>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button onClick={() => setExpanded(isOpen ? null : source.id)}
                      className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-500 hover:text-slate-200 transition-colors">
                      {isOpen ? <ChevronUp size={12}/> : <ChevronDown size={12}/>}
                    </button>
                    <button onClick={() => handleDelete(source.id)} disabled={deleting === source.id}
                      className="p-1.5 rounded-lg hover:bg-red-500/20 text-slate-600 hover:text-red-400 transition-colors">
                      {deleting === source.id ? <RefreshCw size={11} className="animate-spin"/> : <Trash2 size={11}/>}
                    </button>
                  </div>
                </div>

                {/* Expanded detail */}
                {isOpen && (
                  <div className="px-3 pb-3 space-y-2.5 border-t border-slate-800 pt-2.5">
                    {source.summary && (
                      <div>
                        <p className="text-[9px] font-bold text-slate-600 uppercase tracking-wider mb-1">Summary</p>
                        <p className="text-xs text-slate-300 leading-relaxed">{source.summary}</p>
                      </div>
                    )}
                    {source.key_content && (
                      <div>
                        <p className="text-[9px] font-bold text-slate-600 uppercase tracking-wider mb-1">Key Content</p>
                        <p className="text-xs text-slate-400 leading-relaxed">{source.key_content}</p>
                      </div>
                    )}
                    {source.style_notes && (
                      <div>
                        <p className="text-[9px] font-bold text-slate-600 uppercase tracking-wider mb-1">Style Notes</p>
                        <p className="text-xs text-slate-400 leading-relaxed">{source.style_notes}</p>
                      </div>
                    )}
                    <p className="text-[9px] text-slate-700">Learned {new Date(source.created_at).toLocaleString()}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
