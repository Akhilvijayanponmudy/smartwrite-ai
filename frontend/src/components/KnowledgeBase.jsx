import { useState, useEffect } from 'react';
import axios from 'axios';
import {
  BookOpen, Plus, Trash2, Edit3, Save, X, Search,
  Tag, FileText, DollarSign, Users, Cpu, RefreshCw,
  Globe, Check, AlertCircle,
} from 'lucide-react';

const API = '/api';

const TYPE_META = {
  product:  { label: 'Product',  icon: Cpu,        color: 'badge-blue'   },
  brand:    { label: 'Brand',    icon: FileText,    color: 'badge-purple' },
  features: { label: 'Features', icon: Tag,         color: 'badge-blue'   },
  pricing:  { label: 'Pricing',  icon: DollarSign,  color: 'badge-green'  },
  audience: { label: 'Audience', icon: Users,       color: 'badge-amber'  },
  other:    { label: 'Other',    icon: BookOpen,    color: 'badge-red'    },
};

export default function KnowledgeBase() {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [editing, setEditing] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await axios.get(`${API}/knowledge`, { params: { search, type } });
      setEntries(data.entries);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [search, type]);

  const handleDelete = async (id) => {
    if (!confirm('Delete this entry? This may affect future content quality.')) return;
    await axios.delete(`${API}/knowledge/${id}`);
    load();
  };

  const handleSync = async () => {
    if (!confirm('This will replace all current Knowledge Base entries with real data read from your WordPress posts. Continue?')) return;
    setSyncing(true); setSyncMsg(null);
    try {
      const { data } = await axios.post(`${API}/wordpress/sync-knowledge`);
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
            <BookOpen size={24} className="text-purple-400" /> Knowledge Base
          </h1>
          <p className="text-slate-400 text-sm mt-1">Company context used as RAG input for all AI content generation</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={handleSync} disabled={syncing} className="btn-secondary">
            {syncing
              ? <><RefreshCw size={14} className="animate-spin"/>Syncing from WordPress…</>
              : <><Globe size={14}/>Sync from WordPress</>}
          </button>
          <button onClick={() => setShowAdd(true)} className="btn-primary">
            <Plus size={16} /> Add Entry
          </button>
        </div>
      </div>

      {/* Sync message */}
      {syncMsg && (
        <div className={`flex items-center gap-2 px-4 py-3 rounded-lg text-sm ${syncMsg.type === 'success' ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-300' : 'bg-red-500/10 border border-red-500/20 text-red-300'}`}>
          {syncMsg.type === 'success' ? <Check size={14}/> : <AlertCircle size={14}/>} {syncMsg.text}
        </div>
      )}

      {/* RAG explanation */}
      <div className="card border-purple-500/20 bg-purple-500/5">
        <p className="text-xs font-semibold text-purple-400 mb-1">How the Knowledge Base is used</p>
        <p className="text-xs text-slate-400">
          When you generate or update content, SmartWrite retrieves the most relevant entries from this knowledge base and injects them into the AI prompt as grounding context — ensuring brand-accurate, factually correct output. Click <strong className="text-purple-300">Sync from WordPress</strong> to populate this automatically from your real WordPress content.
        </p>
      </div>

      {/* Filters */}
      <div className="card flex items-center gap-3">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input className="input pl-9 py-2" placeholder="Search knowledge base…" value={search}
            onChange={e => setSearch(e.target.value)} />
        </div>
        <div className="flex gap-2">
          <button onClick={() => setType('')} className={`text-xs px-3 py-1.5 rounded-full font-medium ${!type ? 'bg-brand-600 text-white' : 'bg-slate-800 text-slate-400'}`}>All</button>
          {Object.entries(TYPE_META).map(([key, meta]) => (
            <button key={key} onClick={() => setType(key === type ? '' : key)}
              className={`text-xs px-3 py-1.5 rounded-full font-medium ${type === key ? 'bg-brand-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-slate-200'}`}>
              {meta.label}
            </button>
          ))}
        </div>
      </div>

      {/* Entries */}
      <div className="grid grid-cols-2 gap-4">
        {loading ? (
          Array(4).fill(0).map((_, i) => <div key={i} className="card shimmer h-40" />)
        ) : entries.length === 0 ? (
          <div className="col-span-2 card text-center py-16 space-y-4">
            <BookOpen size={40} className="text-slate-700 mx-auto"/>
            <p className="text-slate-300 font-semibold">No knowledge entries yet</p>
            <p className="text-slate-500 text-sm max-w-sm mx-auto">Click <strong className="text-slate-300">Sync from WordPress</strong> to automatically extract your product info, brand voice, features, and audience from your WordPress posts using GPT-4o.</p>
            <button onClick={handleSync} disabled={syncing} className="btn-primary mx-auto">
              {syncing ? <><RefreshCw size={14} className="animate-spin"/>Syncing…</> : <><Globe size={14}/>Sync from WordPress</>}
            </button>
          </div>
        ) : (
          entries.map(entry =>
            editing?.id === entry.id
              ? <EditCard key={entry.id} entry={editing} onChange={setEditing} onSave={async () => {
                  await axios.patch(`${API}/knowledge/${editing.id}`, editing);
                  setEditing(null); load();
                }} onCancel={() => setEditing(null)} />
              : <EntryCard key={entry.id} entry={entry}
                  onEdit={() => setEditing({ ...entry })}
                  onDelete={() => handleDelete(entry.id)} />
          )
        )}
      </div>

      {showAdd && <AddModal onClose={() => setShowAdd(false)} onCreated={load} />}
    </div>
  );
}

