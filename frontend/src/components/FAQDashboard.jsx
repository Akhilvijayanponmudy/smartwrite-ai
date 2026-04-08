import { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  Trophy, TrendingUp, Eye, ThumbsUp, ThumbsDown,
  Search, Plus, RefreshCw, Sparkles, Trash2, Edit3,
  ChevronUp, ChevronDown, Filter, BarChart3, Star, X, Check,
  Globe, AlertCircle,
} from 'lucide-react';

const API = '/api';

const CATEGORY_COLORS = {
  Account: 'badge-blue',
  Billing: 'badge-green',
  Data: 'badge-purple',
  Team: 'badge-amber',
  Developers: 'badge-red',
  Features: 'badge-blue',
  AI: 'badge-purple',
  General: 'badge-amber',
};

function StatCard({ icon: Icon, label, value, sub, color = 'brand' }) {
  const colors = {
    brand:   'from-brand-500/20 to-brand-500/5 border-brand-500/20 text-brand-400',
    green:   'from-emerald-500/20 to-emerald-500/5 border-emerald-500/20 text-emerald-400',
    purple:  'from-purple-500/20 to-purple-500/5 border-purple-500/20 text-purple-400',
    amber:   'from-amber-500/20 to-amber-500/5 border-amber-500/20 text-amber-400',
  };
  return (
    <div className={`card bg-gradient-to-br ${colors[color]}`}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs text-slate-400 font-medium mb-1">{label}</p>
          <p className="text-2xl font-bold text-white">{value}</p>
          {sub && <p className="text-xs text-slate-500 mt-0.5">{sub}</p>}
        </div>
        <div className={`p-2 rounded-lg bg-current/10`}>
          <Icon size={20} />
        </div>
      </div>
    </div>
  );
}

function RankBadge({ rank }) {
  if (rank === 1) return <span className="text-amber-400 font-bold">🥇</span>;
  if (rank === 2) return <span className="text-slate-400 font-bold">🥈</span>;
  if (rank === 3) return <span className="text-orange-600 font-bold">🥉</span>;
  return <span className="text-slate-600 text-sm font-mono w-6 text-center">#{rank}</span>;
}

