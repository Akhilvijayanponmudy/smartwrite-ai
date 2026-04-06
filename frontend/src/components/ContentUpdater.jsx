import { useState } from 'react';
import axios from 'axios';
import ReactMarkdown from 'react-markdown';
import {
  RefreshCw, AlertCircle, CheckCircle, Copy, Check,
  Download, ChevronRight, Zap, ArrowRight, FileEdit
} from 'lucide-react';

const API = '/api';

const DEMO_CONTENT = `# SmartWrite AI — Getting Started

## Overview
SmartWrite helps teams generate product blogs and documentation.

## Uploading Files
You can upload PDF and DOCX files. Maximum size is 10MB.

## Pricing
We offer a single plan at $49/month with up to 3 users.

## Integrations
Currently we support Slack notifications only.
`;

const DEMO_CHANGES = `1. Max file size increased from 10MB to 25MB
2. New file formats: CSV and HTML are now supported
3. Pricing updated: Starter $29/mo (1 user), Pro $79/mo (5 users), Enterprise custom
4. New integrations: Notion, Zapier, and GitHub webhooks added
`;

export default function ContentUpdater() {
  const [existingContent, setExistingContent] = useState('');
  const [featureChanges, setFeatureChanges] = useState('');
  const [productName, setProductName] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState('preview'); // 'preview' | 'diff'

  const loadDemo = () => {
    setExistingContent(DEMO_CONTENT);
    setFeatureChanges(DEMO_CHANGES);
    setProductName('SmartWrite AI');
  };

  const update = async () => {
    if (!existingContent.trim() || !featureChanges.trim()) {
      setError('Existing content and feature changes are required.');
      return;
    }
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const { data } = await axios.post(`${API}/content/update`, {
        existingContent, featureChanges, productName,
      });
      setResult(data);
    } catch (e) {
      setError(e.response?.data?.error || 'Update failed. Check your API key.');
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(result.updated_content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const download = () => {
    if (!result) return;
    const blob = new Blob([result.updated_content], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'updated-content.md'; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-6 space-y-6 animate-slide-up">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <RefreshCw size={24} className="text-emerald-400" /> Content Auto-Update
          </h1>
          <p className="text-slate-400 text-sm mt-1">AI detects outdated sections and rewrites them with your new features</p>
        </div>
        <button onClick={loadDemo} className="btn-secondary">
          <Zap size={16} className="text-amber-400" /> Load Demo
        </button>
      </div>

      {/* How it works */}
      <div className="card bg-emerald-500/5 border-emerald-500/20">
        <p className="text-xs font-semibold text-emerald-400 mb-2">How Auto-Update Works</p>
        <div className="flex items-center gap-2 text-xs text-slate-400 flex-wrap">
          {['Paste existing content', 'Describe feature changes', 'AI identifies outdated sections', 'Rewrites with new info', 'Review & publish'].map((step, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="bg-slate-800 px-2 py-1 rounded text-slate-300">{step}</span>
              {i < 4 && <ArrowRight size={12} className="text-slate-600 shrink-0" />}
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-6">
        {/* Left: Inputs */}
        <div className="space-y-4">
          <div>
            <label className="label">Product Name (optional)</label>
            <input className="input" placeholder="e.g. SmartWrite AI" value={productName}
              onChange={e => setProductName(e.target.value)} />
          </div>

          <div>
            <label className="label">Existing Content (Markdown or plain text) *</label>
            <textarea className="textarea h-52 font-mono text-xs" placeholder="Paste your current blog post, docs, or landing page here…"
              value={existingContent} onChange={e => setExistingContent(e.target.value)} />
          </div>

          <div>
            <label className="label">Feature Changes / What's New *</label>
            <textarea className="textarea h-36" placeholder="Describe what has changed:&#10;1. File size limit increased from 10MB to 25MB&#10;2. New pricing plan added…"
              value={featureChanges} onChange={e => setFeatureChanges(e.target.value)} />
            <p className="text-xs text-slate-500 mt-1">Tip: Be specific. The more detail, the more accurate the update.</p>
          </div>

          {error && <div className="text-xs text-red-400 bg-red-500/10 rounded-lg px-3 py-2">{error}</div>}

          <button onClick={update} disabled={loading} className="btn-primary w-full justify-center py-3">
            {loading
              ? <><RefreshCw size={16} className="animate-spin" /> Analysing & Rewriting…</>
              : <><FileEdit size={16} /> Auto-Update Content</>
            }
          </button>
        </div>

        {/* Right: Result */}
        <div>
          {loading && (
            <div className="card h-full flex flex-col items-center justify-center text-center space-y-4">
              <div className="w-14 h-14 rounded-full border-4 border-brand-500/30 border-t-brand-500 animate-spin" />
              <p className="text-slate-300 font-medium">AI is analysing your content…</p>
              <p className="text-slate-500 text-sm">Detecting outdated sections and rewriting</p>
            </div>
          )}

          {!loading && result && (
            <div className="card space-y-4 h-full">
              {/* Summary banner */}
              <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-3">
                <p className="text-xs font-semibold text-emerald-400 mb-1 flex items-center gap-1">
                  <CheckCircle size={13} /> Update Summary
                </p>
                <p className="text-xs text-slate-300">{result.changes_summary}</p>
              </div>

              {/* Outdated sections */}
              {result.outdated_sections?.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-amber-400 mb-2 flex items-center gap-1">
                    <AlertCircle size={13} /> Outdated sections detected ({result.outdated_sections.length})
                  </p>
                  <div className="space-y-1">
                    {result.outdated_sections.map((s, i) => (
                      <div key={i} className="text-xs bg-amber-500/10 border border-amber-500/20 rounded px-3 py-1.5 text-amber-300 flex items-center gap-2">
                        <ChevronRight size={11} /> {s}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Tabs */}
              <div className="flex gap-2 border-b border-slate-700 pb-3">
                {['preview', 'raw'].map(t => (
                  <button key={t} onClick={() => setTab(t)}
                    className={`text-xs px-3 py-1.5 rounded font-medium ${tab === t ? 'bg-brand-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}>
                    {t === 'preview' ? 'Rendered Preview' : 'Raw Markdown'}
                  </button>
                ))}
                <div className="ml-auto flex gap-2">
                  <button onClick={copy} className="btn-secondary text-xs py-1">
                    {copied ? <><Check size={12} className="text-emerald-400" /> Copied</> : <><Copy size={12} /> Copy</>}
                  </button>
                  <button onClick={download} className="btn-secondary text-xs py-1">
                    <Download size={12} /> .md
                  </button>
                </div>
              </div>

              <div className="overflow-y-auto max-h-[48vh] pr-1">
                {tab === 'preview'
                  ? <div className="prose-dark"><ReactMarkdown>{result.updated_content}</ReactMarkdown></div>
                  : <pre className="text-xs font-mono text-slate-300 whitespace-pre-wrap">{result.updated_content}</pre>
                }
              </div>
            </div>
          )}

          {!loading && !result && (
            <div className="card h-full flex flex-col items-center justify-center text-center py-20 space-y-3">
              <div className="w-16 h-16 rounded-2xl bg-slate-800 flex items-center justify-center">
                <RefreshCw size={28} className="text-emerald-400" />
              </div>
              <p className="text-slate-300 font-medium">Your updated content appears here</p>
              <p className="text-slate-500 text-sm max-w-xs">Paste existing content, describe the changes, and let AI do the rest</p>
              <button onClick={loadDemo} className="btn-secondary mt-2">
                <Zap size={14} className="text-amber-400" /> Try a demo
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
