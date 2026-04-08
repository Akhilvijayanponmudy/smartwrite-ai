/**
 * Writers.jsx — Writer Profiles Manager
 * Create writers, add blog URLs, run Skill Up to extract their voice fingerprint
 */
import { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  User, Plus, Trash2, RefreshCw, CheckCircle2, AlertCircle,
  Clock, ExternalLink, X, ChevronDown, ChevronRight, Sparkles,
  BookOpen, Pen, Save, Globe, Download,
} from 'lucide-react';

const AVATAR_COLORS = [
  { id: 'brand',   label: 'Blue',   cls: 'bg-brand-500'   },
  { id: 'purple',  label: 'Purple', cls: 'bg-purple-500'  },
  { id: 'emerald', label: 'Green',  cls: 'bg-emerald-500' },
  { id: 'orange',  label: 'Orange', cls: 'bg-orange-500'  },
  { id: 'rose',    label: 'Pink',   cls: 'bg-rose-500'    },
  { id: 'sky',     label: 'Sky',    cls: 'bg-sky-500'     },
];
const avatarCls = id => AVATAR_COLORS.find(c => c.id === id)?.cls || 'bg-brand-500';

// ── Avatar initials ───────────────────────────────────────────────
function Avatar({ name, color, size = 'md' }) {
  const initials = name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
  const sz = size === 'sm' ? 'w-8 h-8 text-xs' : size === 'lg' ? 'w-14 h-14 text-xl' : 'w-10 h-10 text-sm';
  return (
    <div className={`${sz} ${avatarCls(color)} rounded-full flex items-center justify-center font-bold text-white flex-shrink-0`}>
      {initials}
    </div>
  );
}

