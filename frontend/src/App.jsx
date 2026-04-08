import { useState } from 'react';
import {
  LayoutDashboard, MessageSquareText, Sparkles, RefreshCw,
  BookOpen, ChevronRight, Zap, GitBranch, Settings, Brain, Users,
  ChevronDown,
} from 'lucide-react';
import FAQDashboard    from './components/FAQDashboard.jsx';
import ContentGenerator from './components/ContentGenerator.jsx';
import ContentUpdater  from './components/ContentUpdater.jsx';
import KnowledgeBase   from './components/KnowledgeBase.jsx';
import ContentPipeline from './components/ContentPipeline.jsx';
import UpdateCampaigns from './components/UpdateCampaigns.jsx';
import WordPressSetup  from './components/WordPressSetup.jsx';
import RAGLearner      from './components/RAGLearner.jsx';
import Writers         from './components/Writers.jsx';
import { WriterProvider, useWriter } from './context/WriterContext.jsx';


const NAV_SECTIONS = [
  {
    label: 'Content',
    items: [
      { id: 'pipeline', label: 'Content Pipeline', icon: GitBranch,          badge: 'NEW', badgeColor: 'emerald' },
      { id: 'generate', label: 'AI Generator',     icon: Sparkles,            badge: 'AI',  badgeColor: 'brand'   },
      { id: 'updates',  label: 'Auto-Update',      icon: RefreshCw,           badge: 'AI',  badgeColor: 'brand'   },
    ],
  },
  {
    label: 'Support',
    items: [
      { id: 'faq', label: 'FAQ Ranker', icon: MessageSquareText, badge: null },
    ],
  },
  {
    label: 'Knowledge',
    items: [
      { id: 'rag',      label: 'RAG Learning',   icon: Brain,    badge: 'NEW', badgeColor: 'purple' },
      { id: 'knowledge', label: 'Knowledge Base', icon: BookOpen, badge: null },
      { id: 'writers',  label: 'Writer Profiles', icon: Users,    badge: null },
    ],
  },
  {
    label: 'Setup',
    items: [
      { id: 'setup', label: 'WP & Style Setup', icon: Settings, badge: null },
    ],
  },
];

const BADGE_COLORS = {
  emerald: 'bg-emerald-500/20 text-emerald-300',
  brand:   'bg-brand-500/20 text-brand-400',
  purple:  'bg-purple-500/20 text-purple-300',
  orange:  'bg-orange-500/20 text-orange-300',
};

const PAGES = {
  pipeline:  ContentPipeline,
  generate:  ContentGenerator,
  updates:   UpdateCampaigns,
  faq:       FAQDashboard,
  rag:       RAGLearner,
  knowledge: KnowledgeBase,
  writers:   Writers,
  setup:     WordPressSetup,
};