function EntryCard({ entry, onEdit, onDelete }) {
  const meta = TYPE_META[entry.type] || TYPE_META.other;
  return (
    <div className="card hover:border-slate-600 transition-all space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={meta.color}><meta.icon size={11} className="inline mr-0.5" />{meta.label}</span>
          {entry.tags?.map(t => <span key={t} className="text-xs text-slate-600">#{t}</span>)}
        </div>
        <div className="flex gap-1 shrink-0">
          <button onClick={onEdit} className="btn-ghost py-1 px-2"><Edit3 size={13} /></button>
          <button onClick={onDelete} className="btn-ghost py-1 px-2 text-red-400"><Trash2 size={13} /></button>
        </div>
      </div>
      <h3 className="font-semibold text-white text-sm">{entry.title}</h3>
      <p className="text-xs text-slate-400 leading-relaxed line-clamp-4">{entry.content}</p>
      <p className="text-xs text-slate-600">{new Date(entry.updated_at).toLocaleDateString()}</p>
    </div>
  );
}

function EditCard({ entry, onChange, onSave, onCancel }) {
  return (
    <div className="card border-brand-500/40 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-brand-400">Editing</p>
        <div className="flex gap-2">
          <button onClick={onSave} className="btn-primary py-1 text-xs"><Save size={12} /> Save</button>
          <button onClick={onCancel} className="btn-ghost text-xs"><X size={12} /></button>
        </div>
      </div>
      <input className="input text-sm" value={entry.title} onChange={e => onChange(p => ({ ...p, title: e.target.value }))} />
      <select className="input text-sm" value={entry.type} onChange={e => onChange(p => ({ ...p, type: e.target.value }))}>
        {Object.entries(TYPE_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
      </select>
      <textarea className="textarea h-36 text-xs" value={entry.content}
        onChange={e => onChange(p => ({ ...p, content: e.target.value }))} />
    </div>
  );
}

function AddModal({ onClose, onCreated }) {
  const [form, setForm] = useState({ title: '', content: '', type: 'product', tags: '' });
  // TYPE_META is defined in outer scope — available here
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!form.title || !form.content) return;
    setLoading(true);
    await axios.post(`${API}/knowledge`, {
      ...form,
      tags: form.tags.split(',').map(t => t.trim()).filter(Boolean),
    });
    setLoading(false);
    onCreated(); onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="card w-full max-w-lg space-y-4 animate-slide-up">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">Add Knowledge Entry</h2>
          <button onClick={onClose} className="btn-ghost"><X size={16} /></button>
        </div>
        <div>
          <label className="label">Title *</label>
          <input className="input" placeholder="e.g. Pricing Plans" value={form.title}
            onChange={e => setForm(p => ({ ...p, title: e.target.value }))} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Type</label>
            <select className="input" value={form.type} onChange={e => setForm(p => ({ ...p, type: e.target.value }))}>
              {Object.entries(TYPE_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Tags</label>
            <input className="input" placeholder="tag1, tag2" value={form.tags}
              onChange={e => setForm(p => ({ ...p, tags: e.target.value }))} />
          </div>
        </div>
        <div>
          <label className="label">Content *</label>
          <textarea className="textarea h-32" placeholder="Enter the company knowledge, product details, guidelines…"
            value={form.content} onChange={e => setForm(p => ({ ...p, content: e.target.value }))} />
        </div>
        <div className="flex gap-3 justify-end">
          <button onClick={onClose} className="btn-secondary">Cancel</button>
          <button onClick={submit} disabled={loading || !form.title || !form.content} className="btn-primary">
            {loading ? <RefreshCw size={14} className="animate-spin" /> : <Plus size={14} />} Add Entry
          </button>
        </div>
      </div>
    </div>
  );
}
