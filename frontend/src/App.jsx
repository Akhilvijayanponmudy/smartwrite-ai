import { useState } from 'react';
import {
  LayoutDashboard, MessageSquareText, Sparkles, RefreshCw,
  BookOpen, ChevronRight, Zap, Github
} from 'lucide-react';
import FAQDashboard from './components/FAQDashboard.jsx';
import ContentGenerator from './components/ContentGenerator.jsx';
import ContentUpdater from './components/ContentUpdater.jsx';
import KnowledgeBase from './components/KnowledgeBase.jsx';

const NAV = [
  { id: 'faq',       label: 'FAQ Ranker',    icon: MessageSquareText, badge: null },
  { id: 'generate',  label: 'AI Generate',   icon: Sparkles,           badge: 'AI' },
  { id: 'update',    label: 'Auto-Update',   icon: RefreshCw,          badge: 'AI' },
  { id: 'knowledge', label: 'Knowledge Base',icon: BookOpen,           badge: null },
];

export default function App() {
  const [page, setPage] = useState('faq');

  const pages = {
    faq:       <FAQDashboard />,
    generate:  <ContentGenerator />,
    update:    <ContentUpdater />,
    knowledge: <KnowledgeBase />,
  };

  return (
    <div className="flex h-screen overflow-hidden bg-slate-950">
      {/* Sidebar */}
      <aside className="w-64 shrink-0 flex flex-col border-r border-slate-800 bg-slate-900">
        {/* Logo */}
        <div className="px-5 py-5 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-brand-500 to-purple-500 flex items-center justify-center">
              <Zap size={16} className="text-white" />
            </div>
            <div>
              <p className="font-bold text-white text-sm leading-tight">SmartWrite AI</p>
              <p className="text-xs text-slate-500 leading-tight">Content Engine</p>
            </div>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 p-3 space-y-1">
          {NAV.map(item => {
            const active = page === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setPage(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150
                  ${active
                    ? 'bg-brand-600 text-white shadow-lg shadow-brand-600/20'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800'
                  }`}
              >
                <item.icon size={16} className={active ? 'text-white' : ''} />
                <span className="flex-1 text-left">{item.label}</span>
                {item.badge && (
                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                    active ? 'bg-white/20 text-white' : 'bg-brand-600/20 text-brand-400'
                  }`}>
                    {item.badge}
                  </span>
                )}
                {active && <ChevronRight size={14} />}
              </button>
            );
          })}
        </nav>

        {/* Footer */}
        <div className="p-4 border-t border-slate-800">
          <div className="rounded-lg bg-slate-800/60 p-3 text-xs space-y-1">
            <p className="text-slate-300 font-semibold">SmartWrite AI v1.0</p>
            <p className="text-slate-500">Powered by GPT-4o + RAG</p>
            <div className="flex items-center gap-1.5 mt-2">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              <span className="text-emerald-400">API Connected</span>
            </div>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-y-auto">
        <div className="animate-fade-in">
          {pages[page]}
        </div>
      </main>
    </div>
  );
}
