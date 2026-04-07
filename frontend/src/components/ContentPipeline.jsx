import { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import ReactMarkdown from 'react-markdown';
import {
  GitBranch, Plus, CheckCircle, XCircle, Globe, Eye,
  Trash2, RefreshCw, Sparkles, Edit3, Save, X,
  Clock, AlertCircle, ChevronRight, Copy, Check,
  FileText, BookOpen, Target, MessageSquare, Image, Brain,
  Wand2, PlusSquare, ChevronDown,
} from 'lucide-react';

const API = '/api';

const STATUS_META = {
  pending_review: { label: 'Pending Review', color: 'bg-amber-500/20 text-amber-300 border-amber-500/30',  dot: 'bg-amber-400'   },
  approved:       { label: 'Approved',        color: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30', dot: 'bg-emerald-400' },
  rejected:       { label: 'Rejected',        color: 'bg-red-500/20 text-red-300 border-red-500/30',      dot: 'bg-red-400'     },
  published:      { label: 'Published',       color: 'bg-blue-500/20 text-blue-300 border-blue-500/30',   dot: 'bg-blue-400'    },
};

const TYPE_META = {
  blog:          { label: 'Blog',        icon: FileText,      color: 'badge-blue'   },
  documentation: { label: 'Docs',        icon: BookOpen,      color: 'badge-purple' },
  landing_page:  { label: 'Landing',     icon: Target,        color: 'badge-green'  },
  faq_answer:    { label: 'FAQ Answer',  icon: MessageSquare, color: 'badge-amber'  },
};

const CONTENT_TYPES = [
  { value: 'blog',          label: 'Blog Post',      icon: FileText },
  { value: 'documentation', label: 'Documentation',  icon: BookOpen },
  { value: 'landing_page',  label: 'Landing Page',   icon: Target   },
  { value: 'faq_answer',    label: 'FAQ Answer',     icon: MessageSquare },
];

// Pipeline columns
const COLUMNS = ['pending_review', 'approved', 'published', 'rejected'];

export default function ContentPipeline() {
  const [drafts, setDrafts]         = useState([]);
  const [loading, setLoading]       = useState(true);
  const [filter, setFilter]         = useState('all');
  const [selected, setSelected]     = useState(null); // detail panel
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
    setActionLoading(p => ({ ...p, [id+action]: true }));
    try {
      await axios.post(`${API}/drafts/${id}/${action}`, body);
      load();
      if (selected?.id === id) {
        const { data } = await axios.get(`${API}/drafts/${id}`);
        setSelected(data);
      }
    } catch(e) {
      alert(e.response?.data?.error || `${action} failed`);
    } finally {
      setActionLoading(p => ({ ...p, [id+action]: false }));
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

  // Group by status for pipeline view
  const grouped = {};
  for (const col of COLUMNS) grouped[col] = drafts.filter(d => d.status === col);

  const filtered = filter === 'all' ? drafts : drafts.filter(d => d.status === filter);
  const counts   = {};
  for (const col of COLUMNS) counts[col] = grouped[col]?.length || 0;

  return (
    <div className="p-6 space-y-6 animate-slide-up">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <GitBranch size={24} className="text-emerald-400" /> Content Pipeline
          </h1>
          <p className="text-slate-400 text-sm mt-1">Draft → Review → Approve → Publish to WordPress</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="btn-primary">
          <Sparkles size={16}/> Generate New Draft
        </button>
      </div>

      {/* Status summary */}
      <div className="grid grid-cols-4 gap-3">
        {COLUMNS.map(col => {
          const meta = STATUS_META[col];
          return (
            <button key={col} onClick={() => setFilter(filter === col ? 'all' : col)}
              className={`card text-left transition-all hover:border-slate-600 ${filter===col ? 'ring-2 ring-brand-500' : ''}`}>
              <div className="flex items-center gap-2 mb-1">
                <span className={`w-2 h-2 rounded-full ${meta.dot}`}/>
                <span className="text-xs text-slate-400 font-medium">{meta.label}</span>
              </div>
              <p className="text-2xl font-bold text-white">{counts[col]}</p>
            </button>
          );
        })}
      </div>

      <div className={`flex gap-4 ${selected ? '' : ''}`}>
        {/* Draft list */}
        <div className={`${selected ? 'w-80 shrink-0' : 'flex-1'}`}>
          {loading ? (
            <div className="space-y-2">{Array(4).fill(0).map((_,i)=><div key={i} className="card shimmer h-24"/>)}</div>
          ) : filtered.length === 0 ? (
            <div className="card text-center py-16 text-slate-500">
              <GitBranch size={32} className="mx-auto mb-3 text-slate-700"/>
              <p className="font-medium">No drafts yet</p>
              <p className="text-xs mt-1">Click "Generate New Draft" to create your first AI-generated post</p>
            </div>
          ) : (
            <div className="space-y-2">
              {filtered.map(draft => {
                const typeMeta   = TYPE_META[draft.content_type] || TYPE_META.blog;
                const statusMeta = STATUS_META[draft.status] || STATUS_META.pending_review;
                const isSelected = selected?.id === draft.id;
                return (
                  <div key={draft.id}
                    onClick={() => openDraft(draft.id)}
                    className={`card cursor-pointer hover:border-slate-600 transition-all ${isSelected ? 'border-brand-500 bg-brand-500/5' : ''}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <span className={typeMeta.color}><typeMeta.icon size={10} className="inline mr-0.5"/>{typeMeta.label}</span>
                          <span className={`badge border text-xs ${statusMeta.color}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot} mr-1`}/>
                            {statusMeta.label}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-slate-100 truncate">{draft.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">{draft.content_preview}</p>
                        <p className="text-xs text-slate-600 mt-1">{new Date(draft.updated_at).toLocaleDateString()}</p>
                      </div>
                      <ChevronRight size={14} className={`shrink-0 mt-1 ${isSelected ? 'text-brand-400' : 'text-slate-600'}`}/>
                    </div>

                    {/* Quick action buttons */}
                    {!selected && (
                      <div className="flex items-center gap-1 mt-3 pt-3 border-t border-slate-800">
                        {draft.status === 'pending_review' && (
                          <>
                            <button onClick={e=>{e.stopPropagation();handleAction(draft.id,'approve')}} disabled={actionLoading[draft.id+'approve']} className="btn-primary py-1 text-xs flex-1 justify-center">
                              {actionLoading[draft.id+'approve'] ? <RefreshCw size={11} className="animate-spin"/> : <CheckCircle size={11}/>} Approve
                            </button>
                            <button onClick={e=>{e.stopPropagation();handleAction(draft.id,'reject')}} className="btn-secondary py-1 text-xs flex-1 justify-center">
                              <XCircle size={11}/> Reject
                            </button>
                          </>
                        )}
                        {draft.status === 'approved' && (
                          <button onClick={e=>{e.stopPropagation();handleAction(draft.id,'publish')}} disabled={actionLoading[draft.id+'publish']} className="btn-primary py-1 text-xs w-full justify-center bg-emerald-600 hover:bg-emerald-700">
                            {actionLoading[draft.id+'publish'] ? <RefreshCw size={11} className="animate-spin"/> : <Globe size={11}/>} Publish to WordPress
                          </button>
                        )}
                        {draft.status === 'published' && draft.wp_post_url && (
                          <a href={draft.wp_post_url} target="_blank" rel="noopener noreferrer" onClick={e=>e.stopPropagation()} className="btn-secondary py-1 text-xs w-full justify-center">
                            <Globe size={11}/> View on WordPress
                          </a>
                        )}
                        <button onClick={e=>{e.stopPropagation();handleDelete(draft.id)}} className="btn-ghost py-1 text-red-400 px-2">
                          <Trash2 size={11}/>
                        </button>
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

      {showCreate && <CreateDraftModal onClose={() => setShowCreate(false)} onCreated={() => { load(); setShowCreate(false); }} />}
    </div>
  );
}

// ── Draft detail panel ────────────────────────
function DraftDetail({ draft, onClose, onAction, onDelete, actionLoading, onRefresh }) {
  const [tab, setTab]         = useState('preview');
  const [editing, setEditing] = useState(false);
  const [editContent, setEditContent] = useState(draft.content || '');
  const [notes, setNotes]     = useState(draft.admin_notes || '');
  const [saving, setSaving]   = useState(false);
  const [copied, setCopied]   = useState(false);
  const [imageUrl, setImageUrl]       = useState(draft.image_url || null);
  const [imgCredit, setImgCredit]     = useState('');
  const [generatingImg, setGenImg]    = useState(false);
  const [insertingImgs, setInsertImgs] = useState(false);
  const [insertMsg, setInsertMsg]     = useState(null);

  // ── AI Fix state ──────────────────────────────
  const [fixInstruction, setFixInstruction] = useState('');
  const [fixSection, setFixSection]         = useState('');
  const [applyingFix, setApplyingFix]       = useState(false);
  const [fixMsg, setFixMsg]                 = useState(null);

  // ── Add Section state ─────────────────────────
  const [newSecTitle, setNewSecTitle]   = useState('');
  const [newSecDesc, setNewSecDesc]     = useState('');
  const [newSecAfter, setNewSecAfter]   = useState('');
  const [addingSection, setAddingSection] = useState(false);
  const [secMsg, setSecMsg]             = useState(null);

  // ── Sync imageUrl & editContent when draft changes (e.g. after generate-image) ──
  useEffect(() => {
    setImageUrl(draft.image_url || null);
  }, [draft.id, draft.image_url]);

  useEffect(() => {
    setEditContent(draft.content || '');
  }, [draft.id]);

  // Extract H2 headings from draft content for section picker
  const headings = (draft.content || '')
    .split('\n')
    .filter(l => /^##\s/.test(l))
    .map(l => l.replace(/^##\s*/, '').trim());

  const statusMeta = STATUS_META[draft.status] || STATUS_META.pending_review;
  const typeMeta   = TYPE_META[draft.content_type] || TYPE_META.blog;

  async function applyAIFix() {
    if (!fixInstruction.trim()) return;
    setApplyingFix(true); setFixMsg(null);
    try {
      const { data } = await axios.post(`${API}/drafts/${draft.id}/ai-correct`, {
        instruction: fixInstruction, selectedSection: fixSection,
      });
      setFixMsg({ type: 'ok', text: data.message || 'Correction applied!' });
      setFixInstruction(''); setFixSection('');
      onRefresh();
    } catch(e) {
      setFixMsg({ type: 'err', text: e.response?.data?.error || 'Correction failed' });
    } finally { setApplyingFix(false); }
  }

  async function applyAddSection() {
    if (!newSecTitle.trim()) return;
    setAddingSection(true); setSecMsg(null);
    try {
      const { data } = await axios.post(`${API}/drafts/${draft.id}/add-section`, {
        sectionTitle: newSecTitle, description: newSecDesc, insertAfter: newSecAfter,
      });
      setSecMsg({ type: 'ok', text: data.message || 'Section added!' });
      setNewSecTitle(''); setNewSecDesc(''); setNewSecAfter('');
      onRefresh();
    } catch(e) {
      setSecMsg({ type: 'err', text: e.response?.data?.error || 'Adding section failed' });
    } finally { setAddingSection(false); }
  }

  async function saveEdit() {
    setSaving(true);
    await axios.patch(`${API}/drafts/${draft.id}`, { content: editContent, admin_notes: notes });
    setSaving(false); setEditing(false); onRefresh();
  }

  async function copy() {
    await navigator.clipboard.writeText(draft.content || '');
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  }

  async function generateImage() {
    setGenImg(true);
    try {
      const { data } = await axios.post(`${API}/drafts/${draft.id}/generate-image`);
      setImageUrl(data.image_url);
      setImgCredit(data.credit || '');
    } catch(e) { alert(e.response?.data?.error || 'Image generation failed'); }
    finally { setGenImg(false); }
  }

  async function insertInlineImages() {
    setInsertImgs(true); setInsertMsg(null);
    try {
      const { data } = await axios.post(`${API}/drafts/${draft.id}/insert-images`);
      setInsertMsg({ type: 'ok', text: data.message || `Images inserted!` });
      onRefresh();
    } catch(e) {
      setInsertMsg({ type: 'err', text: e.response?.data?.error || 'Insert images failed' });
    } finally { setInsertImgs(false); }
  }

  return (
    <div className="flex-1 card space-y-4 overflow-hidden">
      {/* Header */}
      <div className="flex items-start gap-3 pb-3 border-b border-slate-800">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className={typeMeta.color}><typeMeta.icon size={10} className="inline mr-0.5"/>{typeMeta.label}</span>
            <span className={`badge border text-xs ${statusMeta.color}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot} mr-1`}/>
              {statusMeta.label}
            </span>
          </div>
          <h2 className="font-bold text-white">{draft.title}</h2>
          {draft.feature_context && <p className="text-xs text-slate-500 mt-0.5">Context: {draft.feature_context}</p>}
        </div>
        <button onClick={onClose} className="btn-ghost shrink-0"><X size={14}/></button>
      </div>

      {/* Blog Hero Image */}
      <div className="space-y-2">
        {imageUrl ? (
          <div className="relative rounded-xl overflow-hidden border border-slate-700/50 group">
            <img src={imageUrl} alt="Blog hero" className="w-full h-40 object-cover"/>
            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-all flex items-center justify-center opacity-0 group-hover:opacity-100">
              <button onClick={generateImage} disabled={generatingImg} className="btn-secondary text-xs py-1.5 backdrop-blur-sm">
                {generatingImg ? <RefreshCw size={12} className="animate-spin"/> : <Image size={12}/>} Regenerate
              </button>
            </div>
            {imgCredit && <p className="absolute bottom-1 right-2 text-[9px] text-white/50">{imgCredit}</p>}
          </div>
        ) : (
          <button onClick={generateImage} disabled={generatingImg}
            className="w-full h-28 rounded-xl border border-dashed border-slate-700 flex flex-col items-center justify-center gap-2 text-slate-500 hover:border-brand-500/50 hover:text-brand-400 transition-all">
            {generatingImg
              ? <><RefreshCw size={20} className="animate-spin text-brand-400"/><span className="text-xs">Finding the perfect image…</span></>
              : <><Image size={20}/><span className="text-xs font-medium">Generate Blog Image (free)</span><span className="text-[10px]">Pexels stock photos — no cost</span></>}
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 flex-wrap">
        {['preview','raw'].map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`text-xs px-3 py-1.5 rounded font-medium ${tab===t ? 'bg-brand-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}>
            {t === 'preview' ? 'Preview' : 'Markdown'}
          </button>
        ))}
        <button onClick={() => setTab('notes')}
          className={`text-xs px-3 py-1.5 rounded font-medium ${tab==='notes' ? 'bg-brand-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}>
          Notes
        </button>
        {draft.status !== 'published' && (
          <button onClick={() => setTab('ai-fix')}
            className={`text-xs px-3 py-1.5 rounded font-medium flex items-center gap-1 ${tab==='ai-fix' ? 'bg-purple-600 text-white' : 'text-purple-400 hover:text-purple-200'}`}>
            <Wand2 size={10}/> AI Fix
          </button>
        )}
        <div className="ml-auto flex gap-1">
          <button onClick={copy} className="btn-secondary py-1 text-xs">
            {copied ? <><Check size={11} className="text-emerald-400"/>Copied</> : <><Copy size={11}/>Copy</>}
          </button>
          {!editing && draft.status !== 'published' && tab !== 'ai-fix' && (
            <button onClick={() => { setEditContent(draft.content||''); setEditing(true); setTab('raw'); }} className="btn-secondary py-1 text-xs">
              <Edit3 size={11}/> Edit
            </button>
          )}
          {editing && (
            <>
              <button onClick={saveEdit} disabled={saving} className="btn-primary py-1 text-xs">
                {saving ? <RefreshCw size={11} className="animate-spin"/> : <Save size={11}/>} Save
              </button>
              <button onClick={() => setEditing(false)} className="btn-ghost py-1 text-xs"><X size={11}/></button>
            </>
          )}
        </div>
      </div>

      {/* Content */}
      <div className="overflow-y-auto max-h-[55vh]">
        {tab === 'preview' && <div className="prose-dark"><ReactMarkdown>{draft.content||''}</ReactMarkdown></div>}
        {tab === 'raw' && (
          editing
            ? <textarea className="textarea font-mono text-xs h-72 w-full" value={editContent} onChange={e => setEditContent(e.target.value)}/>
            : <pre className="text-xs font-mono text-slate-300 whitespace-pre-wrap leading-relaxed">{draft.content}</pre>
        )}
        {tab === 'notes' && (
          <div className="space-y-2">
            <label className="label">Admin Notes</label>
            <textarea className="textarea h-24 text-sm" placeholder="Add review notes, feedback, or approval comments…" value={notes} onChange={e => setNotes(e.target.value)}/>
            <button onClick={async () => { await axios.patch(`${API}/drafts/${draft.id}`, { admin_notes: notes }); onRefresh(); }} className="btn-secondary text-xs">
              <Save size={11}/> Save Notes
            </button>
            {draft.wp_post_url && (
              <div className="bg-blue-500/10 border border-blue-500/20 rounded p-2 text-xs">
                <p className="text-blue-400 font-semibold mb-0.5">Published on WordPress</p>
                <a href={draft.wp_post_url} target="_blank" rel="noopener noreferrer" className="text-blue-300 underline break-all">{draft.wp_post_url}</a>
              </div>
            )}
          </div>
        )}

        {/* ── AI Fix Tab ─────────────────────────────────── */}
        {tab === 'ai-fix' && (
          <div className="space-y-5">
            {/* Correction panel */}
            <div className="bg-purple-500/10 border border-purple-500/20 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Wand2 size={14} className="text-purple-400"/>
                <h3 className="text-sm font-semibold text-purple-300">Correct Existing Content</h3>
              </div>
              <p className="text-xs text-slate-400">Describe what needs fixing — the AI will rewrite only the relevant parts.</p>

              <div>
                <label className="label text-xs">Instruction *</label>
                <textarea
                  className="textarea text-sm h-20"
                  placeholder="e.g. Make the introduction shorter and punchier. Fix the CTA to focus on free trial sign-up. Rewrite the 'How It Works' section to be more technical."
                  value={fixInstruction}
                  onChange={e => setFixInstruction(e.target.value)}
                />
              </div>

              {headings.length > 0 && (
                <div>
                  <label className="label text-xs">Target Section (optional — leave blank to apply globally)</label>
                  <select className="input text-sm" value={fixSection} onChange={e => setFixSection(e.target.value)}>
                    <option value="">— Apply to entire document —</option>
                    {headings.map(h => <option key={h} value={h}>{h}</option>)}
                  </select>
                </div>
              )}

              {fixMsg && (
                <div className={`text-xs px-3 py-2 rounded-lg ${fixMsg.type === 'ok' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-red-500/10 text-red-400 border border-red-500/20'}`}>
                  {fixMsg.text}
                </div>
              )}

              <button
                onClick={applyAIFix}
                disabled={applyingFix || !fixInstruction.trim()}
                className="btn-primary text-sm w-full justify-center bg-purple-600 hover:bg-purple-700 disabled:opacity-50">
                {applyingFix
                  ? <><RefreshCw size={13} className="animate-spin"/> Applying correction…</>
                  : <><Wand2 size={13}/> Apply AI Correction</>}
              </button>
            </div>

            {/* Add section panel */}
            <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-2">
                <PlusSquare size={14} className="text-blue-400"/>
                <h3 className="text-sm font-semibold text-blue-300">Add New Section</h3>
              </div>
              <p className="text-xs text-slate-400">AI will write a new section and insert it at the right place.</p>

              <div>
                <label className="label text-xs">Section Title *</label>
                <input
                  className="input text-sm"
                  placeholder="e.g. Pricing Plans, Security & Compliance, Getting Started"
                  value={newSecTitle}
                  onChange={e => setNewSecTitle(e.target.value)}
                />
              </div>

              <div>
                <label className="label text-xs">What should it cover? (optional)</label>
                <textarea
                  className="textarea text-sm h-16"
                  placeholder="e.g. Compare our three pricing tiers: Starter ($29), Growth ($79), Enterprise (custom). Focus on value for SMBs."
                  value={newSecDesc}
                  onChange={e => setNewSecDesc(e.target.value)}
                />
              </div>

              {headings.length > 0 && (
                <div>
                  <label className="label text-xs">Insert after section (optional — blank = end of document)</label>
                  <select className="input text-sm" value={newSecAfter} onChange={e => setNewSecAfter(e.target.value)}>
                    <option value="">— Append at end —</option>
                    {headings.map(h => <option key={h} value={h}>After: {h}</option>)}
                  </select>
                </div>
              )}

              {secMsg && (
                <div className={`text-xs px-3 py-2 rounded-lg ${secMsg.type === 'ok' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-red-500/10 text-red-400 border border-red-500/20'}`}>
                  {secMsg.text}
                </div>
              )}

              <button
                onClick={applyAddSection}
                disabled={addingSection || !newSecTitle.trim()}
                className="btn-primary text-sm w-full justify-center disabled:opacity-50">
                {addingSection
                  ? <><RefreshCw size={13} className="animate-spin"/> Writing section…</>
                  : <><PlusSquare size={13}/> Add Section</>}
              </button>
            </div>

            {/* Insert inline images */}
            <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Image size={14} className="text-amber-400"/>
                <h3 className="text-sm font-semibold text-amber-300">Insert Images in Content</h3>
              </div>
              <p className="text-xs text-slate-400">
                Automatically adds a relevant free stock photo after each H2 section heading in this draft.
              </p>
              {insertMsg && (
                <div className={`text-xs px-3 py-2 rounded-lg ${insertMsg.type === 'ok' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-red-500/10 text-red-400 border border-red-500/20'}`}>
                  {insertMsg.text}
                </div>
              )}
              {headings.length === 0 && (
                <p className="text-xs text-slate-500 italic">No H2 sections detected in this draft.</p>
              )}
              <button
                onClick={insertInlineImages}
                disabled={insertingImgs || headings.length === 0}
                className="btn-secondary text-sm w-full justify-center disabled:opacity-50">
                {insertingImgs
                  ? <><RefreshCw size={13} className="animate-spin"/> Inserting images…</>
                  : <><Image size={13}/> Insert Section Images ({headings.length} sections)</>}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Action buttons */}
      <div className="pt-3 border-t border-slate-800 flex gap-2 flex-wrap">
        {draft.status === 'pending_review' && (
          <>
            <button onClick={() => onAction(draft.id,'approve')} disabled={actionLoading[draft.id+'approve']} className="btn-primary flex-1 justify-center">
              {actionLoading[draft.id+'approve'] ? <RefreshCw size={14} className="animate-spin"/> : <CheckCircle size={14}/>} Approve
            </button>
            <button onClick={() => onAction(draft.id,'reject')} className="btn-secondary flex-1 justify-center">
              <XCircle size={14}/> Reject
            </button>
          </>
        )}
        {draft.status === 'approved' && (
          <button onClick={() => onAction(draft.id,'publish')} disabled={actionLoading[draft.id+'publish']} className="btn-primary flex-1 justify-center bg-emerald-600 hover:bg-emerald-700">
            {actionLoading[draft.id+'publish'] ? <RefreshCw size={14} className="animate-spin"/> : <Globe size={14}/>} Publish to WordPress
          </button>
        )}
        {draft.status === 'rejected' && (
          <button onClick={() => onAction(draft.id,'approve')} className="btn-secondary flex-1 justify-center">
            <CheckCircle size={14}/> Re-Approve
          </button>
        )}
        <button onClick={() => onDelete(draft.id)} className="btn-ghost text-red-400 px-3"><Trash2 size={14}/></button>
      </div>
    </div>
  );
}

// ── Create draft modal ────────────────────────
function CreateDraftModal({ onClose, onCreated }) {
  const [form, setForm] = useState({ productName:'', features:'', targetAudience:'', contentType:'blog', tone:'', featureContext:'' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [productCfg, setProductCfg] = useState(null);

  useEffect(() => {
    axios.get(`${API}/product`).then(({ data }) => {
      setProductCfg(data);
      if (data.name) setForm(p => ({ ...p, productName: data.name, features: data.features || '', targetAudience: data.target_audience || '' }));
    }).catch(() => {});
  }, []);

  async function create() {
    if (!form.productName || !form.features || !form.targetAudience) { setError('Product name, features, and audience are required'); return; }
    setLoading(true); setError('');
    try {
      await axios.post(`${API}/drafts`, form);
      onCreated();
    } catch(e) { setError(e.response?.data?.error || 'Generation failed'); }
    finally { setLoading(false); }
  }

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="card w-full max-w-lg space-y-4 animate-slide-up max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white flex items-center gap-2"><Sparkles size={18} className="text-brand-400"/> Generate Draft</h2>
          <button onClick={onClose} className="btn-ghost"><X size={16}/></button>
        </div>
        {productCfg?.name && <div className="text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 rounded-lg">Using product config: <strong>{productCfg.name}</strong></div>}
        {error && <div className="text-xs text-red-400 bg-red-500/10 px-3 py-2 rounded-lg">{error}</div>}

        <div>
          <label className="label">Content Type</label>
          <div className="grid grid-cols-2 gap-2">
            {CONTENT_TYPES.map(t => (
              <button key={t.value} onClick={() => setForm(p=>({...p,contentType:t.value}))}
                className={`p-2.5 rounded-lg border text-left transition-all ${form.contentType===t.value ? 'border-brand-500 bg-brand-500/10' : 'border-slate-700 bg-slate-800/50 hover:border-slate-600'}`}>
                <t.icon size={14} className="mb-1 text-slate-400"/>
                <p className="text-xs font-semibold text-slate-200">{t.label}</p>
              </button>
            ))}
          </div>
        </div>
        <div><label className="label">Product Name *</label><input className="input" value={form.productName} onChange={e=>setForm(p=>({...p,productName:e.target.value}))}/></div>
        <div><label className="label">Features / Details *</label><textarea className="textarea h-20" value={form.features} onChange={e=>setForm(p=>({...p,features:e.target.value}))}/></div>
        <div><label className="label">Target Audience *</label><input className="input" value={form.targetAudience} onChange={e=>setForm(p=>({...p,targetAudience:e.target.value}))}/></div>
        <div><label className="label">Feature Context (optional)</label><input className="input" placeholder="e.g. Announcing the new CSV export feature" value={form.featureContext} onChange={e=>setForm(p=>({...p,featureContext:e.target.value}))}/></div>

        <div className="bg-purple-500/10 border border-purple-500/20 rounded-lg p-2.5 text-xs text-slate-400 flex items-start gap-2">
          <Sparkles size={11} className="text-purple-400 mt-0.5 shrink-0"/>
          Content will be generated using your WordPress style profile + knowledge base, then saved as a draft for your review.
        </div>

        <div className="flex gap-3">
          <button onClick={onClose} className="btn-secondary flex-1 justify-center">Cancel</button>
          <button onClick={create} disabled={loading} className="btn-primary flex-1 justify-center">
            {loading ? <><RefreshCw size={14} className="animate-spin"/> Generating…</> : <><Sparkles size={14}/>Generate Draft</>}
          </button>
        </div>
      </div>
    </div>
  );
}
