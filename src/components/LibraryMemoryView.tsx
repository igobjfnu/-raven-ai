import { useMemo, useState } from 'react';
import {
  Archive,
  Bookmark,
  Brain,
  Check,
  Download,
  FolderPlus,
  Layers,
  Loader2,
  Menu,
  MessageSquarePlus,
  PanelRight,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { downloadTextFile } from '../lib/i18n';
import type {
  AppLanguage,
  ChatMessage,
  Conversation,
  MemoryCategory,
  MemoryItem,
  MemoryScope,
  Project,
  ProjectColor,
  SavedItem,
  SavedItemKind,
} from '../types/chat';
import { MarkdownRenderer } from './MarkdownRenderer';

type SubTab = 'memory' | 'projects' | 'library';

interface ExtractedSuggestion {
  title: string;
  content: string;
  category: MemoryCategory;
}

interface LibraryMemoryViewProps {
  appLanguage: AppLanguage;
  isDesktopSidebarOpen: boolean;
  onToggleDesktopSidebar: () => void;
  onOpenMobileSidebar: () => void;
  getAuthToken: () => Promise<string | null>;

  memories: MemoryItem[];
  projects: Project[];
  libraryItems: SavedItem[];
  conversations: Conversation[];
  activeConversation: Conversation | null;
  activeMessages: ChatMessage[];
  memoryEnabled: boolean;

  onToggleMemoryEnabled: (enabled: boolean) => void;
  onCreateMemory: (params: {
    scope: MemoryScope;
    scopeId: string;
    category: MemoryCategory;
    title: string;
    content: string;
  }) => Promise<void>;
  onUpdateMemory: (
    id: string,
    updates: {
      scope: MemoryScope;
      scopeId: string;
      category: MemoryCategory;
      title: string;
      content: string;
      isActive: boolean;
    }
  ) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  onUpdateConversationSummary: (conversationId: string, summary: string) => Promise<void>;

  onCreateProject: (params: {
    name: string;
    description?: string;
    instructions?: string;
    color: ProjectColor;
  }) => Promise<void>;
  onUpdateProject: (
    id: string,
    updates: { name: string; description?: string; instructions?: string; color: ProjectColor }
  ) => Promise<void>;
  onDeleteProject: (id: string) => Promise<void>;
  onStartChatInProject: (projectId: string) => void;

  onDeleteSavedItem: (id: string) => Promise<void>;
}

const PROJECT_COLORS: { id: ProjectColor; label: string; dot: string }[] = [
  { id: 'violet', label: 'بنفسجي', dot: 'bg-violet-500' },
  { id: 'blue', label: 'أزرق', dot: 'bg-blue-500' },
  { id: 'indigo', label: 'نيلي', dot: 'bg-indigo-500' },
  { id: 'emerald', label: 'زمردي', dot: 'bg-emerald-500' },
  { id: 'amber', label: 'كهرماني', dot: 'bg-amber-500' },
];

export function LibraryMemoryView({
  appLanguage,
  isDesktopSidebarOpen,
  onToggleDesktopSidebar,
  onOpenMobileSidebar,
  getAuthToken,
  memories,
  projects,
  libraryItems,
  conversations,
  activeConversation,
  activeMessages,
  memoryEnabled,
  onToggleMemoryEnabled,
  onCreateMemory,
  onUpdateMemory,
  onDeleteMemory,
  onUpdateConversationSummary,
  onCreateProject,
  onUpdateProject,
  onDeleteProject,
  onStartChatInProject,
  onDeleteSavedItem,
}: LibraryMemoryViewProps) {
  const [subTab, setSubTab] = useState<SubTab>('memory');

  // Memory state
  const [memScopeFilter, setMemScopeFilter] = useState<'all' | MemoryScope>('all');
  const [memTitle, setMemTitle] = useState('');
  const [memContent, setMemContent] = useState('');
  const [memCategory, setMemCategory] = useState<MemoryCategory>('fact');
  const [memScope, setMemScope] = useState<MemoryScope>('global');
  const [memScopeId, setMemScopeId] = useState('global');
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [extractedSummary, setExtractedSummary] = useState('');
  const [suggestions, setSuggestions] = useState<ExtractedSuggestion[]>([]);

  // Project form state
  const [editingProjId, setEditingProjId] = useState<string | null>(null);
  const [projName, setProjName] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projInst, setProjInst] = useState('');
  const [projColor, setProjColor] = useState<ProjectColor>('violet');

  // Library state
  const [libKindFilter, setLibKindFilter] = useState<'all' | SavedItemKind>('all');
  const [libSearch, setLibSearch] = useState('');
  const [previewItem, setPreviewItem] = useState<SavedItem | null>(null);

  const filteredMemories = useMemo(() => {
    if (memScopeFilter === 'all') return memories;
    return memories.filter((m) => m.scope === memScopeFilter);
  }, [memories, memScopeFilter]);

  const filteredLibrary = useMemo(() => {
    const q = libSearch.trim().toLowerCase();
    return libraryItems.filter((item) => {
      if (libKindFilter !== 'all' && item.kind !== libKindFilter) return false;
      if (!q) return true;
      return item.title.toLowerCase().includes(q) || item.content.toLowerCase().includes(q);
    });
  }, [libraryItems, libKindFilter, libSearch]);

  const handleExtractFromChat = async () => {
    if (!activeConversation || activeMessages.length === 0 || isExtracting) return;
    setIsExtracting(true);
    setExtractError(null);
    setSuggestions([]);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('يرجى تسجيل الدخول للمتابعة.');
      const res = await fetch('/api/memory/extract', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          messages: activeMessages.map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        summary?: string;
        memories?: ExtractedSuggestion[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'تعذر استخلاص الذاكرة.');
      }
      if (data.summary) setExtractedSummary(data.summary);
      setSuggestions(Array.isArray(data.memories) ? data.memories : []);
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'تعذر استخلاص الذاكرة.');
    } finally {
      setIsExtracting(false);
    }
  };

  const handleSaveProjectForm = async () => {
    if (!projName.trim()) return;
    if (editingProjId) {
      await onUpdateProject(editingProjId, {
        name: projName,
        description: projDesc,
        instructions: projInst,
        color: projColor,
      });
    } else {
      await onCreateProject({
        name: projName,
        description: projDesc,
        instructions: projInst,
        color: projColor,
      });
    }
    setEditingProjId(null);
    setProjName('');
    setProjDesc('');
    setProjInst('');
    setProjColor('violet');
  };

  return (
    <main className="flex-1 min-w-0 h-full bg-[#050811] raven-grid-bg flex flex-col">
      <header className="h-14 px-3 sm:px-5 border-b border-[#131F38] bg-[#060B16]/90 backdrop-blur-md flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            aria-label="فتح القائمة"
            className="lg:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-[#111D38]"
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={onToggleDesktopSidebar}
            aria-label={isDesktopSidebarOpen ? 'إخفاء القائمة' : 'إظهار القائمة'}
            className="hidden lg:inline-flex p-2 rounded-lg text-slate-400 hover:text-white hover:bg-[#111D38]"
          >
            <PanelRight className="w-5 h-5" />
          </button>
          <Brain className="w-4 h-4 text-violet-400 shrink-0" />
          <h1 className="text-sm font-semibold text-white truncate">
            {appLanguage === 'en' ? 'Library, Projects & Smart Memory' : 'المكتبة والمشروعات والذاكرة الذكية'}
          </h1>
        </div>
      </header>

      {/* Sub-navigation */}
      <div className="px-4 sm:px-6 pt-4">
        <div className="max-w-5xl mx-auto flex flex-wrap gap-2 border-b border-[#14203B] pb-3">
          {(
            [
              { id: 'memory', label: `الذاكرة الذكية (${memories.length})`, icon: Brain },
              { id: 'projects', label: `المشروعات (${projects.length})`, icon: Layers },
              { id: 'library', label: `المكتبة والملفات (${libraryItems.length})`, icon: Archive },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-violet-600/20 border border-violet-500/50 text-violet-200'
                    : 'bg-[#0A1222] border border-[#192848] text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto raven-scroll p-4 sm:p-6">
        <div className="max-w-5xl mx-auto space-y-5">
          {subTab === 'memory' && (
            <>
              {/* Memory global toggle & extraction */}
              <div className="bg-[#091122] border border-[#192848] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <h2 className="text-sm font-semibold text-white">تفعيل الذاكرة الذكية الاختيارية</h2>
                  <p className="text-xs text-slate-400">
                    يتذكر RAVEN تفضيلاتك والمعلومات التي تعتمدها صراحة فقط. يمكنك الإيقاف أو الحذف في أي وقت.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={memoryEnabled}
                  onClick={() => onToggleMemoryEnabled(!memoryEnabled)}
                  className={`relative flex items-center w-11 h-6 rounded-full transition-colors shrink-0 ${
                    memoryEnabled ? 'bg-violet-600' : 'bg-[#172544]'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                      memoryEnabled ? '-translate-x-6' : '-translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {activeConversation && activeMessages.length > 0 && (
                <div className="bg-[#091122] border border-[#192848] rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-slate-300">
                      المحادثة المفتوحة: <strong className="text-white">{activeConversation.title}</strong>
                    </div>
                    <button
                      type="button"
                      disabled={isExtracting}
                      onClick={() => void handleExtractFromChat()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-xs font-semibold"
                    >
                      {isExtracting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>استخلاص ذكريات مقترحة من المحادثة</span>
                    </button>
                  </div>

                  {extractError && (
                    <div className="text-xs text-red-300 bg-red-950/40 border border-red-800/60 rounded-xl p-2.5">
                      {extractError}
                    </div>
                  )}

                  {extractedSummary && (
                    <div className="bg-[#060B16] border border-[#1A2B4F] rounded-xl p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-violet-300">ملخص المحادثة المقترح</span>
                        <button
                          type="button"
                          onClick={() => void onUpdateConversationSummary(activeConversation.id, extractedSummary)}
                          className="text-[11px] text-blue-300 hover:text-blue-200"
                        >
                          حفظ كملخص للمحادثة
                        </button>
                      </div>
                      <p className="text-xs text-slate-200 leading-relaxed">{extractedSummary}</p>
                    </div>
                  )}

                  {suggestions.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[11px] text-slate-400">
                        مقترحات للموافقة (لن يتم حفظ أي عنصر قبل ضغط «اعتماد وحفظ»):
                      </p>
                      {suggestions.map((s, idx) => (
                        <div
                          key={idx}
                          className="bg-[#060B16] border border-violet-500/30 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div className="space-y-0.5">
                            <div className="text-xs font-semibold text-white">{s.title}</div>
                            <p className="text-xs text-slate-300">{s.content}</p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={async () => {
                                await onCreateMemory({
                                  scope: 'global',
                                  scopeId: 'global',
                                  category: s.category,
                                  title: s.title,
                                  content: s.content,
                                });
                                setSuggestions((prev) => prev.filter((_, i) => i !== idx));
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-600 text-white text-[11px] font-semibold"
                            >
                              <Check className="w-3 h-3" />
                              <span>اعتماد وحفظ</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setSuggestions((prev) => prev.filter((_, i) => i !== idx))}
                              className="px-2.5 py-1.5 rounded-lg bg-[#101A33] text-slate-400 text-[11px]"
                            >
                              تجاهل
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Add Memory Form */}
              <div className="bg-[#091122] border border-[#192848] rounded-2xl p-4 space-y-3">
                <h3 className="text-xs font-semibold text-white">إضافة معلومة للذاكرة يدوياً</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    value={memTitle}
                    onChange={(e) => setMemTitle(e.target.value)}
                    placeholder="عنوان مختصر (مثلاً: تخصصي، أسلوبي)..."
                    className="bg-[#060B16] border border-[#1A2B4F] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-500"
                  />
                  <select
                    value={memCategory}
                    onChange={(e) => setMemCategory(e.target.value as MemoryCategory)}
                    className="bg-[#060B16] border border-[#1A2B4F] rounded-xl px-3 py-2 text-xs text-slate-200"
                  >
                    <option value="fact">معلومة شخصية / مهنية</option>
                    <option value="preference">تفضيل شخصي</option>
                    <option value="style">أسلوب الرد المفضل</option>
                    <option value="project">سياق مشروع</option>
                  </select>
                  <select
                    value={memScope}
                    onChange={(e) => {
                      const next = e.target.value as MemoryScope;
                      setMemScope(next);
                      if (next === 'global') setMemScopeId('global');
                      else if (next === 'project' && projects[0]) setMemScopeId(projects[0].id);
                      else if (next === 'conversation' && activeConversation) setMemScopeId(activeConversation.id);
                    }}
                    className="bg-[#060B16] border border-[#1A2B4F] rounded-xl px-3 py-2 text-xs text-slate-200"
                  >
                    <option value="global">عامة (لكل المحادثات)</option>
                    <option value="project">خاصة بمشروع</option>
                    {activeConversation && <option value="conversation">للمحادثة الحالية فقط</option>}
                  </select>
                </div>

                {memScope === 'project' && projects.length > 0 && (
                  <select
                    value={memScopeId}
                    onChange={(e) => setMemScopeId(e.target.value)}
                    className="w-full bg-[#060B16] border border-[#1A2B4F] rounded-xl px-3 py-2 text-xs text-slate-200"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        مشروع: {p.name}
                      </option>
                    ))}
                  </select>
                )}

                <textarea
                  rows={2}
                  value={memContent}
                  onChange={(e) => setMemContent(e.target.value)}
                  placeholder="اكتب المعلومة التي تريد أن يتذكرها RAVEN..."
                  className="w-full bg-[#060B16] border border-[#1A2B4F] rounded-xl p-3 text-xs text-slate-100 focus:outline-none focus:border-violet-500"
                />

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={!memContent.trim()}
                    onClick={async () => {
                      await onCreateMemory({
                        scope: memScope,
                        scopeId: memScope === 'global' ? 'global' : memScopeId,
                        category: memCategory,
                        title: memTitle || 'معلومة محفوظة',
                        content: memContent,
                      });
                      setMemTitle('');
                      setMemContent('');
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة إلى الذاكرة</span>
                  </button>
                </div>
              </div>

              {/* Saved Memories List */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { id: 'all', label: 'الكل' },
                      { id: 'global', label: 'عامة' },
                      { id: 'project', label: 'المشروعات' },
                      { id: 'conversation', label: 'المحادثات' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setMemScopeFilter(f.id)}
                      className={`px-3 py-1 rounded-lg text-xs border ${
                        memScopeFilter === f.id
                          ? 'bg-violet-600/25 border-violet-500 text-violet-200'
                          : 'bg-[#091122] border-[#192848] text-slate-400'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {filteredMemories.length === 0 ? (
                  <div className="bg-[#091122] border border-[#192848] rounded-2xl p-8 text-center text-xs text-slate-400">
                    لا توجد ذكريات محفوظة في هذا النطاق حالياً.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {filteredMemories.map((m) => (
                      <div
                        key={m.id}
                        className={`bg-[#091122] border rounded-2xl p-4 space-y-2 ${
                          m.isActive ? 'border-[#1E3159]' : 'border-[#141D33] opacity-65'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-semibold text-white">{m.title}</div>
                            <span className="text-[10px] text-violet-300">
                              {m.scope === 'global' ? 'عامة' : m.scope === 'project' ? 'مشروع' : 'محادثة'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                void onUpdateMemory(m.id, {
                                  scope: m.scope,
                                  scopeId: m.scopeId,
                                  category: m.category,
                                  title: m.title,
                                  content: m.content,
                                  isActive: !m.isActive,
                                })
                              }
                              className={`px-2 py-1 rounded-lg text-[10px] border ${
                                m.isActive
                                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                  : 'bg-[#0E182E] border-[#20325A] text-slate-400'
                              }`}
                            >
                              {m.isActive ? 'مفعّلة' : 'معطّلة'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteMemory(m.id)}
                              aria-label="حذف الذاكرة"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-300 hover:bg-red-950/40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">{m.content}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {subTab === 'projects' && (
            <>
              <div className="bg-[#091122] border border-[#192848] rounded-2xl p-4 space-y-3">
                <h2 className="text-xs font-semibold text-white flex items-center gap-2">
                  <FolderPlus className="w-4 h-4 text-violet-400" />
                  <span>{editingProjId ? 'تعديل المشروع' : 'إنشاء مساحة مشروع جديدة'}</span>
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={projName}
                    onChange={(e) => setProjName(e.target.value)}
                    placeholder="اسم المشروع (مثلاً: تطبيق التجارة، بحث التخرج)..."
                    className="bg-[#060B16] border border-[#1A2B4F] rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-violet-500"
                  />
                  <input
                    type="text"
                    value={projDesc}
                    onChange={(e) => setProjDesc(e.target.value)}
                    placeholder="وصف مختصر للمشروع..."
                    className="bg-[#060B16] border border-[#1A2B4F] rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-violet-500"
                  />
                </div>
                <textarea
                  rows={2}
                  value={projInst}
                  onChange={(e) => setProjInst(e.target.value)}
                  placeholder="تعليمات خاصة لـ RAVEN داخل محادثات هذا المشروع (اختياري)..."
                  className="w-full bg-[#060B16] border border-[#1A2B4F] rounded-xl p-3 text-xs text-slate-100 focus:outline-none focus:border-violet-500"
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-400">اللون:</span>
                    {PROJECT_COLORS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setProjColor(c.id)}
                        title={c.label}
                        className={`w-6 h-6 rounded-full ${c.dot} flex items-center justify-center ${
                          projColor === c.id ? 'ring-2 ring-white ring-offset-2 ring-offset-[#091122]' : 'opacity-70'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    {editingProjId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProjId(null);
                          setProjName('');
                          setProjDesc('');
                          setProjInst('');
                        }}
                        className="px-3 py-2 rounded-xl bg-[#0D162C] text-xs text-slate-300"
                      >
                        إلغاء
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!projName.trim()}
                      onClick={() => void handleSaveProjectForm()}
                      className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-semibold"
                    >
                      {editingProjId ? 'حفظ التعديل' : 'إنشاء المشروع'}
                    </button>
                  </div>
                </div>
              </div>

              {projects.length === 0 ? (
                <div className="bg-[#091122] border border-[#192848] rounded-2xl p-8 text-center text-xs text-slate-400">
                  لم تقم بإنشاء أي مشروعات بعد. المشروعات تجمع المحادثات والتعليمات الخاصة بكل هدف في مكان واحد.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {projects.map((p) => {
                    const count = conversations.filter((c) => c.projectId === p.id).length;
                    const colorDot = PROJECT_COLORS.find((c) => c.id === p.color)?.dot || 'bg-violet-500';
                    return (
                      <div
                        key={p.id}
                        className="bg-[#091122] border border-[#192848] rounded-2xl p-4 space-y-3 flex flex-col justify-between"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className={`w-2.5 h-2.5 rounded-full ${colorDot} shrink-0`} />
                              <h3 className="text-sm font-semibold text-white truncate">{p.name}</h3>
                            </div>
                            <span className="text-[11px] text-slate-400 tabular-nums">
                              {count} محادثة
                            </span>
                          </div>
                          {p.description && <p className="text-xs text-slate-300">{p.description}</p>}
                          {p.instructions && (
                            <p className="text-[11px] text-violet-300/90 bg-[#060B16] border border-[#182647] rounded-lg p-2">
                              {p.instructions}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#14203B]">
                          <button
                            type="button"
                            onClick={() => onStartChatInProject(p.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600/20 hover:bg-violet-600/35 border border-violet-500/40 text-xs text-violet-200"
                          >
                            <MessageSquarePlus className="w-3.5 h-3.5" />
                            <span>محادثة في المشروع</span>
                          </button>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingProjId(p.id);
                                setProjName(p.name);
                                setProjDesc(p.description || '');
                                setProjInst(p.instructions || '');
                                setProjColor(p.color);
                              }}
                              aria-label="تعديل المشروع"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#152447]"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteProject(p.id)}
                              aria-label="حذف المشروع"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-300 hover:bg-red-950/40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {subTab === 'library' && (
            <>
              <div className="flex flex-col sm:flex-row gap-3 justify-between">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'الكل' },
                      { id: 'document', label: 'مستندات' },
                      { id: 'code', label: 'أكواد' },
                      { id: 'data_report', label: 'تحليلات' },
                      { id: 'note', label: 'ملاحظات' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setLibKindFilter(f.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs border ${
                        libKindFilter === f.id
                          ? 'bg-violet-600/25 border-violet-500 text-violet-200'
                          : 'bg-[#091122] border-[#192848] text-slate-400'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="relative sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={libSearch}
                    onChange={(e) => setLibSearch(e.target.value)}
                    placeholder="ابحث في المكتبة..."
                    className="w-full bg-[#091122] border border-[#192848] rounded-xl pr-8 pl-3 py-1.5 text-xs text-white focus:outline-none focus:border-violet-500"
                  />
                </div>
              </div>

              {filteredLibrary.length === 0 ? (
                <div className="bg-[#091122] border border-[#192848] rounded-2xl p-8 text-center text-xs text-slate-400">
                  المكتبة فارغة حالياً. يمكنك حفظ أي رد من المحادثة أو مستند أو كود أو تحليل بيانات للرجوع إليه لاحقاً.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredLibrary.map((item) => (
                    <div
                      key={item.id}
                      className="bg-[#091122] border border-[#192848] rounded-2xl p-4 space-y-2.5 flex flex-col justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-xs sm:text-sm font-semibold text-white truncate flex items-center gap-1.5">
                            <Bookmark className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                            <span className="truncate">{item.title}</span>
                          </h3>
                          <span className="text-[10px] font-mono-code text-slate-400 uppercase" dir="ltr">
                            {item.format}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 line-clamp-3 leading-relaxed">
                          {item.content}
                        </p>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-[#14203B]">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewItem(item)}
                            className="px-2.5 py-1 rounded-lg bg-[#0E1832] hover:bg-[#16254A] text-[11px] text-blue-200"
                          >
                            عرض
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadTextFile(
                                item.content,
                                `${item.title.slice(0, 32) || 'raven-item'}.${item.format === 'code' ? 'txt' : item.format === 'pdf' ? 'md' : item.format}`
                              )
                            }
                            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#152447]"
                            title="تنزيل"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => void onDeleteSavedItem(item.id)}
                          aria-label="حذف العنصر"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-300 hover:bg-red-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Preview Modal */}
      {previewItem && (
        <div
          dir="rtl"
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setPreviewItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-[#091122] border border-[#1E3159] rounded-2xl overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-3.5 border-b border-[#162442] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white truncate">{previewItem.title}</h3>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 max-h-[70dvh] overflow-y-auto raven-scroll">
              <MarkdownRenderer content={previewItem.content} />
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
