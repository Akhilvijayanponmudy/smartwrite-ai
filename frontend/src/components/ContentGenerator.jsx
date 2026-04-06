import { useState } from 'react';
import axios from 'axios';
import ReactMarkdown from 'react-markdown';
import {
  Sparkles, Copy, Check, RefreshCw, Download,
  FileText, BookOpen, Globe, MessageSquare, ChevronDown, History, Trash2
} from 'lucide-react';

const API = '/api';

const CONTENT_TYPES = [
  { value: 'blog',          label: 'Blog Post',       icon: FileText, color: 'text-blue-400',   desc: 'SEO-optimised article with sections and CTA' },
  { value: 'documentation', label: 'Documentation',   icon: BookOpen, color: 'text-purple-400', desc: 'Technical docs with steps and examples' },
  { value: 'landing_page',  label: 'Landing Page',    icon: Globe,    color: 'text-emerald-400',desc: 'Hero, features, social proof, CTA copy' },
  { value: 'faq_answer',    label: 'FAQ Answer',      icon: MessageSquare, color: 'text-amber-400', desc: 'Concise, accurate support response' },
];

const TONES = ['Professional and approachable', 'Casual and friendly', 'Technical and precise', 'Enthusiastic and inspiring', 'Concise and direct'];

export default function ContentGenerator() {
  const [form, setForm] = useState({
    productName: '', features: '', targetAudience: '',
    contentType: 'blog', tone: TONES[0], keywords: '',
  });
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState([]);
  const [showHistory, setShowHistory] = useState(false);

  const generate = async () => {
    if (!form.productName || !form.features || !form.targetAudience) {
      setError('Please fill in Product Name, Features, and Target Audience.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { data } = await axios.post(`${API}/content/generate`, {
        ...form,
        keywords: form.keywords.split(',').map(k => k.trim()).filter(Boolean),
      });
      setResult(data);
      setHistory(prev => [data, ...prev.slice(0, 9)]);
    } catch (e) {
      setError(e.response?.data?.error || 'Generation failed. Check your API key.');
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(result.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const download = () => {
    if (!result) return;
    const blob = new Blob([result.content], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${result.title.replace(/[^a-z0-9]/gi, '-').toLowerCase()}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectedType = CONTENT_TYPES.find(t => t.value === form.contentType);

  return (
    <div className="p-6 space-y-6 animate-slide-up">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Sparkles size={24} className="text-brand-400" /> AI Content Generator
          </h1>
          <p className="text-slate-400 text-sm mt-1">Context-aware generation using your company knowledge base</p>
        </div>
        <button onClick={() => setShowHistory(!showHistory)} className="btn-secondary">
          <History size={16} /> History ({history.length})
        </button>
      </div>

      <div className="grid grid-cols-5 gap-6">
        {/* Form */}
        <div className="col-span-2 space-y-4">
          <div className="card space-y-4">
            {/* Content Type Selector */}
            <div>
              <label className="label">Content Type</label>
              <div className="grid grid-cols-2 gap-2">
                {CONTENT_TYPES.map(t => (
                  <button
                    key={t.value}
                    onClick={() => setForm(p => ({ ...p, contentType: t.value }))}
                    className={`p-3 rounded-lg border text-left transition-all ${
                      form.contentType === t.value
                        ? 'border-brand-500 bg-brand-500/10'
                        : 'border-slate-700 bg-slate-800/50 hover:border-slate-600'
                    }`}
                  >
                    <t.icon size={16} className={`mb-1 ${t.color}`} />
                    <p className="text-xs font-semibold text-slate-200">{t.label}</p>
                    <p className="text-[10px] text-slate-500 mt-0.5 leading-tight">{t.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="label">Product / Feature Name *</label>
              <input className="input" placeholder="e.g. SmartWrite AI"
                value={form.productName} onChange={e => setForm(p => ({ ...p, productName: e.target.value }))} />
            </div>

            <div>
              <label className="label">Key Features *</label>
              <textarea className="textarea h-24" placeholder="List the features or capabilities to highlight…"
                value={form.features} onChange={e => setForm(p => ({ ...p, features: e.target.value }))} />
            </div>

            <div>
              <label className="label">Target Audience *</label>
              <input className="input" placeholder="e.g. Content managers at SaaS companies"
                value={form.targetAudience} onChange={e => setForm(p => ({ ...p, targetAudience: e.target.value }))} />
            </div>

            <div>
              <label className="label">Tone</label>
              <select className="input" value={form.tone} onChange={e => setForm(p => ({ ...p, tone: e.target.value }))}>
                {TONES.map(t => <option key={t}>{t}</option>)}
              </select>
            </div>

            <div>
              <label className="label">SEO Keywords (optional, comma-separated)</label>
              <input className="input" placeholder="content automation, AI writing, RAG…"
                value={form.keywords} onChange={e => setForm(p => ({ ...p, keywords: e.target.value }))} />
            </div>

            {error && <div className="text-xs text-red-400 bg-red-500/10 rounded-lg px-3 py-2">{error}</div>}

            <button onClick={generate} disabled={loading} className="btn-primary w-full justify-center py-3">
              {loading
                ? <><RefreshCw size={16} className="animate-spin" /> Generating with GPT-4o…</>
                : <><Sparkles size={16} /> Generate {selectedType?.label}</>
              }
            </button>
          </div>

          {/* RAG Notice */}
          <div className="card border-brand-500/20 bg-brand-500/5">
            <p className="text-xs font-semibold text-brand-400 mb-1 flex items-center gap-1">
              <Sparkles size={11} /> RAG-Powered Generation
            </p>
            <p className="text-xs text-slate-400">
              Your company knowledge base (product info, brand voice, pricing) is automatically injected as context to ensure accurate, on-brand output.
            </p>
          </div>
        </div>

        {/* Result */}
        <div className="col-span-3">
          {result ? (
            <div className="card space-y-4 h-full">
              {/* Output toolbar */}
              <div className="flex items-center justify-between border-b border-slate-700 pb-3">
                <div>
                  <p className="font-semibold text-white text-sm">{result.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{selectedType?.label} · Generated just now</p>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={copy} className="btn-secondary">
                    {copied ? <><Check size={14} className="text-emerald-400" /> Copied</> : <><Copy size={14} /> Copy</>}
                  </button>
                  <button onClick={download} className="btn-secondary">
                    <Download size={14} /> .md
                  </button>
                  <button onClick={generate} disabled={loading} className="btn-ghost">
                    <RefreshCw size={14} /> Regenerate
                  </button>
                </div>
              </div>

              {/* Rendered markdown */}
              <div className="prose-dark overflow-y-auto max-h-[68vh] pr-1">
                <ReactMarkdown>{result.content}</ReactMarkdown>
              </div>
            </div>
          ) : (
            <div className="card h-full flex flex-col items-center justify-center text-center py-20 space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-slate-800 flex items-center justify-center">
                <selectedType.icon size={28} className={selectedType.color} />
              </div>
              <div>
                <p className="text-slate-300 font-medium">Ready to generate</p>
                <p className="text-slate-500 text-sm mt-1">Fill in the form and click Generate</p>
              </div>
              <div className="flex flex-wrap gap-2 justify-center max-w-xs">
                {['Blog Post', 'Docs', 'Landing Page', 'FAQ Answer'].map(l => (
                  <span key={l} className="badge badge-blue">{l}</span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* History panel */}
      {showHistory && history.length > 0 && (
        <div className="card space-y-2">
          <h3 className="text-sm font-semibold text-white">Recent Generations</h3>
          {history.map((item, i) => (
            <button
              key={i}
              onClick={() => setResult(item)}
              className="w-full flex items-center gap-3 p-3 rounded-lg bg-slate-800 hover:bg-slate-700 transition-all text-left"
            >
              <FileText size={14} className="text-slate-500 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-slate-200 truncate">{item.title}</p>
                <p className="text-xs text-slate-500">{item.content_type}</p>
              </div>
              <ChevronDown size={12} className="text-slate-600 -rotate-90" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
