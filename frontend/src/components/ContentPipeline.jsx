import { useState, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import { useWriter } from '../context/WriterContext.jsx';
import ReactMarkdown from 'react-markdown';
import {
  GitBranch, CheckCircle, XCircle, Globe,
  Trash2, RefreshCw, Sparkles, Edit3, Save, X,
  ChevronRight, Copy, Check,
  FileText, BookOpen, Target, MessageSquare, Image,
  Wand2, PlusSquare, ShieldCheck, ArrowLeftCircle,
  MessageCircle, Send, CheckCheck, RotateCcw, ChevronDown,
  AlignLeft, Eye, Code2, Tag, FolderOpen, Plus,
} from 'lucide-react';

const API = '/api';

// ── Status meta (2-layer pipeline) ─────────────
const STATUS_META = {
  pending_review: { label: 'Pending Review', color: 'bg-amber-500/20 text-amber-300 border-amber-500/30',    dot: 'bg-amber-400',   step: 1 },
  verified:       { label: 'Verified',        color: 'bg-teal-500/20 text-teal-300 border-teal-500/30',      dot: 'bg-teal-400',    step: 2 },
  approved:       { label: 'Approved',        color: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30', dot: 'bg-emerald-400', step: 3 },
  published:      { label: 'Published',       color: 'bg-blue-500/20 text-blue-300 border-blue-500/30',      dot: 'bg-blue-400',    step: 4 },
  rejected:       { label: 'Rejected',        color: 'bg-red-500/20 text-red-300 border-red-500/30',         dot: 'bg-red-400',     step: 0 },
};

const TYPE_META = {
  blog:          { label: 'Blog',       icon: FileText,      color: 'badge-blue'   },
  documentation: { label: 'Docs',       icon: BookOpen,      color: 'badge-purple' },
  landing_page:  { label: 'Landing',    icon: Target,        color: 'badge-green'  },
  faq_answer:    { label: 'FAQ Answer', icon: MessageSquare, color: 'badge-amber'  },
};

const CONTENT_TYPES = [
  { value: 'blog',          label: 'Blog Post',     icon: FileText },
  { value: 'documentation', label: 'Documentation', icon: BookOpen },
  { value: 'landing_page',  label: 'Landing Page',  icon: Target   },
  { value: 'faq_answer',    label: 'FAQ Answer',    icon: MessageSquare },
];

const COLUMNS = ['pending_review', 'verified', 'approved', 'published'];

export default function ContentPipeline() {
  const [drafts, setDrafts]         = useState([]);
  const [loading, setLoading]       = useState(true);
  const [filter, setFilter]         = useState('all');
  const [selected, setSelected]     = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [actionLoading, setActionLoading] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await axios.get(`${API}/drafts`);
      setDrafts(data.drafts);
    } catch(e) { console.error(e); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleAction = async (id, action, body = {}) => {
    setActionLoading(p => ({ ...p, [id + action]: true }));
    try {
      await axios.post(`${API}/drafts/${id}/${action}`, body);
      await load();
      if (selected?.id === id) {
        const { data } = await axios.get(`${API}/drafts/${id}`);
        setSelected(data);
      }
    } catch(e) {
      alert(e.response?.data?.error || `${action} failed`);
    } finally {
      setActionLoading(p => ({ ...p, [id + action]: false }));
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('Delete this draft?')) return;
    await axios.delete(`${API}/drafts/${id}`);
    if (selected?.id === id) setSelected(null);
    load();
  };

  const openDraft = async (id) => {
    const { data } = await axios.get(`${API}/drafts/${id}`);
    setSelected(data);
  };

  const grouped = {};
  for (const col of COLUMNS) grouped[col] = drafts.filter(d => d.status === col);
  const rejectedCount = drafts.filter(d => d.status === 'rejected').length;

  // Unique categories across all drafts (for category filter row)
  const allCategories = [...new Set(drafts.map(d => d.category).filter(Boolean))].sort();
  const [categoryFilter, setCategoryFilter] = useState('');

  const filtered = (() => {
    let list = filter === 'all' ? drafts
      : filter === 'rejected' ? drafts.filter(d => d.status === 'rejected')
      : drafts.filter(d => d.status === filter);
    if (categoryFilter) list = list.filter(d => d.category === categoryFilter);
    return list;
  })();

  return (
    <div className="p-6 space-y-6 animate-slide-up">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <GitBranch size={24} className="text-emerald-400"/> Content Pipeline
          </h1>
          <p className="text-slate-400 text-sm mt-1">Generate → Review & Correct → Verify → Approve → Publish</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="btn-primary">
          <Sparkles size={16}/> Generate New Draft
        </button>
      </div>

      {/* Pipeline status bar — 4 steps */}
      <div className="grid grid-cols-4 gap-3">
        {COLUMNS.map(col => {
          const meta  = STATUS_META[col];
          const count = grouped[col]?.length || 0;
          return (
            <button key={col} onClick={() => setFilter(filter === col ? 'all' : col)}
              className={`card text-left transition-all hover:border-slate-600 ${filter === col ? 'ring-2 ring-brand-500' : ''}`}>
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${meta.dot}`}/>
                  <span className="text-xs text-slate-400 font-medium">{meta.label}</span>
                </div>
                <span className="text-[10px] bg-slate-800 text-slate-500 px-1.5 py-0.5 rounded-full">Step {meta.step}</span>
              </div>
              <p className="text-2xl font-bold text-white">{count}</p>
            </button>
          );
        })}
      </div>

      {/* Filter row — rejected + categories */}
      <div className="flex items-center gap-2 flex-wrap">
        {rejectedCount > 0 && (
          <button onClick={() => setFilter(filter === 'rejected' ? 'all' : 'rejected')}
            className={`text-xs px-3 py-1 rounded-full border transition-all ${filter === 'rejected' ? 'bg-red-500/20 border-red-500/40 text-red-300' : 'border-slate-700 text-slate-500 hover:border-red-500/40 hover:text-red-400'}`}>
            {rejectedCount} rejected
          </button>
        )}
        {allCategories.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] text-slate-600 font-medium flex items-center gap-1"><FolderOpen size={10}/> Category:</span>
            <button onClick={() => setCategoryFilter('')}
              className={`text-[10px] px-2 py-0.5 rounded-full border transition-all ${!categoryFilter ? 'bg-violet-500/20 border-violet-500/40 text-violet-300' : 'border-slate-700 text-slate-500 hover:border-violet-500/30 hover:text-violet-400'}`}>
              All
            </button>
            {allCategories.map(cat => (
              <button key={cat} onClick={() => setCategoryFilter(categoryFilter === cat ? '' : cat)}
                className={`text-[10px] px-2 py-0.5 rounded-full border transition-all flex items-center gap-1
                  ${categoryFilter === cat ? 'bg-violet-500/20 border-violet-500/40 text-violet-300' : 'border-slate-700 text-slate-500 hover:border-violet-500/30 hover:text-violet-400'}`}>
                <Tag size={8}/>{cat}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className={`flex gap-4 ${selected ? 'items-start' : ''}`}>
        {/* Draft list */}
        <div className={`${selected ? 'w-72 shrink-0' : 'flex-1'}`}>
          {loading ? (
            <div className="space-y-2">{Array(4).fill(0).map((_,i) => <div key={i} className="card shimmer h-24"/>)}</div>
          ) : filtered.length === 0 ? (
            <div className="card text-center py-16 text-slate-500">
              <GitBranch size={32} className="mx-auto mb-3 text-slate-700"/>
              <p className="font-medium">No drafts yet</p>
              <p className="text-xs mt-1">Click "Generate New Draft" to start</p>
            </div>
          ) : (
            <div className="space-y-2">
              {filtered.map(draft => {
                const typeMeta   = TYPE_META[draft.content_type] || TYPE_META.blog;
                const statusMeta = STATUS_META[draft.status] || STATUS_META.pending_review;
                const isSelected = selected?.id === draft.id;
                const commentCount = draft.comment_count || 0;
                return (
                  <div key={draft.id}
                    onClick={() => openDraft(draft.id)}
                    className={`card cursor-pointer hover:border-slate-600 transition-all ${isSelected ? 'border-brand-500 bg-brand-500/5' : ''}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                          <span className={typeMeta.color}><typeMeta.icon size={10} className="inline mr-0.5"/>{typeMeta.label}</span>
                          <span className={`badge border text-xs ${statusMeta.color}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot} mr-1`}/>
                            {statusMeta.label}
                          </span>
                          {draft.category && (
                            <span className="badge bg-violet-500/15 text-violet-300 border border-violet-500/25 text-[10px]">
                              <Tag size={8} className="inline mr-0.5"/>{draft.category}
                            </span>
                          )}
                          {draft.image_url && <span className="badge bg-slate-700/50 text-slate-400 text-[10px]"><Image size={8} className="inline mr-0.5"/>img</span>}
                        </div>
                        <p className="text-sm font-semibold text-slate-100 truncate">{draft.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">{draft.content_preview}</p>
                        <p className="text-xs text-slate-600 mt-1">{new Date(draft.updated_at).toLocaleDateString()}</p>
                      </div>
                      <ChevronRight size={14} className={`shrink-0 mt-1 ${isSelected ? 'text-brand-400' : 'text-slate-600'}`}/>
                    </div>
                    {/* Quick actions (only shown when no detail open) */}
                    {!selected && (
                      <div className="flex items-center gap-1 mt-3 pt-3 border-t border-slate-800">
                        {draft.status === 'pending_review' && (
                          <>
                            <button onClick={e=>{e.stopPropagation();handleAction(draft.id,'verify')}} disabled={actionLoading[draft.id+'verify']} className="btn-primary py-1 text-xs flex-1 justify-center bg-teal-600 hover:bg-teal-700">
                              {actionLoading[draft.id+'verify'] ? <RefreshCw size={11} className="animate-spin"/> : <ShieldCheck size={11}/>} Verify
                            </button>
                            <button onClick={e=>{e.stopPropagation();handleAction(draft.id,'reject')}} className="btn-secondary py-1 text-xs flex-1 justify-center">
                              <XCircle size={11}/> Reject
                            </button>
                          </>
                        )}
                        {draft.status === 'verified' && (
                          <button onClick={e=>{e.stopPropagation();handleAction(draft.id,'approve')}} disabled={actionLoading[draft.id+'approve']} className="btn-primary py-1 text-xs w-full justify-center">
                            {actionLoading[draft.id+'approve'] ? <RefreshCw size={11} className="animate-spin"/> : <CheckCircle size={11}/>} Approve
                          </button>
                        )}
                        {draft.status === 'approved' && (
                          <button onClick={e=>{e.stopPropagation();handleAction(draft.id,'publish')}} disabled={actionLoading[draft.id+'publish']} className="btn-primary py-1 text-xs w-full justify-center bg-emerald-600 hover:bg-emerald-700">
                            {actionLoading[draft.id+'publish'] ? <RefreshCw size={11} className="animate-spin"/> : <Globe size={11}/>} Publish to WP
                          </button>
                        )}
                        {draft.status === 'published' && draft.wp_post_url && (
                          <a href={draft.wp_post_url} target="_blank" rel="noopener noreferrer" onClick={e=>e.stopPropagation()} className="btn-secondary py-1 text-xs w-full justify-center">
                            <Globe size={11}/> View on WordPress
                          </a>
                        )}
                        <button onClick={e=>{e.stopPropagation();handleDelete(draft.id)}} className="btn-ghost py-1 text-red-400 px-2"><Trash2 size={11}/></button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Detail panel */}
        {selected && (
          <DraftDetail
            draft={selected}
            onClose={() => setSelected(null)}
            onAction={handleAction}
            onDelete={handleDelete}
            actionLoading={actionLoading}
            onRefresh={() => openDraft(selected.id)}
          />
        )}
      </div>

      {showCreate && <CreateDraftModal onClose={() => setShowCreate(false)} onCreated={() => { load(); setShowCreate(false); }}/>}
    </div>
  );
}

// ── Pipeline step indicator ───────────────────
function PipelineSteps({ status }) {
  const steps = [
    { key: 'pending_review', label: 'Review',  icon: AlignLeft     },
    { key: 'verified',       label: 'Verify',  icon: ShieldCheck   },
    { key: 'approved',       label: 'Approve', icon: CheckCircle   },
    { key: 'published',      label: 'Publish', icon: Globe         },
  ];
  const currentStep = STATUS_META[status]?.step || 0;
  return (
    <div className="flex items-center gap-0">
      {steps.map((s, i) => {
        const done    = currentStep > s.key === 'rejected' ? false : STATUS_META[s.key]?.step <= currentStep;
        const active  = s.key === status;
        const rejected = status === 'rejected';
        return (
          <div key={s.key} className="flex items-center">
            <div className={`flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold transition-all
              ${active ? 'bg-brand-500/20 text-brand-300' : STATUS_META[s.key]?.step < currentStep && !rejected ? 'text-emerald-500' : 'text-slate-600'}`}>
              <s.icon size={10}/>
              <span>{s.label}</span>
            </div>
            {i < steps.length - 1 && (
              <ChevronRight size={10} className={STATUS_META[s.key]?.step < currentStep && !rejected ? 'text-emerald-600' : 'text-slate-700'}/>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── Draft detail (full review panel) ─────────
function DraftDetail({ draft, onClose, onAction, onDelete, actionLoading, onRefresh }) {
  const [tab, setTab]         = useState('preview');
  const [editing, setEditing] = useState(false);
  const [editContent, setEditContent] = useState(draft.content || '');
  const [saving, setSaving]   = useState(false);
  const [copied, setCopied]   = useState(false);

  // Category state
  const [categoryVal, setCategoryVal]     = useState(draft.category || '');
  const [wpCategories, setWpCategories]   = useState([]);
  const [catSaving, setCatSaving]         = useState(false);
  const [showCatInput, setShowCatInput]   = useState(false);
  const [newCatName, setNewCatName]       = useState('');

  // Image state
  const [imageUrl, setImageUrl]       = useState(draft.image_url || null);
  const [imgCredit, setImgCredit]     = useState('');
  const [generatingImg, setGenImg]    = useState(false);
  const [insertingImgs, setInsertImgs] = useState(false);
  const [insertMsg, setInsertMsg]     = useState(null);

  // AI Fix state
  const [fixInstruction, setFixInstruction] = useState('');
  const [fixSection, setFixSection]         = useState('');
  const [applyingFix, setApplyingFix]       = useState(false);
  const [fixMsg, setFixMsg]                 = useState(null);

  // Add section state
  const [newSecTitle, setNewSecTitle] = useState('');
  const [newSecDesc, setNewSecDesc]   = useState('');
  const [newSecAfter, setNewSecAfter] = useState('');
  const [addingSection, setAddingSection] = useState(false);
  const [secMsg, setSecMsg]           = useState(null);

  // Comments state
  const [comments, setComments]   = useState(draft.comments || []);
  const [newComment, setNewComment] = useState('');
  const [addingComment, setAddingComment] = useState(false);
  const commentEndRef = useRef(null);

  // Sync state when draft changes
  useEffect(() => { setImageUrl(draft.image_url || null); }, [draft.id, draft.image_url]);
  useEffect(() => { setEditContent(draft.content || ''); }, [draft.id]);
  useEffect(() => { setComments(draft.comments || []); }, [draft.id, draft.comments]);
  useEffect(() => { setCategoryVal(draft.category || ''); }, [draft.id, draft.category]);

  // Load WP categories once
  useEffect(() => {
    axios.get(`${API}/wordpress/categories`).then(({ data }) => {
      setWpCategories(data.categories || []);
    }).catch(() => {});
  }, []);

  // Extract H2 headings
  const headings = (draft.content || '').split('\n').filter(l => /^##\s/.test(l)).map(l => l.replace(/^##\s*/, '').trim());

  const statusMeta = STATUS_META[draft.status] || STATUS_META.pending_review;
  const typeMeta   = TYPE_META[draft.content_type] || TYPE_META.blog;
  const openComments = comments.filter(c => !c.resolved).length;

  // ── Handlers ─────────────────────────────────
  async function saveEdit() {
    setSaving(true);
    try {
      await axios.patch(`${API}/drafts/${draft.id}`, { content: editContent });
      setEditing(false); onRefresh();
    } catch(e) { alert(e.response?.data?.error || 'Save failed'); }
    finally { setSaving(false); }
  }

  async function saveCategory(name) {
    setCatSaving(true);
    try {
      await axios.patch(`${API}/drafts/${draft.id}`, { category: name });
      setCategoryVal(name); setShowCatInput(false); setNewCatName(''); onRefresh();
    } catch(e) { console.error(e); }
    finally { setCatSaving(false); }
  }

  async function copy() {
    await navigator.clipboard.writeText(draft.content || '');
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  }

  async function generateImage() {
    setGenImg(true);
    try {
      const { data } = await axios.post(`${API}/drafts/${draft.id}/generate-image`);
      setImageUrl(data.image_url); setImgCredit(data.credit || '');
    } catch(e) { alert(e.response?.data?.error || 'Image generation failed'); }
    finally { setGenImg(false); }
  }

  async function insertInlineImages() {
    setInsertImgs(true); setInsertMsg(null);
    try {
      const { data } = await axios.post(`${API}/drafts/${draft.id}/insert-images`);
      setInsertMsg({ type:'ok', text: data.message }); onRefresh();
    } catch(e) { setInsertMsg({ type:'err', text: e.response?.data?.error || 'Failed' }); }
    finally { setInsertImgs(false); }
  }

  async function applyAIFix() {
    if (!fixInstruction.trim()) return;
    setApplyingFix(true); setFixMsg(null);
    try {
      const { data } = await axios.post(`${API}/drafts/${draft.id}/ai-correct`, { instruction: fixInstruction, selectedSection: fixSection });
      setFixMsg({ type:'ok', text: data.message || 'Correction applied!' });
      setFixInstruction(''); setFixSection(''); onRefresh();
    } catch(e) { setFixMsg({ type:'err', text: e.response?.data?.error || 'Correction failed' }); }
    finally { setApplyingFix(false); }
  }

  async function applyAddSection() {
    if (!newSecTitle.trim()) return;
    setAddingSection(true); setSecMsg(null);
    try {
      const { data } = await axios.post(`${API}/drafts/${draft.id}/add-section`, { sectionTitle: newSecTitle, description: newSecDesc, insertAfter: newSecAfter });
      setSecMsg({ type:'ok', text: data.message }); setNewSecTitle(''); setNewSecDesc(''); setNewSecAfter(''); onRefresh();
    } catch(e) { setSecMsg({ type:'err', text: e.response?.data?.error || 'Failed' }); }
    finally { setAddingSection(false); }
  }

  async function postComment() {
    if (!newComment.trim()) return;
    setAddingComment(true);
    try {
      const { data } = await axios.post(`${API}/drafts/${draft.id}/comments`, { text: newComment });
      setComments(prev => [...prev, data]); setNewComment('');
      setTimeout(() => commentEndRef.current?.scrollIntoView({ behavior:'smooth' }), 100);
    } catch(e) { alert(e.response?.data?.error || 'Comment failed'); }
    finally { setAddingComment(false); }
  }

  async function resolveComment(cid, resolved) {
    try {
      const { data } = await axios.patch(`${API}/drafts/${draft.id}/comments/${cid}`, { resolved });
      setComments(prev => prev.map(c => c.id === cid ? { ...c, resolved: data.resolved } : c));
    } catch(e) { console.error(e); }
  }

  async function deleteComment(cid) {
    try {
      await axios.delete(`${API}/drafts/${draft.id}/comments/${cid}`);
      setComments(prev => prev.filter(c => c.id !== cid));
    } catch(e) { console.error(e); }
  }

  const isAL = (act) => actionLoading[draft.id + act];

  // ── Render ────────────────────────────────────
  return (
    <div className="flex-1 min-w-0 card space-y-4 overflow-hidden">
      {/* ── Header ── */}
      <div className="flex items-start gap-3 pb-3 border-b border-slate-800">
        <div className="flex-1 min-w-0 space-y-1.5">
          {/* Type + Status */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className={typeMeta.color}><typeMeta.icon size={10} className="inline mr-0.5"/>{typeMeta.label}</span>
            <span className={`badge border text-xs ${statusMeta.color}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot} mr-1`}/>{statusMeta.label}
            </span>
            {openComments > 0 && (
              <button onClick={() => setTab('comments')} className="badge bg-orange-500/20 text-orange-300 border border-orange-500/30 text-xs">
                <MessageCircle size={9} className="mr-1"/>{openComments} open
              </button>
            )}
          </div>
          {/* Title */}
          <h2 className="font-bold text-white text-base leading-tight">{draft.title}</h2>
          {/* Pipeline steps */}
          <PipelineSteps status={draft.status}/>
          {/* Category selector */}
          <CategorySelector
            value={categoryVal}
            wpCategories={wpCategories}
            saving={catSaving}
            showInput={showCatInput}
            newCatName={newCatName}
            onSelect={saveCategory}
            onNewCatName={setNewCatName}
            onShowInput={setShowCatInput}
            onAddNew={() => { if (newCatName.trim()) saveCategory(newCatName.trim()); }}
            disabled={draft.status === 'published'}
          />
        </div>
        <button onClick={onClose} className="btn-ghost shrink-0 mt-0.5"><X size={14}/></button>
      </div>

      {/* ── Hero image (blog only — docs don't need hero images) ── */}
      {draft.content_type !== 'documentation' && (imageUrl || draft.status !== 'published') && (
        <div className="space-y-1">
          {imageUrl ? (
            <div className="relative rounded-xl overflow-hidden border border-slate-700/50 group">
              <img src={imageUrl} alt="Blog hero" className="w-full h-36 object-cover"
                onError={e => { e.currentTarget.style.display = 'none'; }}/>
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-all flex items-center justify-center opacity-0 group-hover:opacity-100">
                <button onClick={generateImage} disabled={generatingImg} className="btn-secondary text-xs py-1.5 backdrop-blur-sm">
                  {generatingImg ? <RefreshCw size={12} className="animate-spin"/> : <Image size={12}/>} Regenerate
                </button>
              </div>
              {imgCredit && <p className="absolute bottom-1 right-2 text-[9px] text-white/50">{imgCredit}</p>}
            </div>
          ) : (
            <button onClick={generateImage} disabled={generatingImg}
              className="w-full h-20 rounded-xl border border-dashed border-slate-700 flex items-center justify-center gap-2 text-slate-500 hover:border-brand-500/50 hover:text-brand-400 transition-all">
              {generatingImg
                ? <><RefreshCw size={16} className="animate-spin text-brand-400"/><span className="text-xs">Finding image…</span></>
                : <><Image size={16}/><span className="text-xs font-medium">Generate Hero Image (free)</span></>}
            </button>
          )}
        </div>
      )}

      {/* ── Tabs ── */}
      <div className="flex gap-1 border-b border-slate-800 pb-2 flex-wrap">
        {[
          { key:'preview', label:'Preview',  icon: Eye        },
          { key:'edit',    label:'Edit',     icon: Edit3      },
          { key:'ai-fix',  label:'AI Fix',   icon: Wand2, purple: true },
        ].map(t => (
          <button key={t.key} onClick={() => { setTab(t.key); if(t.key!=='edit') setEditing(false); }}
            className={`text-xs px-3 py-1.5 rounded-md font-medium flex items-center gap-1 transition-all
              ${tab === t.key
                ? t.purple ? 'bg-purple-600 text-white' : 'bg-brand-600 text-white'
                : t.purple ? 'text-purple-400 hover:text-purple-200 hover:bg-purple-500/10' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'}`}>
            <t.icon size={11}/>{t.label}
          </button>
        ))}
        <button onClick={() => setTab('comments')}
          className={`text-xs px-3 py-1.5 rounded-md font-medium flex items-center gap-1 transition-all
            ${tab==='comments' ? 'bg-orange-500/80 text-white' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'}`}>
          <MessageCircle size={11}/>
          Comments{openComments > 0 && <span className="ml-1 bg-orange-500 text-white text-[9px] px-1.5 rounded-full">{openComments}</span>}
        </button>
        <div className="ml-auto flex gap-1">
          <button onClick={copy} className="btn-secondary py-1 text-xs">
            {copied ? <><Check size={11} className="text-emerald-400"/>Copied</> : <><Copy size={11}/>Copy</>}
          </button>
        </div>
      </div>

      {/* ── Content area ── */}
      <div className="overflow-y-auto" style={{ maxHeight: '52vh' }}>

        {/* Preview */}
        {tab === 'preview' && (
          <div className="prose-dark">
            <ReactMarkdown
              components={{
                img: ({ node, ...props }) => (
                  <img {...props} onError={e => { e.currentTarget.style.display = 'none'; }}
                    className="rounded-lg max-w-full h-auto" loading="lazy"/>
                ),
              }}
            >{draft.content || ''}</ReactMarkdown>
          </div>
        )}

        {/* Edit — side by side */}
        {tab === 'edit' && (
          <div className="space-y-3">
            {draft.status === 'published'
              ? <p className="text-xs text-slate-500 italic text-center py-4">Published drafts cannot be edited.</p>
              : (
                <>
                  {editing ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-slate-400">Editing Markdown</span>
                        <div className="flex gap-1">
                          <button onClick={saveEdit} disabled={saving} className="btn-primary py-1 text-xs">
                            {saving ? <RefreshCw size={11} className="animate-spin"/> : <Save size={11}/>} Save
                          </button>
                          <button onClick={() => { setEditing(false); setEditContent(draft.content||''); }} className="btn-ghost py-1 text-xs"><X size={11}/> Cancel</button>
                        </div>
                      </div>
                      <textarea
                        className="textarea font-mono text-xs w-full"
                        style={{ height: '40vh' }}
                        value={editContent}
                        onChange={e => setEditContent(e.target.value)}
                      />
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-slate-500">Click Edit to make manual changes, or use the AI Fix tab for smart corrections.</span>
                        <button onClick={() => setEditing(true)} className="btn-secondary py-1.5 text-xs">
                          <Edit3 size={11}/> Edit Markdown
                        </button>
                      </div>
                      <pre className="text-xs font-mono text-slate-300 whitespace-pre-wrap leading-relaxed bg-slate-900 rounded-lg p-4">
                        {draft.content}
                      </pre>
                    </div>
                  )}
                </>
              )
            }
          </div>
        )}

        {/* AI Fix */}
        {tab === 'ai-fix' && (
          <div className="space-y-4">
            {/* Correction */}
            <div className="bg-purple-500/10 border border-purple-500/20 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Wand2 size={14} className="text-purple-400"/>
                <div>
                  <h3 className="text-sm font-semibold text-purple-300">Correct Content</h3>
                  <p className="text-[11px] text-slate-500">Describe what to fix — AI rewrites only those parts</p>
                </div>
              </div>
              <textarea className="textarea text-sm h-20"
                placeholder='e.g. "Make the intro more engaging and cut it to 2 sentences" or "Rewrite the CTA to focus on a free trial"'
                value={fixInstruction} onChange={e => setFixInstruction(e.target.value)}/>
              {headings.length > 0 && (
                <select className="input text-sm" value={fixSection} onChange={e => setFixSection(e.target.value)}>
                  <option value="">— Apply to entire document —</option>
                  {headings.map(h => <option key={h} value={h}>{h}</option>)}
                </select>
              )}
              {fixMsg && <StatusMsg msg={fixMsg}/>}
              <button onClick={applyAIFix} disabled={applyingFix || !fixInstruction.trim()}
                className="btn-primary text-sm w-full justify-center bg-purple-600 hover:bg-purple-700 disabled:opacity-50">
                {applyingFix ? <><RefreshCw size={13} className="animate-spin"/> Applying…</> : <><Wand2 size={13}/> Apply AI Correction</>}
              </button>
            </div>

            {/* Add section */}
            <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-2">
                <PlusSquare size={14} className="text-blue-400"/>
                <div>
                  <h3 className="text-sm font-semibold text-blue-300">Add New Section</h3>
                  <p className="text-[11px] text-slate-500">AI writes and inserts a brand-new section</p>
                </div>
              </div>
              <input className="input text-sm" placeholder="Section title (e.g. Pricing Plans, Security, FAQ)"
                value={newSecTitle} onChange={e => setNewSecTitle(e.target.value)}/>
              <textarea className="textarea text-sm h-14"
                placeholder="What should it cover? (optional context)"
                value={newSecDesc} onChange={e => setNewSecDesc(e.target.value)}/>
              {headings.length > 0 && (
                <select className="input text-sm" value={newSecAfter} onChange={e => setNewSecAfter(e.target.value)}>
                  <option value="">— Append at end —</option>
                  {headings.map(h => <option key={h} value={h}>After: {h}</option>)}
                </select>
              )}
              {secMsg && <StatusMsg msg={secMsg}/>}
              <button onClick={applyAddSection} disabled={addingSection || !newSecTitle.trim()}
                className="btn-primary text-sm w-full justify-center disabled:opacity-50">
                {addingSection ? <><RefreshCw size={13} className="animate-spin"/> Writing…</> : <><PlusSquare size={13}/> Add Section</>}
              </button>
            </div>

            {/* Insert inline images — blog only */}
            {draft.content_type !== 'documentation' && (
              <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Image size={14} className="text-amber-400"/>
                  <div>
                    <h3 className="text-sm font-semibold text-amber-300">Insert Images in Content</h3>
                    <p className="text-[11px] text-slate-500">Free stock photo after each H2 section ({headings.length} sections found)</p>
                  </div>
                </div>
                {insertMsg && <StatusMsg msg={insertMsg}/>}
                <button onClick={insertInlineImages} disabled={insertingImgs || headings.length === 0}
                  className="btn-secondary text-sm w-full justify-center disabled:opacity-50">
                  {insertingImgs ? <><RefreshCw size={13} className="animate-spin"/> Inserting…</> : <><Image size={13}/> Insert Section Images</>}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Comments */}
        {tab === 'comments' && (
          <div className="space-y-3">
            <p className="text-xs text-slate-500">Leave review notes, corrections requests, or discussion threads on this draft.</p>
            {/* Comment list */}
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {comments.length === 0 ? (
                <div className="text-center py-8 text-slate-600">
                  <MessageCircle size={24} className="mx-auto mb-2 opacity-40"/>
                  <p className="text-xs">No comments yet. Start the review conversation below.</p>
                </div>
              ) : comments.map(c => (
                <div key={c.id} className={`rounded-lg p-3 border text-sm transition-all ${c.resolved ? 'bg-slate-900/30 border-slate-800 opacity-60' : 'bg-slate-800/50 border-slate-700/60'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <p className={`flex-1 text-xs leading-relaxed ${c.resolved ? 'line-through text-slate-500' : 'text-slate-200'}`}>{c.text}</p>
                    <div className="flex items-center gap-1 shrink-0">
                      <button onClick={() => resolveComment(c.id, !c.resolved)}
                        className={`p-1 rounded transition-colors ${c.resolved ? 'text-slate-600 hover:text-amber-400' : 'text-slate-500 hover:text-emerald-400'}`}
                        title={c.resolved ? 'Reopen' : 'Resolve'}>
                        {c.resolved ? <RotateCcw size={11}/> : <CheckCheck size={11}/>}
                      </button>
                      <button onClick={() => deleteComment(c.id)} className="p-1 rounded text-slate-600 hover:text-red-400 transition-colors" title="Delete">
                        <Trash2 size={11}/>
                      </button>
                    </div>
                  </div>
                  <p className="text-[10px] text-slate-600 mt-1.5">{new Date(c.created_at).toLocaleString()}{c.resolved && ' · Resolved'}</p>
                </div>
              ))}
              <div ref={commentEndRef}/>
            </div>
            {/* Add comment */}
            {draft.status !== 'published' && (
              <div className="flex gap-2 pt-2 border-t border-slate-800">
                <textarea
                  className="textarea flex-1 text-sm h-16 resize-none"
                  placeholder="Add a review comment or correction request…"
                  value={newComment}
                  onChange={e => setNewComment(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && e.ctrlKey) postComment(); }}
                />
                <button onClick={postComment} disabled={addingComment || !newComment.trim()} className="btn-primary px-3 self-end disabled:opacity-50">
                  {addingComment ? <RefreshCw size={13} className="animate-spin"/> : <Send size={13}/>}
                </button>
              </div>
            )}
            <p className="text-[10px] text-slate-600">Ctrl+Enter to post quickly</p>
          </div>
        )}
      </div>

      {/* ── Action buttons — 2-layer pipeline ── */}
      <div className="pt-3 border-t border-slate-800 space-y-2">
        {/* Layer info */}
        <div className="flex items-center gap-2 text-[10px] text-slate-500">
          <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`}/>
          <span>Current stage: <strong className="text-slate-300">{statusMeta.label}</strong></span>
        </div>

        <div className="flex gap-2 flex-wrap">
          {/* Layer 1: Review → Verify */}
          {draft.status === 'pending_review' && (
            <>
              <button onClick={() => onAction(draft.id,'verify')} disabled={isAL('verify')}
                className="btn-primary flex-1 justify-center bg-teal-600 hover:bg-teal-700 min-w-0">
                {isAL('verify') ? <RefreshCw size={14} className="animate-spin"/> : <ShieldCheck size={14}/>}
                <span className="truncate">Mark as Verified</span>
              </button>
              <button onClick={() => onAction(draft.id,'reject')} className="btn-secondary justify-center px-3">
                <XCircle size={14}/>
              </button>
            </>
          )}

          {/* Layer 2: Verified → Approve */}
          {draft.status === 'verified' && (
            <>
              <button onClick={() => onAction(draft.id,'approve')} disabled={isAL('approve')}
                className="btn-primary flex-1 justify-center min-w-0">
                {isAL('approve') ? <RefreshCw size={14} className="animate-spin"/> : <CheckCircle size={14}/>}
                <span className="truncate">Approve for Publishing</span>
              </button>
              <button onClick={() => onAction(draft.id,'request-changes')} className="btn-secondary text-xs px-3 justify-center" title="Send back for corrections">
                <ArrowLeftCircle size={14}/>
              </button>
            </>
          )}

          {/* Publish */}
          {draft.status === 'approved' && (
            <>
              <button onClick={() => onAction(draft.id,'publish')} disabled={isAL('publish')}
                className="btn-primary flex-1 justify-center bg-emerald-600 hover:bg-emerald-700 min-w-0">
                {isAL('publish') ? <RefreshCw size={14} className="animate-spin"/> : <Globe size={14}/>}
                <span className="truncate">Publish to WordPress</span>
              </button>
              <button onClick={() => onAction(draft.id,'request-changes')} className="btn-secondary text-xs px-3 justify-center" title="Send back for corrections">
                <ArrowLeftCircle size={14}/>
              </button>
            </>
          )}

          {/* Published */}
          {draft.status === 'published' && draft.wp_post_url && (
            <a href={draft.wp_post_url} target="_blank" rel="noopener noreferrer" className="btn-secondary flex-1 justify-center">
              <Globe size={14}/> View on WordPress
            </a>
          )}

          {/* Rejected — re-open */}
          {draft.status === 'rejected' && (
            <button onClick={() => onAction(draft.id,'verify')} className="btn-secondary flex-1 justify-center">
              <RotateCcw size={14}/> Send for Review
            </button>
          )}

          {/* Delete (always) */}
          {draft.status !== 'published' && (
            <button onClick={() => onDelete(draft.id)} className="btn-ghost text-red-400 px-3">
              <Trash2 size={14}/>
            </button>
          )}
        </div>

        {/* Contextual hint */}
        {draft.status === 'pending_review' && (
          <p className="text-[10px] text-slate-600">
            Use <span className="text-purple-400">AI Fix</span> or <span className="text-orange-400">Comments</span> to review and correct, then click "Mark as Verified" when ready.
          </p>
        )}
        {draft.status === 'verified' && (
          <p className="text-[10px] text-slate-600">
            Content has been reviewed and corrected. Click "Approve for Publishing" to proceed.
          </p>
        )}
        {draft.status === 'approved' && (
          <p className="text-[10px] text-slate-600">
            Draft approved. Click "Publish to WordPress" to go live.
          </p>
        )}
      </div>
    </div>
  );
}

// ── Small helper: status message ──────────────
function StatusMsg({ msg }) {
  return (
    <div className={`text-xs px-3 py-2 rounded-lg ${msg.type === 'ok' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-red-500/10 text-red-400 border border-red-500/20'}`}>
      {msg.text}
    </div>
  );
}

// ── Category selector widget ──────────────────
// Shows current category, lets user pick from WP list or type a new one.
// If user types a new name and saves, it gets created in WP on publish.
function CategorySelector({ value, wpCategories, saving, showInput, newCatName, onSelect, onNewCatName, onShowInput, onAddNew, disabled }) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <span className="text-[10px] text-slate-500 flex items-center gap-1"><Tag size={9}/> Category:</span>
      {value
        ? <span className="badge bg-violet-500/15 text-violet-300 border border-violet-500/25 text-[10px] flex items-center gap-1">
            <Tag size={8}/>{value}
            {!disabled && (
              <button onClick={() => onSelect('')} className="ml-0.5 hover:text-red-300 transition-colors"><X size={9}/></button>
            )}
          </span>
        : <span className="text-[10px] text-slate-600 italic">None</span>
      }
      {!disabled && (
        <>
          {/* Dropdown: pick existing WP category */}
          {wpCategories.length > 0 && !showInput && (
            <select
              className="text-[10px] bg-slate-800 border border-slate-700 rounded px-2 py-0.5 text-slate-300 hover:border-violet-500/50 transition-colors cursor-pointer"
              value={value}
              onChange={e => onSelect(e.target.value)}
              disabled={saving}
            >
              <option value="">— Select category —</option>
              {wpCategories.map(c => (
                <option key={c.id} value={c.name}>{c.name} ({c.count})</option>
              ))}
            </select>
          )}
          {/* Add new category */}
          {showInput ? (
            <div className="flex items-center gap-1">
              <input
                autoFocus
                className="text-[10px] bg-slate-800 border border-violet-500/40 rounded px-2 py-0.5 text-slate-200 w-32 outline-none focus:border-violet-400"
                placeholder="New category name…"
                value={newCatName}
                onChange={e => onNewCatName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') onAddNew(); if (e.key === 'Escape') { onShowInput(false); onNewCatName(''); }}}
              />
              <button onClick={onAddNew} disabled={saving || !newCatName.trim()} className="text-[10px] px-2 py-0.5 bg-violet-600 text-white rounded hover:bg-violet-700 disabled:opacity-50 transition-colors">
                {saving ? <RefreshCw size={8} className="animate-spin"/> : 'Add'}
              </button>
              <button onClick={() => { onShowInput(false); onNewCatName(''); }} className="text-[10px] text-slate-500 hover:text-slate-300"><X size={10}/></button>
            </div>
          ) : (
            <button onClick={() => onShowInput(true)} className="text-[10px] text-slate-500 hover:text-violet-400 transition-colors flex items-center gap-0.5">
              <Plus size={9}/> New
            </button>
          )}
        </>
      )}
    </div>
  );
}

// ── Create draft modal ────────────────────────
// ── Tiny reusable approve toggle ──────────────────────────────────────────────
function ApproveToggle({ approved, onChange }) {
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

// ── Plan review tabs shown inside the create modal ────────────────────────────
function PlanReview({ ap, onChange }) {
  const [tab, setTab] = useState('titles');

  const serpResults = ap._serp_results || ap._reference_links || [];
  const TABS = [
    { id: 'serp',      label: `Research Links ${serpResults.length ? `(${serpResults.length})` : ''}` },
    { id: 'titles',    label: 'Titles'    },
    { id: 'structure', label: 'Structure' },
    { id: 'faq',       label: 'FAQ'       },
    { id: 'assets',    label: 'Assets'    },
  ];

  // Research Links / SERP Competitor Analysis
  const SerpTab = () => {
    if (!serpResults.length) return (
      <div className="py-6 text-center space-y-2">
        <p className="text-[11px] text-slate-500 italic">No external research links — DDG search was skipped or unavailable.</p>
        <p className="text-[10px] text-slate-600">Links will appear here when the plan is generated with live SERP data.</p>
      </div>
    );
    const isAIResearch = serpResults.some(r => r.source === 'ai-research');
    return (
      <div className="space-y-1.5">
        {/* Quick links list */}
        <div className="rounded-lg border border-slate-700/40 bg-slate-800/20 overflow-hidden mb-3">
          <div className="px-3 py-2 border-b border-slate-700/40 flex items-center justify-between">
            <span className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Researched Blog Titles & Links</span>
            <div className="flex items-center gap-2">
              {isAIResearch && <span className="text-[9px] bg-purple-500/20 text-purple-400 border border-purple-500/30 px-1.5 py-0.5 rounded font-medium">AI Research</span>}
              {!isAIResearch && <span className="text-[9px] bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-1.5 py-0.5 rounded font-medium">Live SERP</span>}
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

        {/* Detailed gap analysis */}
        <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1.5">Gap & Opportunity Analysis</p>
        {serpResults.filter(r => r.gap || r.opportunity).map((r) => (
          <div key={`gap-${r.rank}`} className="rounded-lg border border-slate-700/50 bg-slate-800/30 p-3 text-xs space-y-2">
            <div className="flex items-center gap-2">
              <span className="flex-shrink-0 w-5 h-5 rounded-full bg-slate-700/80 text-slate-300 text-[10px] flex items-center justify-center font-bold">
                {r.rank}
              </span>
              <a href={r.url} target="_blank" rel="noreferrer"
                className="text-brand-400 hover:text-brand-300 font-semibold line-clamp-1 text-[11px]">
                {r.title || r.url}
              </a>
            </div>
            {r.meta_description && (
              <p className="text-slate-500 text-[10px] leading-relaxed line-clamp-2 pl-7 italic">
                {r.meta_description}
              </p>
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
        {serpResults.every(r => !r.gap && !r.opportunity) && (
          <p className="text-[10px] text-slate-600 italic">Gap analysis not available for this plan.</p>
        )}
      </div>
    );
  };

  // Titles & Meta
  const TitlesTab = () => {
    const titles = ap.title_options || [];
    const metas  = ap.meta_description_options || [];
    return (
      <div className="space-y-4">
        <div>
          <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-2">Title Options — approve the ones to use</p>
          <div className="space-y-1.5">
            {titles.map((t, i) => (
              <div key={i} className={`flex items-start gap-2 rounded-lg p-2.5 border text-xs transition-colors
                ${t.approved !== false ? 'border-emerald-500/25 bg-emerald-500/5' : 'border-slate-700/40 bg-slate-800/20 opacity-50'}`}>
                <ApproveToggle approved={t.approved !== false}
                  onChange={v => { const u=[...titles]; u[i]={...u[i],approved:v}; onChange({...ap,title_options:u}); }}/>
                <p className="text-slate-200 leading-relaxed">{t.title}</p>
              </div>
            ))}
          </div>
        </div>
        <div>
          <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-2">Meta Descriptions</p>
          <div className="space-y-1.5">
            {metas.map((m, i) => (
              <div key={i} className={`flex items-start gap-2 rounded-lg p-2.5 border text-xs transition-colors
                ${m.approved !== false ? 'border-emerald-500/25 bg-emerald-500/5' : 'border-slate-700/40 bg-slate-800/20 opacity-50'}`}>
                <ApproveToggle approved={m.approved !== false}
                  onChange={v => { const u=[...metas]; u[i]={...u[i],approved:v}; onChange({...ap,meta_description_options:u}); }}/>
                <p className="text-slate-300 leading-relaxed">{m.description}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  // H2 Structure
  const StructureTab = () => {
    const [exp, setExp] = useState({});
    const sections = ap.h2_sections || [];
    const toggleAll = () => {
      const allOn = sections.every(s => s.approved !== false);
      onChange({ ...ap, h2_sections: sections.map(s => ({ ...s, approved: !allOn })) });
    };
    return (
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-[10px] text-slate-500">{sections.filter(s => s.approved !== false).length}/{sections.length} sections approved</p>
          <button onClick={toggleAll} className="text-[10px] text-brand-400 hover:text-brand-300">Toggle all</button>
        </div>
        <div className="space-y-1.5">
          {sections.map((s, i) => (
            <div key={i} className={`rounded-lg border overflow-hidden transition-colors
              ${s.approved !== false ? 'border-slate-700/60 bg-slate-800/30' : 'border-slate-700/30 bg-slate-800/10 opacity-50'}`}>
              <div className="flex items-center gap-2 px-2.5 py-2">
                <ApproveToggle approved={s.approved !== false}
                  onChange={v => { const u=[...sections]; u[i]={...u[i],approved:v}; onChange({...ap,h2_sections:u}); }}/>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-slate-200 truncate">{s.heading}</p>
                  <div className="flex gap-2 mt-0.5">
                    {s.content_type && <span className="text-[10px] text-slate-600">{s.content_type}</span>}
                    {s.word_count_target && <span className="text-[10px] text-slate-600">~{s.word_count_target}w</span>}
                  </div>
                </div>
                <button onClick={() => setExp(e => ({ ...e, [i]: !e[i] }))}
                  className="text-slate-600 hover:text-slate-400 flex-shrink-0">
                  {exp[i] ? <ChevronDown size={12}/> : <ChevronRight size={12}/>}
                </button>
              </div>
              {exp[i] && s.brief && (
                <div className="border-t border-slate-700/40 px-2.5 py-2 text-[11px] text-slate-500 leading-relaxed">{s.brief}</div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  };

  // FAQ
  const FAQTab = () => {
    const faqs = ap.faqs || [];
    return (
      <div className="space-y-1.5">
        <p className="text-[10px] text-slate-500 mb-2">{faqs.filter(f => f.approved !== false).length}/{faqs.length} FAQs approved</p>
        {faqs.map((f, i) => (
          <div key={i} className={`flex items-start gap-2 rounded-lg p-2.5 border text-xs transition-colors
            ${f.approved !== false ? 'border-slate-700/60 bg-slate-800/30' : 'border-slate-700/30 bg-slate-800/10 opacity-50'}`}>
            <ApproveToggle approved={f.approved !== false}
              onChange={v => { const u=[...faqs]; u[i]={...u[i],approved:v}; onChange({...ap,faqs:u}); }}/>
            <div className="min-w-0">
              <p className="text-slate-200 font-semibold">{f.question}</p>
              <p className="text-slate-500 mt-0.5 text-[11px] leading-relaxed">{f.answer}</p>
            </div>
          </div>
        ))}
      </div>
    );
  };

  // Assets (stats, cases, experts combined)
  const AssetsTab = () => {
    const stats   = ap.statistics      || [];
    const cases   = ap.case_studies    || [];
    const experts = ap.expert_insights || [];

    const Section = ({ title, arr, field }) => (
      <div>
        <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1.5">{title} ({arr.filter(x => x.approved !== false).length}/{arr.length})</p>
        <div className="space-y-1.5">
          {arr.map((item, i) => {
            const label = field === 'statistics' ? item.statistic
                        : field === 'case_studies' ? item.headline
                        : item.quote;
            return (
              <div key={i} className={`flex items-start gap-2 rounded-lg p-2.5 border text-xs transition-colors
                ${item.approved !== false ? 'border-slate-700/60 bg-slate-800/30' : 'border-slate-700/30 bg-slate-800/10 opacity-50'}`}>
                <ApproveToggle approved={item.approved !== false}
                  onChange={v => {
                    const u = arr.map((x,idx) => idx===i ? {...x,approved:v} : x);
                    onChange({...ap,[field]:u});
                  }}/>
                <p className="text-slate-300 leading-relaxed line-clamp-2">{label}</p>
              </div>
            );
          })}
          {arr.length === 0 && <p className="text-[11px] text-slate-600 italic">None generated</p>}
        </div>
      </div>
    );

    return (
      <div className="space-y-4">
        <Section title="Statistics"     arr={stats}   field="statistics"/>
        <Section title="Case Studies"   arr={cases}   field="case_studies"/>
        <Section title="Expert Insights" arr={experts} field="expert_insights"/>
      </div>
    );
  };

  return (
    <div>
      {/* Tab bar */}
      <div className="flex gap-0 border-b border-slate-700/60 mb-3">
        {TABS.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`px-3 py-1.5 text-[11px] font-medium border-b-2 transition-colors
              ${tab === t.id ? 'border-brand-500 text-brand-400' : 'border-transparent text-slate-500 hover:text-slate-300'}`}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="max-h-64 overflow-y-auto pr-1">
        {tab === 'serp'      && <SerpTab/>}
        {tab === 'titles'    && <TitlesTab/>}
        {tab === 'structure' && <StructureTab/>}
        {tab === 'faq'       && <FAQTab/>}
        {tab === 'assets'    && <AssetsTab/>}
      </div>
    </div>
  );
}

// ── Create Draft Modal — 2 step: title → plan approve → generate ──────────────
function CreateDraftModal({ onClose, onCreated }) {
  const { activeWriterId, activeWriter } = useWriter();
  const [step,       setStep]      = useState(1);       // 1 = title, 2 = plan review
  const [title,      setTitle]     = useState('');
  const [planId,     setPlanId]    = useState(null);
  const [articlePlan,setArticlePlan] = useState(null);  // editable article_plan
  const [loading,    setLoading]   = useState(false);
  const [genLoading, setGenLoading]= useState(false);
  const [error,      setError]     = useState('');

  // Step 1 → generate plan
  async function generatePlan() {
    if (!title.trim()) { setError('Please enter a blog title or topic'); return; }
    setLoading(true); setError('');
    try {
      const { data } = await axios.post('/api/research/start', { topic: title.trim(), writer_id: activeWriterId || undefined });
      setPlanId(data.plan.id);
      setArticlePlan(data.plan.article_plan || {});
      setStep(2);
    } catch(e) {
      setError(e.response?.data?.error || 'Failed to generate plan');
    } finally { setLoading(false); }
  }

  // Step 2 → save plan edits then generate blog
  async function generateBlog() {
    if (!planId) return;
    setGenLoading(true); setError('');
    try {
      // save any approval edits
      await axios.patch(`/api/research/plans/${planId}`, { article_plan: articlePlan });
      // generate blog draft from plan
      await axios.post(`/api/research/plans/${planId}/generate`);
      onCreated();
    } catch(e) {
      setError(e.response?.data?.error || 'Blog generation failed');
    } finally { setGenLoading(false); }
  }

  const overview = articlePlan || {};

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="card w-full max-w-xl animate-slide-up flex flex-col" style={{ maxHeight: '88vh' }}>

        {/* Header */}
        <div className="flex items-center justify-between mb-4 flex-shrink-0">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Sparkles size={16} className="text-brand-400"/>
              {step === 1 ? 'New Blog Post' : 'Approve Plan'}
            </h2>
            {/* Step indicator */}
            <div className="flex items-center gap-2 mt-1.5">
              {[{ n:1, label:'Title' }, { n:2, label:'Approve Plan' }, { n:3, label:'Generate' }].map((s, i) => (
                <div key={s.n} className="flex items-center gap-1.5">
                  {i > 0 && <ChevronRight size={10} className="text-slate-700"/>}
                  <div className={`flex items-center gap-1 text-[10px] font-semibold
                    ${step > s.n ? 'text-emerald-400' : step === s.n ? 'text-brand-400' : 'text-slate-600'}`}>
                    <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[9px]
                      ${step > s.n ? 'bg-emerald-500/20' : step === s.n ? 'bg-brand-500/20' : 'bg-slate-800'}`}>
                      {step > s.n ? '✓' : s.n}
                    </span>
                    {s.label}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <button onClick={onClose} className="btn-ghost flex-shrink-0"><X size={16}/></button>
        </div>

        {/* Error */}
        {error && <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 px-3 py-2 rounded-lg mb-3 flex-shrink-0">{error}</div>}

        {/* ── Step 1: Title ── */}
        {step === 1 && (
          <div className="space-y-4">
            <div>
              <label className="label">Blog Title / Topic</label>
              <input
                className="input text-sm"
                placeholder="e.g. EAA Compliance for SaaS Products"
                value={title}
                onChange={e => setTitle(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && generatePlan()}
                autoFocus
              />
              <p className="text-[10px] text-slate-500 mt-1.5">
                AI will build a complete article plan — titles, structure, FAQs, and supporting assets.
              </p>
            </div>
            {activeWriter && (
              <div className="flex items-center gap-2 text-xs text-brand-400 bg-brand-500/10 border border-brand-500/20 rounded-lg px-3 py-2">
                <Sparkles size={11}/> Writing in <strong>{activeWriter.name}</strong>'s voice (from sidebar)
              </div>
            )}
            <div className="bg-purple-500/10 border border-purple-500/20 rounded-lg p-2.5 text-xs text-slate-400 flex items-start gap-2">
              <Sparkles size={11} className="text-purple-400 mt-0.5 shrink-0"/>
              Uses your knowledge base + product context. You'll review and approve the plan before the blog is written.
            </div>
            <div className="flex gap-3">
              <button onClick={onClose} className="btn-secondary flex-1 justify-center">Cancel</button>
              <button onClick={generatePlan} disabled={!title.trim() || loading} className="btn-primary flex-1 justify-center">
                {loading ? <><RefreshCw size={14} className="animate-spin"/> Building plan…</> : <><Sparkles size={14}/> Generate Plan</>}
              </button>
            </div>
          </div>
        )}

        {/* ── Step 2: Plan review ── */}
        {step === 2 && articlePlan && (
          <>
            {/* Overview strip */}
            <div className="flex items-center gap-4 mb-3 flex-shrink-0">
              <div className="bg-slate-800/60 border border-slate-700/50 rounded-lg px-3 py-1.5">
                <p className="text-[10px] text-slate-500">Intent</p>
                <p className="text-xs font-semibold text-white">{overview.search_intent || '—'}</p>
              </div>
              <div className="bg-slate-800/60 border border-slate-700/50 rounded-lg px-3 py-1.5">
                <p className="text-[10px] text-slate-500">Length</p>
                <p className="text-xs font-semibold text-white">{overview.target_word_count || '—'}</p>
              </div>
              {(overview.target_keywords||[]).slice(0,3).map((k,i) => (
                <span key={i} className="text-[10px] bg-blue-500/15 text-blue-300 border border-blue-500/25 px-2 py-1 rounded-full">{k}</span>
              ))}
            </div>

            {/* Plan tabs — scrollable */}
            <div className="flex-1 overflow-hidden">
              <PlanReview ap={articlePlan} onChange={setArticlePlan}/>
            </div>

            {/* Actions */}
            <div className="flex gap-3 mt-4 flex-shrink-0 pt-3 border-t border-slate-800">
              <button onClick={() => { setStep(1); setArticlePlan(null); setPlanId(null); setError(''); }}
                className="btn-secondary px-4 justify-center">
                ← Back
              </button>
              <button onClick={generateBlog} disabled={genLoading} className="btn-primary flex-1 justify-center">
                {genLoading
                  ? <><RefreshCw size={14} className="animate-spin"/> Writing blog…</>
                  : <><Sparkles size={14}/> Generate Blog</>}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
