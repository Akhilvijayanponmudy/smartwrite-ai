import { useState, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import ReactMarkdown from 'react-markdown';
import {
  RefreshCw, Plus, CheckCircle, XCircle, Globe, AlertCircle,
  ChevronDown, ChevronUp, Zap, Clock, BarChart3, X,
  FileText, ArrowRight, CheckSquare, AlertTriangle
} from 'lucide-react';

const API = '/api';

const CAMPAIGN_STATUS = {
  scanning:       { label: 'Scanning…',      color: 'badge-amber',  pulse: true  },
  pending_review: { label: 'Pending Review', color: 'badge-blue',   pulse: false },
  completed:      { label: 'Completed',      color: 'badge-green',  pulse: false },
  error:          { label: 'Error',          color: 'badge-red',    pulse: false },
};

const POST_STATUS = {
  pending:   { label: 'Pending',   dot: 'bg-amber-400'   },
  approved:  { label: 'Approved',  dot: 'bg-emerald-400' },
  rejected:  { label: 'Rejected',  dot: 'bg-red-400'     },
  published: { label: 'Published', dot: 'bg-blue-400'    },
};

export default function UpdateCampaigns() {
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading]     = useState(true);
  const [selected, setSelected]   = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const pollRef = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await axios.get(`${API}/updates`);
      setCampaigns(data.campaigns);
    } catch(e) { console.error(e); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    load();
    // Poll every 3s while any campaign is scanning
    pollRef.current = setInterval(() => {
      setCampaigns(prev => {
        if (prev.some(c => c.status === 'scanning')) { load(); }
        return prev;
      });
    }, 3000);
    return () => clearInterval(pollRef.current);
  }, [load]);

  // Refresh selected campaign
  const refreshSelected = useCallback(async (id) => {
    try {
      const { data } = await axios.get(`${API}/updates/${id}`);
      setSelected(data);
    } catch(e) { console.error(e); }
  }, []);

  const handleApproveAll = async (id) => {
    if (!confirm('Approve and publish ALL pending post updates to WordPress?')) return;
    await axios.post(`${API}/updates/${id}/approve-all`).catch(console.error);
    load(); refreshSelected(id);
  };

  return (
    <div className="p-6 space-y-6 animate-slide-up">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <RefreshCw size={24} className="text-blue-400" /> Auto-Update Campaigns
          </h1>
          <p className="text-slate-400 text-sm mt-1">Describe a feature change → AI scans all WP posts → Admin approves → Auto-publish</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="btn-primary">
          <Plus size={16}/> New Campaign
        </button>
      </div>

      {/* How it works */}
      <div className="card bg-blue-500/5 border-blue-500/20">
        <p className="text-xs font-semibold text-blue-400 mb-2 flex items-center gap-1"><Zap size={11}/> Auto-Update Flow</p>
        <div className="flex items-center gap-2 text-xs text-slate-400 flex-wrap">
          {['Describe feature change','AI scans ALL WP posts','Detects affected posts','Generates rewrites','Admin reviews','Publish to WordPress'].map((s,i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="bg-slate-800 px-2 py-1 rounded text-slate-300">{s}</span>
              {i<5 && <ArrowRight size={10} className="text-slate-600 shrink-0"/>}
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4">
        {/* Campaign list */}
        <div className="col-span-1 space-y-3">
          <h2 className="text-sm font-semibold text-slate-300">Campaigns</h2>
          {loading ? (
            Array(3).fill(0).map((_,i)=><div key={i} className="card shimmer h-20"/>)
          ) : campaigns.length === 0 ? (
            <div className="card text-center py-10 text-slate-500 text-sm">
              No campaigns yet.<br/>Create one to get started.
            </div>
          ) : (
            campaigns.map(c => {
              const sm = CAMPAIGN_STATUS[c.status] || CAMPAIGN_STATUS.pending_review;
              return (
                <button key={c.id} onClick={() => refreshSelected(c.id)}
                  className={`w-full card text-left hover:border-slate-600 transition-all ${selected?.id===c.id ? 'border-brand-500 bg-brand-500/5' : ''}`}>
                  <div className="flex items-center justify-between mb-2">
                    <span className={`badge ${sm.color} ${sm.pulse ? 'animate-pulse' : ''}`}>
                      {c.status === 'scanning' && <RefreshCw size={9} className="animate-spin mr-1"/>}
                      {sm.label}
                    </span>
                    <span className="text-xs text-slate-500">{new Date(c.created_at).toLocaleDateString()}</span>
                  </div>
                  <p className="text-sm font-semibold text-slate-200 truncate">{c.title}</p>
                  <div className="flex gap-3 mt-2 text-xs text-slate-500">
                    <span>{c.total_posts || 0} posts scanned</span>
                    <span className="text-amber-400">{c.affected_count || 0} affected</span>
                    {c.published_count > 0 && <span className="text-emerald-400">{c.published_count} published</span>}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Campaign detail */}
        <div className="col-span-2">
          {selected ? (
            <CampaignDetail
              campaign={selected}
              onRefresh={() => refreshSelected(selected.id)}
              onApproveAll={() => handleApproveAll(selected.id)}
            />
          ) : (
            <div className="card h-full flex flex-col items-center justify-center py-20 text-center space-y-3">
              <RefreshCw size={32} className="text-slate-700"/>
              <p className="text-slate-400 text-sm font-medium">Select a campaign to review</p>
              <p className="text-slate-600 text-xs max-w-xs">Or create a new one to start scanning your WordPress posts for outdated content</p>
            </div>
          )}
        </div>
      </div>

      {showCreate && <CreateCampaignModal onClose={() => setShowCreate(false)} onCreated={() => { load(); setShowCreate(false); }} />}
    </div>
  );
}

// ── Campaign detail ───────────────────────────
function CampaignDetail({ campaign, onRefresh, onApproveAll }) {
  const [expanded, setExpanded] = useState(null);
  const [actionLoading, setActionLoading] = useState({});
  const [postTab, setPostTab] = useState({});

  const handlePostAction = async (idx, action) => {
    setActionLoading(p => ({ ...p, [idx+action]: true }));
    try {
      await axios.post(`${API}/updates/${campaign.id}/posts/${idx}/${action}`);
      onRefresh();
    } catch(e) { alert(e.response?.data?.error || `${action} failed`); }
    finally { setActionLoading(p => ({ ...p, [idx+action]: false })); }
  };

  const pending   = campaign.affected_posts?.filter(p => p.status === 'pending').length  || 0;
  const published = campaign.affected_posts?.filter(p => p.status === 'published').length || 0;
  const sm        = CAMPAIGN_STATUS[campaign.status] || CAMPAIGN_STATUS.pending_review;

  return (
    <div className="card space-y-4">
      {/* Campaign header */}
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className={`badge ${sm.color} ${sm.pulse ? 'animate-pulse' : ''}`}>
              {campaign.status === 'scanning' && <RefreshCw size={9} className="animate-spin mr-1"/>}
              {sm.label}
            </span>
            {campaign.status === 'scanning' && (
              <button onClick={onRefresh} className="btn-ghost text-xs py-0.5"><RefreshCw size={11}/> Refresh</button>
            )}
          </div>
          <h2 className="font-bold text-white">{campaign.title}</h2>
          <div className="flex gap-4 text-xs text-slate-500 mt-1">
            <span>{campaign.total_posts || 0} total posts scanned</span>
            <span className="text-amber-400">{campaign.affected_posts?.length || 0} affected</span>
            <span className="text-emerald-400">{published} published</span>
          </div>
        </div>
        {pending > 0 && campaign.status === 'pending_review' && (
          <button onClick={onApproveAll} className="btn-primary bg-emerald-600 hover:bg-emerald-700 shrink-0">
            <CheckSquare size={14}/> Approve & Publish All ({pending})
          </button>
        )}
      </div>

      {/* Feature changes */}
      <div className="bg-slate-800/50 rounded-lg p-3">
        <p className="text-xs text-slate-500 font-semibold uppercase mb-1">Feature Changes</p>
        <p className="text-sm text-slate-300 whitespace-pre-line">{campaign.feature_changes}</p>
      </div>

      {/* Scanning progress */}
      {campaign.status === 'scanning' && (
        <div className="flex items-center gap-3 bg-amber-500/10 border border-amber-500/20 rounded-lg p-3">
          <RefreshCw size={16} className="text-amber-400 animate-spin shrink-0"/>
          <div>
            <p className="text-sm font-medium text-amber-300">Scanning WordPress posts…</p>
            <p className="text-xs text-slate-400 mt-0.5">AI is checking each post for outdated content. This may take 1-3 minutes.</p>
          </div>
        </div>
      )}

      {/* No affected posts */}
      {campaign.status !== 'scanning' && campaign.affected_posts?.length === 0 && (
        <div className="text-center py-8 text-slate-500 text-sm">
          <CheckCircle size={24} className="mx-auto mb-2 text-emerald-600"/>
          No posts needed updating — all content is up to date!
        </div>
      )}

      {/* Affected posts list */}
      {campaign.affected_posts?.length > 0 && (
        <div className="space-y-2 overflow-y-auto max-h-[48vh] pr-1">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Affected Posts ({campaign.affected_posts.length})</p>
          {campaign.affected_posts.map((post, idx) => {
            const ps     = POST_STATUS[post.status] || POST_STATUS.pending;
            const isOpen = expanded === idx;
            const tab    = postTab[idx] || 'updated';
            return (
              <div key={idx} className="border border-slate-700 rounded-lg overflow-hidden">
                {/* Post header row */}
                <div className="flex items-center gap-3 p-3 bg-slate-800/50 cursor-pointer hover:bg-slate-800" onClick={() => setExpanded(isOpen ? null : idx)}>
                  <span className={`w-2 h-2 rounded-full ${ps.dot} shrink-0`}/>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-200 truncate">{post.wp_post_title}</p>
                    <p className="text-xs text-slate-500 truncate">{post.check_reason}</p>
                  </div>
                  <span className={`badge text-xs ${post.status==='published' ? 'badge-blue' : post.status==='approved' ? 'badge-green' : post.status==='rejected' ? 'badge-red' : 'badge-amber'}`}>{ps.label}</span>
                  {isOpen ? <ChevronUp size={14} className="text-slate-500 shrink-0"/> : <ChevronDown size={14} className="text-slate-500 shrink-0"/>}
                </div>

                {/* Expanded detail */}
                {isOpen && (
                  <div className="p-3 space-y-3 border-t border-slate-700">
                    {/* Changes summary */}
                    {post.changes_summary && (
                      <div className="bg-emerald-500/10 border border-emerald-500/20 rounded p-2 text-xs text-emerald-300">
                        <strong>Changes:</strong> {post.changes_summary}
                      </div>
                    )}
                    {/* Outdated sections */}
                    {post.outdated_sections?.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {post.outdated_sections.map((s,i) => (
                          <span key={i} className="badge badge-amber text-xs"><AlertTriangle size={9}/> {s}</span>
                        ))}
                      </div>
                    )}

                    {/* Content tabs */}
                    <div className="flex gap-1 mb-2">
                      {['updated','original'].map(t => (
                        <button key={t} onClick={() => setPostTab(p=>({...p,[idx]:t}))}
                          className={`text-xs px-2 py-1 rounded ${tab===t ? 'bg-brand-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}>
                          {t === 'updated' ? 'Updated' : 'Original'}
                        </button>
                      ))}
                    </div>
                    <div className="max-h-48 overflow-y-auto bg-slate-900 rounded p-3 text-xs text-slate-300 leading-relaxed font-mono whitespace-pre-wrap">
                      {tab === 'updated' ? post.updated_content : post.original_content}
                    </div>

                    {/* Actions */}
                    <div className="flex gap-2">
                      {post.status === 'pending' && (
                        <>
                          <button onClick={() => handlePostAction(idx,'approve')} disabled={actionLoading[idx+'approve']} className="btn-primary flex-1 justify-center py-1.5 text-xs">
                            {actionLoading[idx+'approve'] ? <RefreshCw size={11} className="animate-spin"/> : <CheckCircle size={11}/>} Approve
                          </button>
                          <button onClick={() => handlePostAction(idx,'reject')} className="btn-secondary flex-1 justify-center py-1.5 text-xs">
                            <XCircle size={11}/> Reject
                          </button>
                        </>
                      )}
                      {post.status === 'approved' && (
                        <button onClick={() => handlePostAction(idx,'publish')} disabled={actionLoading[idx+'publish']} className="btn-primary flex-1 justify-center py-1.5 text-xs bg-emerald-600 hover:bg-emerald-700">
                          {actionLoading[idx+'publish'] ? <RefreshCw size={11} className="animate-spin"/> : <Globe size={11}/>} Publish to WordPress
                        </button>
                      )}
                      {post.status === 'published' && post.wp_post_url && (
                        <a href={post.wp_post_url} target="_blank" rel="noopener noreferrer" className="btn-secondary flex-1 justify-center py-1.5 text-xs">
                          <Globe size={11}/> View on WordPress
                        </a>
                      )}
                    </div>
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

// ── Create campaign modal ─────────────────────
function CreateCampaignModal({ onClose, onCreated }) {
  const [title, setTitle]     = useState('');
  const [changes, setChanges] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');

  async function create() {
    if (!changes.trim()) { setError('Feature changes description is required'); return; }
    setLoading(true); setError('');
    try {
      await axios.post(`${API}/updates`, {
        feature_changes: changes,
        title: title || `Update campaign — ${new Date().toLocaleDateString()}`,
      });
      onCreated();
    } catch(e) { setError(e.response?.data?.error || 'Failed to create campaign'); }
    finally { setLoading(false); }
  }

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="card w-full max-w-lg space-y-4 animate-slide-up">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-white text-lg flex items-center gap-2"><RefreshCw size={18} className="text-blue-400"/> New Update Campaign</h2>
          <button onClick={onClose} className="btn-ghost"><X size={16}/></button>
        </div>
        {error && <div className="text-xs text-red-400 bg-red-500/10 px-3 py-2 rounded-lg">{error}</div>}
        <div>
          <label className="label">Campaign Title (optional)</label>
          <input className="input" placeholder="e.g. Q2 Feature Update" value={title} onChange={e=>setTitle(e.target.value)}/>
        </div>
        <div>
          <label className="label">Feature Changes Description *</label>
          <textarea className="textarea h-36" placeholder={"Describe exactly what changed:\n\n1. Max file upload size increased from 10MB to 25MB\n2. New pricing: Starter $29/mo, Pro $79/mo\n3. Added Notion and Zapier integrations\n4. CSV export now supports custom date ranges"} value={changes} onChange={e=>setChanges(e.target.value)}/>
          <p className="text-xs text-slate-500 mt-1">Be specific — the more detail you provide, the more accurately AI will detect and rewrite affected posts.</p>
        </div>
        <div className="bg-blue-500/10 border border-blue-500/20 rounded-lg p-3 text-xs text-slate-400 flex items-start gap-2">
          <Zap size={11} className="text-blue-400 mt-0.5 shrink-0"/>
          After creation, SmartWrite will fetch ALL published WordPress posts, check each one for outdated content using AI, then queue detected posts for your review.
        </div>
        <div className="flex gap-3">
          <button onClick={onClose} className="btn-secondary flex-1 justify-center">Cancel</button>
          <button onClick={create} disabled={loading} className="btn-primary flex-1 justify-center">
            {loading ? <><RefreshCw size={14} className="animate-spin"/>Creating…</> : <><Zap size={14}/>Start Campaign</>}
          </button>
        </div>
      </div>
    </div>
  );
}