export default function FAQDashboard() {
  const [faqs, setFaqs] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [sort, setSort] = useState('score');
  const [categories, setCategories] = useState([]);
  const [expanded, setExpanded] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [aiRefreshing, setAiRefreshing] = useState({});
  const [votedMap, setVotedMap] = useState({});
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [faqRes, statsRes] = await Promise.all([
        axios.get(`${API}/faqs`, { params: { search, category, sort } }),
        axios.get(`${API}/faqs/stats`),
      ]);
      setFaqs(faqRes.data.faqs);
      setCategories(['All', ...faqRes.data.categories]);
      setStats(statsRes.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [search, category, sort]);

  useEffect(() => { load(); }, [load]);

  const handleView = async (id) => {
    setExpanded(prev => prev === id ? null : id);
    if (expanded !== id) {
      await axios.post(`${API}/faqs/${id}/view`).catch(() => {});
      load();
    }
  };

  const handleVote = async (id, vote) => {
    if (votedMap[id]) return;
    await axios.post(`${API}/faqs/${id}/vote`, { vote });
    setVotedMap(p => ({ ...p, [id]: vote }));
    load();
  };

  const handleAIRefresh = async (id) => {
    setAiRefreshing(p => ({ ...p, [id]: true }));
    await axios.post(`${API}/faqs/${id}/ai-refresh`).catch(console.error);
    setAiRefreshing(p => ({ ...p, [id]: false }));
    load();
  };

  const handleDelete = async (id) => {
    if (!confirm('Delete this FAQ?')) return;
    await axios.delete(`${API}/faqs/${id}`);
    load();
  };

  const satisfactionPct = stats ? Math.round(stats.satisfaction_rate) : 0;

  const handleSync = async () => {
    if (!confirm('This will replace all current FAQs with real data read from your WordPress posts. Continue?')) return;
    setSyncing(true); setSyncMsg(null);
    try {
      const { data } = await axios.post(`${API}/wordpress/sync-faqs`);
      setSyncMsg({ type: 'success', text: data.message });
      load();
    } catch (e) {
      setSyncMsg({ type: 'error', text: e.response?.data?.error || 'Sync failed — is WordPress connected?' });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="p-6 space-y-6 animate-slide-up">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Trophy size={24} className="text-amber-400" /> FAQ Ranker
          </h1>
          <p className="text-slate-400 text-sm mt-1">Ranked by views, votes, and engagement score</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={handleSync} disabled={syncing} className="btn-secondary">
            {syncing
              ? <><RefreshCw size={14} className="animate-spin"/>Syncing from WordPress…</>
              : <><Globe size={14}/>Sync from WordPress</>}
          </button>
          <button onClick={() => setShowAddModal(true)} className="btn-primary">
            <Plus size={16} /> Add FAQ
          </button>
        </div>
      </div>

      {/* Sync message */}
      {syncMsg && (
        <div className={`flex items-center gap-2 px-4 py-3 rounded-lg text-sm ${syncMsg.type === 'success' ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-300' : 'bg-red-500/10 border border-red-500/20 text-red-300'}`}>
          {syncMsg.type === 'success' ? <Check size={14}/> : <AlertCircle size={14}/>} {syncMsg.text}
        </div>
      )}

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-4 gap-4">
          <StatCard icon={BarChart3} label="Total FAQs"    value={stats.total_faqs}  sub="in knowledge base" color="brand" />
          <StatCard icon={Eye}       label="Total Views"   value={stats.total_views?.toLocaleString()} sub="across all FAQs" color="purple" />
          <StatCard icon={ThumbsUp}  label="Satisfaction"  value={`${satisfactionPct}%`} sub={`${stats.total_helpful} helpful votes`} color="green" />
          <StatCard icon={Star}      label="Top Score"     value={Math.round(stats.top_score)} sub={stats.top_faq?.question?.slice(0, 25) + '…'} color="amber" />
        </div>
      )}

      {/* Filters */}
      <div className="card flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            className="input pl-9 py-2"
            placeholder="Search questions or answers…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-2">
          <Filter size={14} className="text-slate-500" />
          {categories.map(c => (
            <button
              key={c}
              onClick={() => setCategory(c)}
              className={`text-xs px-3 py-1.5 rounded-full font-medium transition-all ${
                category === c
                  ? 'bg-brand-600 text-white'
                  : 'bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
        <select
          className="input w-36 py-2 text-xs"
          value={sort}
          onChange={e => setSort(e.target.value)}
        >
          <option value="score">By Score</option>
          <option value="views">By Views</option>
          <option value="helpful">By Votes</option>
          <option value="newest">Newest</option>
        </select>
      </div>

      {/* FAQ List */}
      <div className="space-y-2">
        {loading ? (
          Array(6).fill(0).map((_, i) => (
            <div key={i} className="card shimmer h-20" />
          ))
        ) : faqs.length === 0 ? (
          <div className="card text-center py-16 space-y-4">
            <Trophy size={40} className="text-slate-700 mx-auto"/>
            <p className="text-slate-300 font-semibold">No FAQs yet</p>
            <p className="text-slate-500 text-sm max-w-sm mx-auto">Click <strong className="text-slate-300">Sync from WordPress</strong> to automatically extract real FAQs from your WordPress posts using GPT-4o, or add them manually.</p>
            <button onClick={handleSync} disabled={syncing} className="btn-primary mx-auto">
              {syncing ? <><RefreshCw size={14} className="animate-spin"/>Syncing…</> : <><Globe size={14}/>Sync from WordPress</>}
            </button>
          </div>
        ) : (
          faqs.map(faq => (
            <div key={faq.id} className="card hover:border-slate-600 transition-all duration-200">
              {/* Row */}
              <div className="flex items-start gap-4">
                {/* Rank */}
                <div className="shrink-0 mt-1 w-8 flex justify-center">
                  <RankBadge rank={faq.rank} />
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className={CATEGORY_COLORS[faq.category] || 'badge-blue'}>
                      {faq.category}
                    </span>
                    {faq.tags.map(t => (
                      <span key={t} className="text-xs text-slate-600">#{t}</span>
                    ))}
                  </div>
                  <button
                    className="text-left text-sm font-semibold text-slate-100 hover:text-brand-300 transition-colors"
                    onClick={() => handleView(faq.id)}
                  >
                    {faq.question}
                    <span className="ml-2 text-slate-600">
                      {expanded === faq.id ? <ChevronUp size={14} className="inline" /> : <ChevronDown size={14} className="inline" />}
                    </span>
                  </button>

                  {/* Expanded answer */}
                  {expanded === faq.id && (
                    <div className="mt-3 p-3 bg-slate-800/50 rounded-lg border border-slate-700/50 text-sm text-slate-300 animate-slide-up">
                      {faq.answer}
                      <div className="flex items-center gap-2 mt-3 pt-3 border-t border-slate-700">
                        <span className="text-xs text-slate-500">Was this helpful?</span>
                        <button
                          disabled={!!votedMap[faq.id]}
                          onClick={() => handleVote(faq.id, 'helpful')}
                          className={`btn-ghost text-xs ${votedMap[faq.id] === 'helpful' ? 'text-emerald-400' : ''}`}
                        >
                          <ThumbsUp size={12} /> {votedMap[faq.id] === 'helpful' && <Check size={10} />}
                        </button>
                        <button
                          disabled={!!votedMap[faq.id]}
                          onClick={() => handleVote(faq.id, 'not_helpful')}
                          className={`btn-ghost text-xs ${votedMap[faq.id] === 'not_helpful' ? 'text-red-400' : ''}`}
                        >
                          <ThumbsDown size={12} /> {votedMap[faq.id] === 'not_helpful' && <Check size={10} />}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Metrics */}
                <div className="shrink-0 flex items-center gap-4 text-xs text-slate-500">
                  <div className="text-center">
                    <p className="text-slate-300 font-semibold">{faq.view_count.toLocaleString()}</p>
                    <p>views</p>
                  </div>
                  <div className="text-center">
                    <p className="text-emerald-400 font-semibold">{faq.helpful}</p>
                    <p>helpful</p>
                  </div>
                  <div className="text-center">
                    <p className="text-brand-400 font-bold">{Math.round(faq.score)}</p>
                    <p>score</p>
                  </div>
                </div>

                {/* Actions */}
                <div className="shrink-0 flex items-center gap-1">
                  <button
                    onClick={() => handleAIRefresh(faq.id)}
                    disabled={aiRefreshing[faq.id]}
                    className="btn-ghost text-brand-400"
                    title="AI Refresh Answer"
                  >
                    <Sparkles size={14} className={aiRefreshing[faq.id] ? 'animate-pulse-slow' : ''} />
                  </button>
                  <button onClick={() => handleDelete(faq.id)} className="btn-ghost text-red-400" title="Delete">
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Add FAQ Modal */}
      {showAddModal && <AddFAQModal onClose={() => setShowAddModal(false)} onCreated={load} />}
    </div>
  );
}

function AddFAQModal({ onClose, onCreated }) {
  const [form, setForm] = useState({ question: '', answer: '', category: 'General', tags: '' });
  const [aiGenerate, setAiGenerate] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!form.question.trim()) { setError('Question is required'); return; }
    setLoading(true);
    try {
      await axios.post(`${API}/faqs`, {
        ...form,
        tags: form.tags.split(',').map(t => t.trim()).filter(Boolean),
        aiGenerate,
      });
      onCreated();
      onClose();
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to create FAQ');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="card w-full max-w-lg space-y-4 animate-slide-up">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">Add New FAQ</h2>
          <button onClick={onClose} className="btn-ghost"><X size={16} /></button>
        </div>

        {error && <div className="text-xs text-red-400 bg-red-500/10 rounded-lg px-3 py-2">{error}</div>}

        <div>
          <label className="label">Question *</label>
          <input className="input" placeholder="What is…?" value={form.question}
            onChange={e => setForm(p => ({ ...p, question: e.target.value }))} />
        </div>

        <div className="flex items-center gap-2">
          <input type="checkbox" id="ai" checked={aiGenerate} onChange={e => setAiGenerate(e.target.checked)} className="accent-brand-500" />
          <label htmlFor="ai" className="text-sm text-slate-400 flex items-center gap-1">
            <Sparkles size={12} className="text-brand-400" /> Generate answer with AI
          </label>
        </div>

        {!aiGenerate && (
          <div>
            <label className="label">Answer *</label>
            <textarea className="textarea h-24" placeholder="Provide the answer…" value={form.answer}
              onChange={e => setForm(p => ({ ...p, answer: e.target.value }))} />
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Category</label>
            <select className="input" value={form.category} onChange={e => setForm(p => ({ ...p, category: e.target.value }))}>
              {['General', 'Account', 'Billing', 'Team', 'Data', 'Developers', 'Features', 'AI'].map(c => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Tags (comma separated)</label>
            <input className="input" placeholder="tag1, tag2" value={form.tags}
              onChange={e => setForm(p => ({ ...p, tags: e.target.value }))} />
          </div>
        </div>

        <div className="flex gap-3 justify-end">
          <button onClick={onClose} className="btn-secondary">Cancel</button>
          <button onClick={submit} disabled={loading} className="btn-primary">
            {loading ? <RefreshCw size={14} className="animate-spin" /> : <Plus size={14} />}
            {loading ? (aiGenerate ? 'Generating…' : 'Creating…') : 'Create FAQ'}
          </button>
        </div>
      </div>
    </div>
  );
}