// ── Skill-up status badge ─────────────────────────────────────────
function StatusBadge({ status }) {
  const map = {
    pending:  { cls: 'bg-slate-700/60 text-slate-400',  icon: <Clock size={10}/>,        label: 'Not trained' },
    learning: { cls: 'bg-yellow-500/20 text-yellow-400', icon: <RefreshCw size={10} className="animate-spin"/>, label: 'Learning…' },
    ready:    { cls: 'bg-emerald-500/20 text-emerald-400', icon: <CheckCircle2 size={10}/>, label: 'Voice ready' },
    error:    { cls: 'bg-red-500/20 text-red-400',      icon: <AlertCircle size={10}/>,  label: 'Error' },
  };
  const s = map[status] || map.pending;
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-medium ${s.cls}`}>
      {s.icon}{s.label}
    </span>
  );
}

// ── Writer Card ───────────────────────────────────────────────────
function WriterCard({ writer, onSkillUp, onEdit, onDelete, skillUpLoading }) {
  const [expanded, setExpanded] = useState(false);
  const sp = writer.style_profile;

  return (
    <div className="card">
      {/* Header */}
      <div className="flex items-start gap-3">
        <Avatar name={writer.name} color={writer.avatar_color}/>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-semibold text-white text-sm truncate">{writer.name}</h3>
            <StatusBadge status={writer.skill_up_status}/>
          </div>
          {writer.bio && <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{writer.bio}</p>}
          <p className="text-[10px] text-slate-600 mt-0.5">
            {writer.blog_urls?.length || 0} blog URL{writer.blog_urls?.length !== 1 ? 's' : ''} added
            {writer.posts_analyzed > 0 && ` · ${writer.posts_analyzed} posts analysed`}
            {writer.skill_up_at && ` · trained ${new Date(writer.skill_up_at).toLocaleDateString()}`}
          </p>
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <button onClick={() => onSkillUp(writer)}
            disabled={skillUpLoading || !writer.blog_urls?.length}
            title={!writer.blog_urls?.length ? 'Add blog URLs first' : 'Run Skill Up'}
            className={`flex items-center gap-1.5 text-[11px] px-2.5 py-1.5 rounded-md font-medium transition-all
              ${skillUpLoading
                ? 'bg-yellow-500/20 text-yellow-400 cursor-wait'
                : !writer.blog_urls?.length
                  ? 'bg-slate-700/40 text-slate-600 cursor-not-allowed'
                  : 'bg-brand-500/20 text-brand-400 hover:bg-brand-500/30 border border-brand-500/30'}`}>
            {skillUpLoading
              ? <><RefreshCw size={11} className="animate-spin"/>Learning…</>
              : <><Sparkles size={11}/>Skill Up</>}
          </button>
          <button onClick={() => onEdit(writer)}
            className="p-1.5 text-slate-500 hover:text-slate-300 hover:bg-slate-700/50 rounded-md transition-colors">
            <Pen size={13}/>
          </button>
          <button onClick={() => onDelete(writer.id)}
            className="p-1.5 text-slate-600 hover:text-red-400 hover:bg-red-500/10 rounded-md transition-colors">
            <Trash2 size={13}/>
          </button>
        </div>
      </div>

      {/* Error message */}
      {writer.skill_up_status === 'error' && writer.skill_up_error && (
        <div className="mt-3 rounded-lg bg-red-500/10 border border-red-500/20 px-3 py-2 text-xs text-red-400 flex items-start gap-2">
          <AlertCircle size={12} className="mt-0.5 flex-shrink-0"/>
          {writer.skill_up_error}
        </div>
      )}

      {/* Style Profile preview */}
      {sp && (
        <div className="mt-3 border-t border-slate-700/50 pt-3">
          <button onClick={() => setExpanded(e => !e)}
            className="flex items-center gap-1.5 text-[11px] text-brand-400 hover:text-brand-300 font-medium">
            {expanded ? <ChevronDown size={12}/> : <ChevronRight size={12}/>}
            View Voice Fingerprint
          </button>
          {expanded && (
            <div className="mt-2 space-y-2">
              {[
                ['Sentence Style',   sp.sentence_style],
                ['Paragraph Rhythm', sp.paragraph_rhythm],
                ['Section Opening',  sp.section_opening],
                ['Section Closing',  sp.section_closing],
                ['Example Style',    sp.example_style],
                ['Tone',             sp.tone],
                ['Hook Style',       sp.hook_style],
              ].filter(([,v]) => v).map(([label, value]) => (
                <div key={label} className="flex gap-2 text-xs">
                  <span className="text-slate-500 flex-shrink-0 w-28">{label}</span>
                  <span className="text-slate-300 leading-relaxed">{value}</span>
                </div>
              ))}
              {sp.signature_phrases?.length > 0 && (
                <div className="flex gap-2 text-xs">
                  <span className="text-slate-500 flex-shrink-0 w-28">Signature Phrases</span>
                  <div className="flex flex-wrap gap-1">
                    {sp.signature_phrases.map((p, i) => (
                      <span key={i} className="bg-brand-500/10 text-brand-400 border border-brand-500/20 px-1.5 py-0.5 rounded text-[10px]">{p}</span>
                    ))}
                  </div>
                </div>
              )}
              {sp.avoid_patterns?.length > 0 && (
                <div className="flex gap-2 text-xs">
                  <span className="text-slate-500 flex-shrink-0 w-28">Never Does</span>
                  <div className="flex flex-wrap gap-1">
                    {sp.avoid_patterns.map((p, i) => (
                      <span key={i} className="bg-red-500/10 text-red-400 border border-red-500/20 px-1.5 py-0.5 rounded text-[10px]">{p}</span>
                    ))}
                  </div>
                </div>
              )}
              {sp.sample_opening && (
                <div className="mt-2 rounded-lg bg-slate-800/40 border border-slate-700/50 p-3">
                  <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1">Voice Sample</p>
                  <p className="text-xs text-slate-300 italic leading-relaxed">"{sp.sample_opening}"</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Blog URLs list */}
      {writer.blog_urls?.length > 0 && (
        <div className="mt-3 border-t border-slate-700/50 pt-3">
          <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1.5">Training URLs</p>
          <div className="space-y-1">
            {writer.blog_urls.map((url, i) => (
              <div key={i} className="flex items-center gap-1.5 text-[11px]">
                <BookOpen size={10} className="text-slate-600 flex-shrink-0"/>
                <a href={url} target="_blank" rel="noreferrer"
                  className="text-slate-400 hover:text-brand-400 truncate flex-1">{url}</a>
                <ExternalLink size={9} className="text-slate-600 flex-shrink-0"/>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Writer Form Modal ─────────────────────────────────────────────
function WriterFormModal({ writer, onSave, onClose }) {
  const editing = !!writer;
  const [name,    setName]    = useState(writer?.name || '');
  const [bio,     setBio]     = useState(writer?.bio || '');
  const [color,   setColor]   = useState(writer?.avatar_color || 'brand');
  const [urls,    setUrls]    = useState((writer?.blog_urls || []).join('\n'));
  const [saving,  setSaving]  = useState(false);
  const [error,   setError]   = useState('');

  async function handleSave() {
    if (!name.trim()) { setError('Name is required'); return; }
    setSaving(true); setError('');
    try {
      const blog_urls = urls.split('\n').map(u => u.trim()).filter(Boolean);
      await onSave({ name: name.trim(), bio: bio.trim(), avatar_color: color, blog_urls });
      onClose();
    } catch(e) {
      setError(e.response?.data?.error || e.message);
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-slate-900 border border-slate-700/60 rounded-xl w-full max-w-lg shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700/60">
          <h2 className="font-semibold text-white text-sm">{editing ? 'Edit Writer' : 'New Writer Profile'}</h2>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-300 transition-colors"><X size={16}/></button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Avatar color picker */}
          <div>
            <label className="label">Avatar Color</label>
            <div className="flex gap-2 mt-1">
              {AVATAR_COLORS.map(c => (
                <button key={c.id} onClick={() => setColor(c.id)}
                  className={`w-7 h-7 rounded-full ${c.cls} transition-all ${color === c.id ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-900 scale-110' : 'opacity-60 hover:opacity-100'}`}/>
              ))}
            </div>
          </div>

          {/* Preview */}
          <div className="flex items-center gap-3 bg-slate-800/40 rounded-lg px-3 py-2.5">
            <Avatar name={name || 'Writer'} color={color} size="md"/>
            <div>
              <p className="text-sm font-medium text-white">{name || 'Writer Name'}</p>
              <p className="text-xs text-slate-500">{bio || 'Bio goes here'}</p>
            </div>
          </div>

          <div>
            <label className="label">Full Name <span className="text-red-400">*</span></label>
            <input className="input" placeholder="e.g. Sarah Mitchell" value={name} onChange={e => setName(e.target.value)}/>
          </div>
          <div>
            <label className="label">Bio / Role <span className="text-slate-600 font-normal normal-case">(optional)</span></label>
            <input className="input" placeholder="e.g. Senior SEO Content Writer" value={bio} onChange={e => setBio(e.target.value)}/>
          </div>

          <div>
            <label className="label">
              Blog Post URLs for Voice Training
              <span className="text-slate-600 font-normal normal-case ml-1">(one per line, min 3 recommended)</span>
            </label>
            <textarea className="textarea h-32 font-mono text-xs"
              placeholder={"https://blog.example.com/post-1\nhttps://blog.example.com/post-2\nhttps://blog.example.com/post-3"}
              value={urls} onChange={e => setUrls(e.target.value)}/>
            <p className="text-[10px] text-slate-600 mt-1">
              Paste URLs of articles written by this person. AI will read them and extract their writing fingerprint.
              At least 3 articles is recommended for accurate voice matching.
            </p>
          </div>

          {error && (
            <div className="rounded-lg bg-red-500/10 border border-red-500/20 px-3 py-2 text-xs text-red-400">{error}</div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-700/60">
          <button onClick={onClose} className="btn-secondary text-sm">Cancel</button>
          <button onClick={handleSave} disabled={saving} className="btn-primary text-sm">
            {saving ? <><RefreshCw size={13} className="animate-spin"/>Saving…</> : <><Save size={13}/>{editing ? 'Save Changes' : 'Create Writer'}</>}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main Writers Page ─────────────────────────────────────────────
export default function Writers() {
  const [writers,      setWriters]      = useState([]);
  const [loading,      setLoading]      = useState(true);
  const [skillUpId,    setSkillUpId]    = useState(null);
  const [showModal,    setShowModal]    = useState(false);
  const [editingWriter,setEditingWriter]= useState(null);
  const [toast,        setToast]        = useState(null);
  const [importing,    setImporting]    = useState(false);
  const [importResult, setImportResult] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const loadWriters = useCallback(async () => {
    try {
      const { data } = await axios.get('/api/writers');
      setWriters(data.writers || []);
    } catch(e) {
      showToast('Failed to load writers', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadWriters(); }, [loadWriters]);

  async function handleCreate(payload) {
    const { data } = await axios.post('/api/writers', payload);
    setWriters(w => [data.writer, ...w]);
    showToast(`Writer "${data.writer.name}" created`);
  }

  async function handleUpdate(payload) {
    const { data } = await axios.patch(`/api/writers/${editingWriter.id}`, payload);
    setWriters(w => w.map(x => x.id === data.writer.id ? data.writer : x));
    showToast('Writer updated');
  }

  async function handleDelete(id) {
    if (!window.confirm('Delete this writer profile? This cannot be undone.')) return;
    await axios.delete(`/api/writers/${id}`);
    setWriters(w => w.filter(x => x.id !== id));
    showToast('Writer deleted');
  }

  async function handleImportFromWP() {
    if (importing) return;
    setImporting(true); setImportResult(null);
    try {
      const { data } = await axios.post('/api/wordpress/import-authors');
      setImportResult(data);
      if (data.imported > 0) {
        await loadWriters();
        showToast(`Imported ${data.imported} writer${data.imported !== 1 ? 's' : ''} from WordPress`);
      } else {
        showToast('No new authors found (all already imported or no authors on site)', 'error');
      }
    } catch(e) {
      const msg = e.response?.data?.error || 'Import failed — is WordPress connected?';
      setImportResult({ error: msg });
      showToast(msg, 'error');
    } finally {
      setImporting(false);
    }
  }

  async function handleSkillUp(writer) {
    if (skillUpId) return;
    setSkillUpId(writer.id);
    // Optimistically update status
    setWriters(w => w.map(x => x.id === writer.id ? { ...x, skill_up_status: 'learning' } : x));
    try {
      const { data } = await axios.post(`/api/writers/${writer.id}/skill-up`);
      setWriters(w => w.map(x => x.id === writer.id ? data.writer : x));
      showToast(`Voice fingerprint ready — ${data.posts_analyzed} posts analysed`);
    } catch(e) {
      const errMsg = e.response?.data?.error || 'Skill-up failed';
      setWriters(w => w.map(x => x.id === writer.id ? { ...x, skill_up_status: 'error', skill_up_error: errMsg } : x));
      showToast(errMsg, 'error');
    } finally {
      setSkillUpId(null);
    }
  }

  return (
    <div className="flex flex-col h-full bg-slate-950">
      {/* Toast */}
      {toast && (
        <div className={`fixed top-4 right-4 z-[100] px-4 py-3 rounded-lg text-sm font-medium shadow-xl transition-all
          ${toast.type === 'error' ? 'bg-red-500/20 border border-red-500/40 text-red-300' : 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'}`}>
          {toast.msg}
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between px-6 py-5 border-b border-slate-800">
        <div>
          <h1 className="text-lg font-bold text-white">Writer Profiles</h1>
          <p className="text-xs text-slate-500 mt-0.5">Each profile learns from that writer's blogs to match their exact voice and style when generating content.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleImportFromWP}
            disabled={importing}
            className="btn-secondary text-sm flex items-center gap-1.5"
            title="Fetch all WordPress authors and create writer profiles automatically"
          >
            {importing
              ? <><RefreshCw size={13} className="animate-spin"/>Importing…</>
              : <><Globe size={13}/>Import from WordPress</>}
          </button>
          <button onClick={() => { setEditingWriter(null); setShowModal(true); }} className="btn-primary text-sm">
            <Plus size={14}/> Add Writer
          </button>
        </div>
      </div>

      {/* Import result banner */}
      {importResult && !importResult.error && importResult.imported > 0 && (
        <div className="mx-6 mt-4 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-4 py-3 text-xs text-emerald-300">
          <p className="font-semibold mb-1">✓ Imported {importResult.imported} of {importResult.total} WordPress authors</p>
          <div className="space-y-0.5">
            {importResult.writers?.filter(w => w.imported).map(w => (
              <p key={w.id} className="text-emerald-400/80">
                {w.name} — {w.skill_up_status === 'ready' ? `voice trained from ${w.posts_analyzed} posts` : w.note || (w.skill_up_error ? `skill-up error: ${w.skill_up_error}` : 'created')}
              </p>
            ))}
            {importResult.writers?.filter(w => w.skipped).length > 0 && (
              <p className="text-slate-500">{importResult.writers.filter(w => w.skipped).length} already imported — skipped</p>
            )}
          </div>
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-6">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <RefreshCw size={20} className="animate-spin text-slate-600"/>
          </div>
        ) : writers.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center max-w-sm mx-auto">
            <div className="w-16 h-16 rounded-2xl bg-brand-500/10 flex items-center justify-center mb-4">
              <User size={28} className="text-brand-400"/>
            </div>
            <h2 className="text-white font-semibold mb-2">No writer profiles yet</h2>
            <p className="text-slate-500 text-sm mb-6">
              Add a writer, paste their blog post URLs, then hit Skill Up. The AI will read their articles and extract their exact writing voice.
            </p>
            <button onClick={() => { setEditingWriter(null); setShowModal(true); }} className="btn-primary">
              <Plus size={14}/> Add First Writer
            </button>
          </div>
        ) : (
          <div className="grid gap-4 max-w-3xl">
            {writers.map(w => (
              <WriterCard key={w.id} writer={w}
                skillUpLoading={skillUpId === w.id}
                onSkillUp={handleSkillUp}
                onEdit={wr => { setEditingWriter(wr); setShowModal(true); }}
                onDelete={handleDelete}/>
            ))}
          </div>
        )}
      </div>

      {/* Modal */}
      {showModal && (
        <WriterFormModal
          writer={editingWriter}
          onSave={editingWriter ? handleUpdate : handleCreate}
          onClose={() => { setShowModal(false); setEditingWriter(null); }}/>
      )}
    </div>
  );
}