// ── Avatar helper ─────────────────────────────────────────────────
const AVATAR_BG = {
  brand: 'bg-brand-500', purple: 'bg-purple-500', emerald: 'bg-emerald-500',
  orange: 'bg-orange-500', rose: 'bg-rose-500', sky: 'bg-sky-500',
};
function initials(name) { return (name || '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase(); }

// ── Sidebar writer selector ───────────────────────────────────────
function ActiveWriterSelector() {
  const { writers, activeWriter, activeWriterId, selectWriter } = useWriter();
  const [open, setOpen] = useState(false);

  const trainedWriters = writers.filter(w => w.skill_up_status === 'ready');
  const displayName    = activeWriter ? activeWriter.name : 'Default Style';
  const displayColor   = activeWriter ? (AVATAR_BG[activeWriter.avatar_color] || 'bg-brand-500') : 'bg-slate-600';

  return (
    <div className="p-3 border-t border-slate-800 relative">
      <p className="text-[9px] font-semibold text-slate-600 uppercase tracking-widest mb-1.5 px-1">Active Writer</p>
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg bg-slate-800/60 hover:bg-slate-800 transition-colors text-left"
      >
        <div className={`w-6 h-6 rounded-full ${displayColor} flex items-center justify-center text-[10px] font-bold text-white shrink-0`}>
          {activeWriter ? initials(activeWriter.name) : <Users size={10}/>}
        </div>
        <span className="flex-1 text-xs text-slate-200 truncate">{displayName}</span>
        <ChevronDown size={11} className={`text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`}/>
      </button>

      {open && (
        <div className="absolute bottom-full left-3 right-3 mb-1 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl shadow-black/50 overflow-hidden z-50">
          <div className="max-h-52 overflow-y-auto">
            {/* Default option */}
            <button
              onClick={() => { selectWriter(null); setOpen(false); }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-xs hover:bg-slate-800 transition-colors ${!activeWriterId ? 'bg-brand-600/20 text-brand-300' : 'text-slate-300'}`}
            >
              <div className="w-6 h-6 rounded-full bg-slate-600 flex items-center justify-center shrink-0">
                <Users size={10} className="text-slate-300"/>
              </div>
              <div className="flex-1 text-left">
                <p className="font-medium leading-tight">Default Style</p>
                <p className="text-[10px] text-slate-500">No writer profile applied</p>
              </div>
              {!activeWriterId && <span className="w-1.5 h-1.5 rounded-full bg-brand-400"/>}
            </button>

            {/* Trained writers */}
            {trainedWriters.map(w => (
              <button
                key={w.id}
                onClick={() => { selectWriter(w.id); setOpen(false); }}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-xs hover:bg-slate-800 transition-colors ${activeWriterId === w.id ? 'bg-brand-600/20 text-brand-300' : 'text-slate-300'}`}
              >
                <div className={`w-6 h-6 rounded-full ${AVATAR_BG[w.avatar_color] || 'bg-brand-500'} flex items-center justify-center text-[10px] font-bold text-white shrink-0`}>
                  {initials(w.name)}
                </div>
                <div className="flex-1 text-left">
                  <p className="font-medium leading-tight truncate">{w.name}</p>
                  <p className="text-[10px] text-slate-500 truncate">{w.style_profile?.tone || 'Voice trained'}</p>
                </div>
                {activeWriterId === w.id && <span className="w-1.5 h-1.5 rounded-full bg-brand-400"/>}
              </button>
            ))}

            {/* Untrained writers (disabled) */}
            {writers.filter(w => w.skill_up_status !== 'ready').map(w => (
              <div key={w.id} className="flex items-center gap-2.5 px-3 py-2.5 text-xs opacity-40 cursor-not-allowed">
                <div className={`w-6 h-6 rounded-full ${AVATAR_BG[w.avatar_color] || 'bg-brand-500'} flex items-center justify-center text-[10px] font-bold text-white shrink-0`}>
                  {initials(w.name)}
                </div>
                <div className="flex-1 text-left">
                  <p className="font-medium leading-tight truncate">{w.name}</p>
                  <p className="text-[10px] text-slate-500">Not trained yet — run Skill Up</p>
                </div>
              </div>
            ))}

            {writers.length === 0 && (
              <div className="px-3 py-4 text-center text-xs text-slate-500">
                No writers yet — add profiles in Writer Profiles
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main App shell ────────────────────────────────────────────────
function AppShell() {
  const [page, setPage] = useState('pipeline');
  const { activeWriter } = useWriter();
  const PageComponent = PAGES[page] || ContentPipeline;

  return (
    <div className="flex h-screen overflow-hidden bg-slate-950">
      {/* Sidebar */}
      <aside className="w-60 shrink-0 flex flex-col border-r border-slate-800 bg-slate-900">
        {/* Logo */}
        <div className="px-4 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-brand-500 to-purple-500 flex items-center justify-center">
              <Zap size={16} className="text-white"/>
            </div>
            <div>
              <p className="font-bold text-white text-sm leading-tight">SmartWrite AI</p>
              <p className="text-[10px] text-slate-500 leading-tight">Content Engine v2</p>
            </div>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 p-2 overflow-y-auto space-y-4 pt-3">
          {NAV_SECTIONS.map(section => (
            <div key={section.label}>
              <p className="text-[10px] font-semibold text-slate-600 uppercase tracking-widest px-3 mb-1">{section.label}</p>
              <div className="space-y-0.5">
                {section.items.map(item => {
                  const active = page === item.id;
                  return (
                    <button key={item.id} onClick={() => setPage(item.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-150
                        ${active ? 'bg-brand-600 text-white shadow-lg shadow-brand-600/20' : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800'}`}>
                      <item.icon size={15} className={active ? 'text-white' : ''}/>
                      <span className="flex-1 text-left text-xs">{item.label}</span>
                      {item.badge && (
                        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${active ? 'bg-white/20 text-white' : BADGE_COLORS[item.badgeColor]}`}>
                          {item.badge}
                        </span>
                      )}
                      {active && <ChevronRight size={12}/>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Active writer selector */}
        <ActiveWriterSelector />

        {/* Footer */}
        <div className="p-3 border-t border-slate-800">
          <div className="rounded-lg bg-slate-800/60 p-2.5 text-xs space-y-1.5">
            <p className="text-slate-300 font-semibold text-[11px]">SmartWrite AI v2.0</p>
            <p className="text-slate-500 text-[10px]">GPT-4o + RAG + WordPress</p>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="flex items-center gap-1 text-[10px] text-emerald-400"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"/>API Live</span>
              {activeWriter && (
                <span className="flex items-center gap-1 text-[10px] text-brand-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-brand-400"/>
                  {activeWriter.name.split(' ')[0]}
                </span>
              )}
            </div>
          </div>
        </div>
      </aside>

      {/* Main */}
      <main className="flex-1 overflow-y-auto">
        <div className="animate-fade-in min-h-full">
          <PageComponent />
        </div>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <WriterProvider>
      <AppShell />
    </WriterProvider>
  );
}
