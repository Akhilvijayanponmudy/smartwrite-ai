import { useState } from 'react';
import {
  LayoutDashboard, MessageSquareText, Sparkles, RefreshCw,
  BookOpen, ChevronRight, Zap, GitBranch, Globe, Settings
} from 'lucide-react';
import FAQDashboard    from './components/FAQDashboard.jsx';
import ContentGenerator from './components/ContentGenerator.jsx';
import ContentUpdater  from './components/ContentUpdater.jsx';
import KnowledgeBase   from './components/KnowledgeBase.jsx';
import ContentPipeline from './components/ContentPipeline.jsx';
import UpdateCampaigns from './components/UpdateCampaigns.jsx';
import WordPressSetup  from './components/WordPressSetup.jsx';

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
      { id: 'faq',       label: 'FAQ Ranker',    icon: MessageSquareText, badge: null },
    ],
  },
  {
    label: 'Knowledge',
    items: [
      { id: 'knowledge', label: 'Knowledge Base', icon: BookOpen, badge: null },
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
};

const PAGES = {
  pipeline: ContentPipeline,
  generate: ContentGenerator,
  updates:  UpdateCampaigns,
  faq:      FAQDashboard,
  knowledge: KnowledgeBase,
  setup:    WordPressSetup,
};

export default function App() {
  const [page, setPage] = useState('pipeline');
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

        {/* Footer */}
        <div className="p-3 border-t border-slate-800">
          <div className="rounded-lg bg-slate-800/60 p-2.5 text-xs space-y-1.5">
            <p className="text-slate-300 font-semibold text-[11px]">SmartWrite AI v2.0</p>
            <p className="text-slate-500 text-[10px]">GPT-4o + RAG + WordPress</p>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="flex items-center gap-1 text-[10px] text-emerald-400"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"/>API Live</span>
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
