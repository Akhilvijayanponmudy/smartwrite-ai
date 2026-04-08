import { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  Search, Loader2, ChevronDown, ChevronUp, CheckCircle2, XCircle,
  Trash2, FileText, Sparkles, AlignLeft, BarChart2, Users, Tag,
  Globe, BookOpen, Edit3, ArrowRight, CheckSquare, Star, Zap,
} from 'lucide-react';

const API = 'http://localhost:3001/api';

// ── Small shared UI ────────────────────────────────────────────────────────────
function Badge({ color = 'slate', children }) {
  const map = {
    blue:   'bg-blue-500/20 text-blue-300 border-blue-500/30',
    green:  'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
    yellow: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30',
    red:    'bg-red-500/20 text-red-300 border-red-500/30',
    purple: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
    slate:  'bg-slate-700/60 text-slate-300 border-slate-600/50',
    teal:   'bg-teal-500/20 text-teal-300 border-teal-500/30',
    orange: 'bg-orange-500/20 text-orange-300 border-orange-500/30',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${map[color] || map.slate}`}>
      {children}
    </span>
  );
}

function ApproveToggle({ approved, onChange }) {
  const on = approved !== false;
  return (
    <button onClick={() => onChange(!on)}
      title={on ? 'Approved — click to remove' : 'Excluded — click to approve'}
      className={`flex-shrink-0 w-5 h-5 rounded-full flex items-center justify-center transition-colors
        ${on ? 'bg-emerald-500/20 text-emerald-400 hover:bg-red-500/20 hover:text-red-400'
              : 'bg-red-500/20 text-red-400 hover:bg-emerald-500/20 hover:text-emerald-400'}`}>
      {on ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
    </button>
  );
}

function Msg({ type, text }) {
  if (!text) return null;
  const c = {
    success: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300',
    error:   'bg-red-500/15 border-red-500/30 text-red-300',
    info:    'bg-blue-500/15 border-blue-500/30 text-blue-300',
  };
  return <div className={`rounded-lg border px-3 py-2 text-xs mt-3 ${c[type]}`}>{text}</div>;
}

// ── Plan list (sidebar) ────────────────────────────────────────────────────────
function PlanList({ plans, selectedId, onSelect, onDelete, loading }) {
  if (loading) return (
    <div className="flex items-center gap-2 text-slate-500 text-xs py-6 justify-center">
      <Loader2 size={14} className="animate-spin" /> Loading…
    </div>
  );
  if (!plans.length) return (
    <p className="text-[11px] text-slate-600 text-center py-8">No plans yet — enter a topic above</p>
  );
  return (
    <div className="space-y-1.5">
      {plans.map(p => (
        <button key={p.id} onClick={() => onSelect(p.id)}
          className={`w-full text-left px-3 py-2.5 rounded-lg border transition-all
            ${selectedId === p.id
              ? 'border-brand-500/60 bg-brand-500/10'
              : 'border-slate-700/60 bg-slate-800/40 hover:border-slate-600'}`}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-200 truncate leading-snug">{p.topic}</p>
              <p className="text-[10px] text-slate-600 mt-0.5">{new Date(p.created_at).toLocaleDateString()}</p>
            </div>
            <div className="flex items-center gap-1.5 flex-shrink-0 mt-0.5">
              <Badge color={p.status === 'generated' ? 'green' : 'blue'}>{p.status}</Badge>
              <button onClick={e => { e.stopPropagation(); onDelete(p.id); }}
                className="text-slate-600 hover:text-red-400 transition-colors p-0.5">
                <Trash2 size={11} />
              </button>
            </div>
          </div>
        </button>
      ))}
    </div>
  );
}

// ── TABS content ───────────────────────────────────────────────────────────────

// Overview
function OverviewTab({ ap, onChange }) {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-slate-800/60 border border-slate-700/50 rounded-lg p-3">
          <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1">Search Intent</p>
          <p className="text-sm font-semibold text-white">{ap.search_intent || '—'}</p>
        </div>
        <div className="bg-slate-800/60 border border-slate-700/50 rounded-lg p-3">
          <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1">Target Length</p>
          <p className="text-sm font-semibold text-white">{ap.target_word_count || '—'}</p>
        </div>
      </div>
      {ap.intent_note && (
        <div className="bg-slate-800/40 border border-slate-700/40 rounded-lg p-3 text-xs text-slate-400 leading-relaxed">
          {ap.intent_note}
        </div>
      )}
      {ap.target_keywords?.length > 0 && (
        <div>
          <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-2">Primary Keywords</p>
          <div className="flex flex-wrap gap-1.5">
            {ap.target_keywords.map((k, i) => <Badge key={i} color="blue">{k}</Badge>)}
          </div>
        </div>
      )}
      {ap.lsi_keywords?.length > 0 && (
        <div>
          <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-2">LSI / Related Keywords</p>
          <div className="flex flex-wrap gap-1.5">
            {ap.lsi_keywords.map((k, i) => <Badge key={i} color="slate">{k}</Badge>)}
          </div>
        </div>
      )}
      {ap.content_gaps?.length > 0 && (
        <div>
          <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-2 flex items-center gap-1.5">
            <Zap size={10} /> Content Opportunities
          </p>
          <div className="space-y-1.5">
            {ap.content_gaps.map((g, i) => (
              <div key={i} className="flex items-start gap-2 text-xs text-slate-300 bg-yellow-500/5 border border-yellow-500/20 rounded-lg px-3 py-2">
                <Star size={11} className="text-yellow-400 mt-0.5 flex-shrink-0" />
                {typeof g === 'string' ? g : JSON.stringify(g)}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// Titles & Meta
function TitlesMetaTab({ ap, onChange }) {
  const titles = ap.title_options || [];
  const metas  = ap.meta_description_options || [];

  const toggleTitle = i => {
    const updated = titles.map((t, idx) => idx === i ? { ...t, approved: !(t.approved !== false) } : t);
    onChange({ ...ap, title_options: updated });
  };
  const toggleMeta = i => {
    const updated = metas.map((m, idx) => idx === i ? { ...m, approved: !(m.approved !== false) } : m);
    onChange({ ...ap, meta_description_options: updated });
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold text-slate-300 mb-3">Title Options</p>
        <div className="space-y-2">
          {titles.map((t, i) => (
            <div key={i} className={`flex items-start gap-2.5 rounded-lg p-3 border transition-colors
              ${t.approved !== false ? 'bg-emerald-500/5 border-emerald-500/20' : 'bg-slate-800/30 border-slate-700/40 opacity-50'}`}>
              <ApproveToggle approved={t.approved !== false} onChange={() => toggleTitle(i)} />
              <div className="flex-1 min-w-0">
                <p className="text-xs text-slate-200 leading-relaxed">{t.title}</p>
                {t.type && <span className="mt-1 inline-block"><Badge color="slate">{t.type}</Badge></span>}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div>
        <p className="text-xs font-semibold text-slate-300 mb-3">Meta Descriptions</p>
        <div className="space-y-2">
          {metas.map((m, i) => (
            <div key={i} className={`flex items-start gap-2.5 rounded-lg p-3 border transition-colors
              ${m.approved !== false ? 'bg-emerald-500/5 border-emerald-500/20' : 'bg-slate-800/30 border-slate-700/40 opacity-50'}`}>
              <ApproveToggle approved={m.approved !== false} onChange={() => toggleMeta(i)} />
              <div className="flex-1 min-w-0">
                <p className="text-xs text-slate-300 leading-relaxed">{m.description}</p>
                {m.char_count && <p className="text-[10px] text-slate-600 mt-1">{m.char_count} chars</p>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// H2 Sections
function H2Tab({ ap, onChange }) {
  const [expanded, setExpanded] = useState({});
  const sections = ap.h2_sections || [];

  const toggle    = i => onChange({ ...ap, h2_sections: sections.map((s, idx) => idx === i ? { ...s, approved: !(s.approved !== false) } : s) });
  const toggleAll = () => { const allOn = sections.every(s => s.approved !== false); onChange({ ...ap, h2_sections: sections.map(s => ({ ...s, approved: !allOn })) }); };
  const update    = (i, field, val) => onChange({ ...ap, h2_sections: sections.map((s, idx) => idx === i ? { ...s, [field]: val } : s) });

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs text-slate-500">{sections.filter(s => s.approved !== false).length}/{sections.length} sections approved</p>
        <button onClick={toggleAll} className="text-[10px] text-brand-400 hover:text-brand-300 transition-colors">Toggle all</button>
      </div>
      <div className="space-y-2">
        {sections.map((s, i) => {
          const open = expanded[i];
          const on   = s.approved !== false;
          return (
            <div key={i} className={`rounded-lg border overflow-hidden transition-colors
              ${on ? 'border-slate-700/60 bg-slate-800/30' : 'border-slate-700/30 bg-slate-800/10 opacity-50'}`}>
              <div className="flex items-center gap-2 px-3 py-2.5">
                <ApproveToggle approved={on} onChange={() => toggle(i)} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono text-slate-600">{s.id}</span>
                    <p className="text-xs font-semibold text-slate-200 truncate">{s.heading}</p>
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    {s.content_type && <Badge color="slate">{s.content_type}</Badge>}
                    {s.word_count_target && <span className="text-[10px] text-slate-600">~{s.word_count_target}w</span>}
                  </div>
                </div>
                <button onClick={() => setExpanded(e => ({ ...e, [i]: !e[i] }))}
                  className="text-slate-600 hover:text-slate-400 flex-shrink-0">
                  {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </button>
              </div>

              {open && (
                <div className="border-t border-slate-700/40 px-3 py-3 space-y-3">
                  <div>
                    <label className="text-[10px] text-slate-500 uppercase tracking-wider">Heading</label>
                    <input value={s.heading || ''} onChange={e => update(i, 'heading', e.target.value)}
                      className="mt-1 w-full bg-slate-900/60 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-brand-500" />
                  </div>
                  {s.brief !== undefined && (
                    <div>
                      <label className="text-[10px] text-slate-500 uppercase tracking-wider">Brief</label>
                      <textarea value={s.brief || ''} onChange={e => update(i, 'brief', e.target.value)}
                        rows={3} className="mt-1 w-full bg-slate-900/60 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-300 focus:outline-none focus:border-brand-500 resize-none" />
                    </div>
                  )}
                  {s.h3_subsections?.length > 0 && (
                    <div>
                      <label className="text-[10px] text-slate-500 uppercase tracking-wider mb-1.5 block">H3 Subsections</label>
                      <div className="space-y-1.5">
                        {s.h3_subsections.map((h3, j) => (
                          <div key={j} className="flex items-center gap-2">
                            <ApproveToggle approved={h3.approved !== false}
                              onChange={() => {
                                const newSubs = s.h3_subsections.map((x, k) => k === j ? { ...x, approved: !(x.approved !== false) } : x);
                                update(i, 'h3_subsections', newSubs);
                              }} />
                            <p className="text-xs text-slate-400">{h3.heading}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// FAQ
function FAQTab({ ap, onChange }) {
  const faqs = ap.faqs || [];
  const toggle = i => onChange({ ...ap, faqs: faqs.map((f, idx) => idx === i ? { ...f, approved: !(f.approved !== false) } : f) });
  const update = (i, field, val) => onChange({ ...ap, faqs: faqs.map((f, idx) => idx === i ? { ...f, [field]: val } : f) });

  return (
    <div>
      <p className="text-xs text-slate-500 mb-3">{faqs.filter(f => f.approved !== false).length}/{faqs.length} FAQs approved</p>
      <div className="space-y-2">
        {faqs.map((f, i) => (
          <div key={i} className={`rounded-lg border p-3 transition-colors
            ${f.approved !== false ? 'border-slate-700/60 bg-slate-800/30' : 'border-slate-700/30 bg-slate-800/10 opacity-50'}`}>
            <div className="flex items-start gap-2.5">
              <ApproveToggle approved={f.approved !== false} onChange={() => toggle(i)} />
              <div className="flex-1 space-y-2 min-w-0">
                <input value={f.question || ''} onChange={e => update(i, 'question', e.target.value)}
                  className="w-full bg-slate-900/60 border border-slate-700 rounded px-2.5 py-1.5 text-xs font-semibold text-slate-200 focus:outline-none focus:border-brand-500" />
                <textarea value={f.answer || ''} onChange={e => update(i, 'answer', e.target.value)} rows={2}
                  className="w-full bg-slate-900/60 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-400 focus:outline-none focus:border-brand-500 resize-none" />
                {f.maps_to_h2 && <Badge color="slate">→ {f.maps_to_h2}</Badge>}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Assets (Stats + Cases + Experts)
function AssetRow({ item, type, onToggle }) {
  const [open, setOpen] = useState(false);
  const on = item.approved !== false;
  const label = type === 'stat'   ? (item.statistic || item.stat || item.claim)
              : type === 'case'   ? (item.headline || item.case_study)
                                  : (item.quote || item.expert_insight);
  return (
    <div className={`rounded-lg border transition-colors ${on ? 'border-slate-700/60 bg-slate-800/30' : 'border-slate-700/30 bg-slate-800/10 opacity-50'}`}>
      <div className="flex items-start gap-2.5 px-3 py-2.5">
        <ApproveToggle approved={on} onChange={onToggle} />
        <div className="flex-1 min-w-0">
          <p className="text-xs text-slate-200 leading-relaxed line-clamp-2">{label}</p>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            {item.source && <span className="text-[10px] text-slate-600">{item.source}</span>}
            {item.maps_to_h2 && <Badge color="slate">→ {item.maps_to_h2}</Badge>}
          </div>
        </div>
        <button onClick={() => setOpen(!open)} className="text-slate-600 hover:text-slate-400 flex-shrink-0">
          {open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </button>
      </div>
      {open && (
        <div className="border-t border-slate-700/40 px-3 py-2 space-y-1 text-[11px] text-slate-500">
          {item.context    && <p><span className="text-slate-600">Context: </span>{item.context}</p>}
          {item.expert_name && <p><span className="text-slate-600">Expert: </span>{item.expert_name}{item.title ? ` — ${item.title}` : ''}</p>}
          {item.company    && <p><span className="text-slate-600">Company: </span>{item.company}</p>}
          {item.result     && <p><span className="text-slate-600">Result: </span>{item.result}</p>}
          {item.industry   && <p><span className="text-slate-600">Industry: </span>{item.industry}</p>}
        </div>
      )}
    </div>
  );
}

function AssetsTab({ ap, onChange }) {
  const stats   = ap.statistics      || [];
  const cases   = ap.case_studies    || [];
  const experts = ap.expert_insights || [];

  const makeToggle = (key, arr) => i => {
    const updated = arr.map((x, idx) => idx === i ? { ...x, approved: !(x.approved !== false) } : x);
    onChange({ ...ap, [key]: updated });
  };

  const section = (title, icon, arr, type, key) => (
    <div>
      <p className="text-xs font-semibold text-slate-300 mb-2 flex items-center gap-1.5">
        {icon} {title}
        <span className="text-slate-600 font-normal">({arr.filter(x => x.approved !== false).length}/{arr.length})</span>
      </p>
      <div className="space-y-2">
        {arr.length === 0
          ? <p className="text-[11px] text-slate-600 italic">None generated</p>
          : arr.map((item, i) => <AssetRow key={i} item={item} type={type} onToggle={makeToggle(key, arr)(i)} />)
        }
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {section('Statistics', <BarChart2 size={13} />, stats,   'stat',   'statistics')}
      {section('Case Studies', <BookOpen size={13} />, cases,  'case',   'case_studies')}
      {section('Expert Insights', <Users size={13} />, experts,'expert', 'expert_insights')}
    </div>
  );
}

// Entities / EEAT
function EntitiesTab({ ap }) {
  const entities = ap.entities || [];
  const eeat     = ap.eeat_recommendations || {};
  const typeColor = { Person:'blue', Organization:'purple', Product:'green', Concept:'orange', Location:'teal' };

  return (
    <div className="space-y-5">
      {entities.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-slate-300 mb-3 flex items-center gap-1.5"><Tag size={13} /> Entities</p>
          <div className="grid grid-cols-2 gap-2">
            {entities.map((e, i) => {
              const name = typeof e === 'string' ? e : (e.entity || e.name);
              const type = typeof e === 'object' ? e.type : '';
              const rel  = typeof e === 'object' ? (e.relevance || e.description || '') : '';
              return (
                <div key={i} className="bg-slate-800/40 border border-slate-700/50 rounded-lg px-3 py-2">
                  <div className="flex items-center gap-1.5 mb-0.5">
                    <Badge color={typeColor[type] || 'slate'}>{type || 'Entity'}</Badge>
                    <p className="text-xs font-semibold text-slate-200 truncate">{name}</p>
                  </div>
                  {rel && <p className="text-[10px] text-slate-500">{rel}</p>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {Object.keys(eeat).length > 0 && (
        <div>
          <p className="text-xs font-semibold text-slate-300 mb-3">EEAT Signals</p>
          <div className="space-y-2">
            {Object.entries(eeat).map(([k, v]) => (
              <div key={k} className="bg-slate-800/40 border border-slate-700/50 rounded-lg px-3 py-2">
                <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">{k.replace(/_/g, ' ')}</p>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {typeof v === 'string' ? v : Array.isArray(v) ? v.join(', ') : JSON.stringify(v)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main Component ─────────────────────────────────────────────────────────────
const TABS = [
  { id: 'overview', label: 'Overview',      icon: Globe },
  { id: 'titles',   label: 'Titles & Meta', icon: FileText },
  { id: 'h2',       label: 'Structure',     icon: AlignLeft },
  { id: 'faq',      label: 'FAQ',           icon: BookOpen },
  { id: 'assets',   label: 'Assets',        icon: BarChart2 },
  { id: 'eeat',     label: 'EEAT',          icon: Tag },
];

export default function BlogResearch() {
  const [topic,      setTopic]      = useState('');
  const [working,    setWorking]    = useState(false);  // generating plan OR blog
  const [workLabel,  setWorkLabel]  = useState('');
  const [plans,      setPlans]      = useState([]);
  const [loadingList,setLoadingList]= useState(true);
  const [selectedId, setSelectedId] = useState(null);
  const [fullPlan,   setFullPlan]   = useState(null);   // the DB plan row
  const [localAP,    setLocalAP]    = useState(null);   // editable article_plan
  const [tab,        setTab]        = useState('overview');
  const [saving,     setSaving]     = useState(false);
  const [msg,        setMsg]        = useState(null);   // {type, text}

  // ── Load list ───────────────────────────────────────────────────────────────
  const loadPlans = useCallback(async () => {
    setLoadingList(true);
    try {
      const { data } = await axios.get(`${API}/research/plans`);
      setPlans(data.plans || []);
    } catch { /* silent */ }
    finally { setLoadingList(false); }
  }, []);

  useEffect(() => { loadPlans(); }, [loadPlans]);

  // ── Open a plan ─────────────────────────────────────────────────────────────
  const openPlan = async id => {
    setMsg(null);
    try {
      const { data } = await axios.get(`${API}/research/plans/${id}`);
      setFullPlan(data.plan);
      setLocalAP(data.plan.article_plan || {});
      setSelectedId(id);
      setTab('overview');
    } catch (e) {
      setMsg({ type: 'error', text: e.response?.data?.error || 'Failed to load plan' });
    }
  };

  // ── Step 1: Generate plan from topic ───────────────────────────────────────
  const handleGeneratePlan = async () => {
    if (!topic.trim() || working) return;
    setWorking(true);
    setWorkLabel('Generating article plan…');
    setMsg({ type: 'info', text: `GPT-4o is building a plan for "${topic.trim()}"…` });
    try {
      const { data } = await axios.post(`${API}/research/start`, { topic: topic.trim() });
      setTopic('');
      setMsg({ type: 'success', text: 'Plan generated! Review and approve each section, then click Generate Blog.' });
      await loadPlans();
      await openPlan(data.plan.id);
    } catch (e) {
      setMsg({ type: 'error', text: e.response?.data?.error || 'Failed to generate plan' });
    } finally {
      setWorking(false);
      setWorkLabel('');
    }
  };

  // ── Save plan edits ─────────────────────────────────────────────────────────
  const savePlan = async (silent = false) => {
    if (!fullPlan || !localAP) return;
    setSaving(true);
    try {
      await axios.patch(`${API}/research/plans/${fullPlan.id}`, { article_plan: localAP });
      if (!silent) setMsg({ type: 'success', text: 'Plan saved.' });
    } catch {
      if (!silent) setMsg({ type: 'error', text: 'Failed to save plan.' });
    } finally { setSaving(false); }
  };

  // ── Step 2: Generate blog from approved plan ────────────────────────────────
  const handleGenerateBlog = async () => {
    if (!fullPlan || working) return;
    await savePlan(true);   // save edits first
    setWorking(true);
    setWorkLabel('Generating blog post…');
    setMsg({ type: 'info', text: 'Writing blog from approved plan… this may take 20–40 seconds.' });
    try {
      const { data } = await axios.post(`${API}/research/plans/${fullPlan.id}/generate`);
      setMsg({ type: 'success', text: `✓ Blog created! Go to Content Pipeline to review and publish. Draft ID: ${data.draft_id}` });
      await loadPlans();
      // Refresh plan to get updated status
      const { data: refreshed } = await axios.get(`${API}/research/plans/${fullPlan.id}`);
      setFullPlan(refreshed.plan);
    } catch (e) {
      setMsg({ type: 'error', text: e.response?.data?.error || 'Generation failed' });
    } finally {
      setWorking(false);
      setWorkLabel('');
    }
  };

  // ── Delete plan ─────────────────────────────────────────────────────────────
  const deletePlan = async id => {
    if (!window.confirm('Delete this research plan?')) return;
    try {
      await axios.delete(`${API}/research/plans/${id}`);
      if (selectedId === id) { setFullPlan(null); setLocalAP(null); setSelectedId(null); }
      loadPlans();
    } catch { /* ignore */ }
  };

  // ── Render tab content ──────────────────────────────────────────────────────
  const ap = localAP || {};
  const renderTab = () => {
    switch (tab) {
      case 'overview': return <OverviewTab  ap={ap} onChange={setLocalAP} />;
      case 'titles':   return <TitlesMetaTab ap={ap} onChange={setLocalAP} />;
      case 'h2':       return <H2Tab        ap={ap} onChange={setLocalAP} />;
      case 'faq':      return <FAQTab       ap={ap} onChange={setLocalAP} />;
      case 'assets':   return <AssetsTab    ap={ap} onChange={setLocalAP} />;
      case 'eeat':     return <EntitiesTab  ap={ap} />;
      default:         return null;
    }
  };

  const generated = fullPlan?.status === 'generated';

  return (
    <div className="flex h-full">
      {/* ── Sidebar ── */}
      <aside className="w-72 shrink-0 border-r border-slate-800 bg-slate-900/50 flex flex-col">
        {/* Header */}
        <div className="px-4 py-4 border-b border-slate-800">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Sparkles size={14} className="text-brand-400" /> Blog Research
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">Topic → Plan → Approve → Blog</p>
        </div>

        {/* Topic input */}
        <div className="px-3 py-3 border-b border-slate-800">
          <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-2">Step 1 — Blog Title / Topic</p>
          <input
            value={topic}
            onChange={e => setTopic(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleGeneratePlan()}
            placeholder="e.g. EAA Compliance for SaaS"
            className="w-full bg-slate-800/60 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-brand-500"
          />
          <button
            onClick={handleGeneratePlan}
            disabled={!topic.trim() || working}
            className="mt-2 w-full flex items-center justify-center gap-2 py-2 px-3 bg-brand-600 hover:bg-brand-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg transition-colors">
            {working && workLabel.includes('plan')
              ? <><Loader2 size={13} className="animate-spin" /> Generating plan…</>
              : <><Sparkles size={13} /> Generate Plan</>
            }
          </button>
        </div>

        {/* Plan list */}
        <div className="flex-1 overflow-y-auto px-3 py-3">
          <p className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider mb-2">
            Saved Plans ({plans.length})
          </p>
          <PlanList plans={plans} selectedId={selectedId} onSelect={openPlan}
            onDelete={deletePlan} loading={loadingList} />
        </div>
      </aside>

      {/* ── Main ── */}
      <main className="flex-1 overflow-hidden flex flex-col min-w-0">
        {!fullPlan ? (
          <div className="flex flex-col items-center justify-center h-full text-slate-600 gap-4">
            <div className="flex flex-col items-center gap-2">
              <Sparkles size={36} className="opacity-20" />
              <p className="text-sm">Enter a topic to generate an article plan</p>
              <p className="text-xs opacity-60">GPT-4o will build titles, H2 structure, FAQs, and assets</p>
            </div>
            {/* Steps preview */}
            <div className="flex items-center gap-3 mt-4 text-xs text-slate-600">
              <span className="flex items-center gap-1.5"><span className="w-5 h-5 rounded-full bg-slate-800 flex items-center justify-center text-[10px] font-bold text-slate-400">1</span> Enter topic</span>
              <ArrowRight size={12} />
              <span className="flex items-center gap-1.5"><span className="w-5 h-5 rounded-full bg-slate-800 flex items-center justify-center text-[10px] font-bold text-slate-400">2</span> Review plan</span>
              <ArrowRight size={12} />
              <span className="flex items-center gap-1.5"><span className="w-5 h-5 rounded-full bg-slate-800 flex items-center justify-center text-[10px] font-bold text-slate-400">3</span> Generate blog</span>
            </div>
          </div>
        ) : (
          <>
            {/* Plan header */}
            <div className="px-6 py-4 border-b border-slate-800 bg-slate-900/30 flex-shrink-0">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <h1 className="text-base font-bold text-white truncate">{fullPlan.topic}</h1>
                  <div className="flex items-center gap-3 mt-1 flex-wrap">
                    <Badge color={generated ? 'green' : 'blue'}>{fullPlan.status}</Badge>
                    <Badge color="slate">{fullPlan.search_intent}</Badge>
                    {generated && (
                      <span className="text-[10px] text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 size={10} /> Blog draft created — check Content Pipeline
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {/* Step 2 hint */}
                  <p className="text-[10px] text-slate-600 hidden lg:block">Step 2 — approve sections, then →</p>
                  <button onClick={() => savePlan()} disabled={saving}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-lg transition-colors disabled:opacity-50">
                    {saving ? <Loader2 size={12} className="animate-spin" /> : <Edit3 size={12} />}
                    Save
                  </button>
                  <button onClick={handleGenerateBlog}
                    disabled={working || generated}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-brand-600 hover:bg-brand-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg transition-colors font-semibold">
                    {working && workLabel.includes('blog')
                      ? <><Loader2 size={12} className="animate-spin" /> Writing blog…</>
                      : generated
                        ? <><CheckCircle2 size={12} /> Blog Generated</>
                        : <><Sparkles size={12} /> Generate Blog</>
                    }
                  </button>
                </div>
              </div>
              <Msg type={msg?.type} text={msg?.text} />
            </div>

            {/* Tabs */}
            <div className="flex border-b border-slate-800 bg-slate-900/20 flex-shrink-0 overflow-x-auto">
              {TABS.map(t => {
                const Icon = t.icon;
                return (
                  <button key={t.id} onClick={() => setTab(t.id)}
                    className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap
                      ${tab === t.id
                        ? 'border-brand-500 text-brand-400 bg-brand-500/5'
                        : 'border-transparent text-slate-500 hover:text-slate-300 hover:border-slate-700'}`}>
                    <Icon size={12} /> {t.label}
                  </button>
                );
              })}
            </div>

            {/* Tab content */}
            <div className="flex-1 overflow-y-auto px-6 py-5">
              {renderTab()}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
