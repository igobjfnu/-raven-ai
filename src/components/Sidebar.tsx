import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Archive,
  ArchiveRestore,
  BarChart3,
  Brain,
  Check,
  Code2,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  LogOut,
  MessageSquare,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { getVoiceToneLabel } from '../lib/audioEffects';
import { UI_LABELS } from '../lib/i18n';
import type {
  AppLanguage,
  Conversation,
  Project,
  VoiceTone,
  WorkspaceSection,
} from '../types/chat';
import { RavenLogo } from './RavenLogo';

interface SidebarProps {
  user: User;
  conversations: Conversation[];
  projects: Project[];
  activeConversationId: string | null;
  activeSection: WorkspaceSection;
  activeProjectFilter: string;
  isLoadingConversations: boolean;
  isMobileOpen: boolean;
  isDesktopOpen: boolean;
  voiceTone: VoiceTone;
  appLanguage: AppLanguage;
  onCloseMobile: () => void;
  onChangeSection: (section: WorkspaceSection) => void;
  onChangeProjectFilter: (projectId: string) => void;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => Promise<void>;
  onTogglePinConversation: (id: string, nextPinned: boolean) => Promise<void>;
  onToggleArchiveConversation: (id: string, nextArchived: boolean) => Promise<void>;
  onAssignConversationProject: (id: string, projectId: string) => Promise<void>;
  onDeleteConversation: (id: string) => Promise<void>;
  onClearAllConversations: () => Promise<void>;
  onOpenSettings: () => void;
  onSignOut: () => Promise<void>;
}

interface GroupedConversations {
  label: string;
  items: Conversation[];
}

function groupConversationsByDate(
  conversations: Conversation[],
  lang: AppLanguage
): GroupedConversations[] {
  const pinned: Conversation[] = [];
  const today: Conversation[] = [];
  const yesterday: Conversation[] = [];
  const week: Conversation[] = [];
  const older: Conversation[] = [];

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const startOfWeek = startOfToday - 7 * 24 * 60 * 60 * 1000;

  for (const conv of conversations) {
    if (conv.isPinned) {
      pinned.push(conv);
    } else if (conv.updatedAtMs >= startOfToday) {
      today.push(conv);
    } else if (conv.updatedAtMs >= startOfYesterday) {
      yesterday.push(conv);
    } else if (conv.updatedAtMs >= startOfWeek) {
      week.push(conv);
    } else {
      older.push(conv);
    }
  }

  const groups: GroupedConversations[] = [];
  if (pinned.length) groups.push({ label: lang === 'en' ? 'Pinned' : 'المثبتة', items: pinned });
  if (today.length) groups.push({ label: lang === 'en' ? 'Today' : 'اليوم', items: today });
  if (yesterday.length) groups.push({ label: lang === 'en' ? 'Yesterday' : 'أمس', items: yesterday });
  if (week.length) groups.push({ label: lang === 'en' ? 'Last 7 days' : 'آخر 7 أيام', items: week });
  if (older.length) groups.push({ label: lang === 'en' ? 'Older' : 'أقدم', items: older });
  return groups;
}

function normalizeForSearch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .trim();
}

function renderHighlightedTitle(title: string, query: string) {
  const trimmed = query.trim();
  if (!trimmed) return title;

  const lowerTitle = title.toLowerCase();
  const lowerQuery = trimmed.toLowerCase();
  const idx = lowerTitle.indexOf(lowerQuery);
  if (idx === -1) return title;

  const before = title.slice(0, idx);
  const match = title.slice(idx, idx + trimmed.length);
  const after = title.slice(idx + trimmed.length);

  return (
    <>
      {before}
      <mark className="bg-violet-500/30 text-violet-100 rounded px-0.5">{match}</mark>
      {after}
    </>
  );
}

export function Sidebar({
  user,
  conversations,
  projects,
  activeConversationId,
  activeSection,
  activeProjectFilter,
  isLoadingConversations,
  isMobileOpen,
  isDesktopOpen,
  voiceTone,
  appLanguage,
  onCloseMobile,
  onChangeSection,
  onChangeProjectFilter,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onTogglePinConversation,
  onToggleArchiveConversation,
  onAssignConversationProject,
  onDeleteConversation,
  onClearAllConversations,
  onOpenSettings,
  onSignOut,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [assigningProjectId, setAssigningProjectId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const labels = UI_LABELS[appLanguage];

  const workspaceItems: { id: WorkspaceSection; label: string; icon: typeof MessageSquare }[] = [
    { id: 'chat', label: labels.chat, icon: MessageSquare },
    { id: 'images', label: labels.images, icon: ImageIcon },
    { id: 'documents', label: labels.documents, icon: FileText },
    { id: 'codelab', label: labels.codelab, icon: Code2 },
    { id: 'datalab', label: labels.datalab, icon: BarChart3 },
    { id: 'library', label: labels.library, icon: Brain },
  ];

  const archivedCount = useMemo(
    () => conversations.filter((c) => c.isArchived).length,
    [conversations]
  );

  const filteredConversations = useMemo(() => {
    const q = normalizeForSearch(searchQuery);
    return conversations.filter((c) => {
      if (Boolean(c.isArchived) !== showArchived) return false;
      if (activeProjectFilter !== 'all' && c.projectId !== activeProjectFilter) return false;
      if (!q) return true;
      return normalizeForSearch(c.title).includes(q);
    });
  }, [conversations, searchQuery, showArchived, activeProjectFilter]);

  const groups = useMemo(
    () => groupConversationsByDate(filteredConversations, appLanguage),
    [filteredConversations, appLanguage]
  );

  const displayName = user.displayName || user.email?.split('@')[0] || 'مستخدم RAVEN';
  const email = user.email || '';
  const initial = displayName.trim().charAt(0).toUpperCase() || 'R';

  const handleStartEdit = (conv: Conversation) => {
    setConfirmDeleteId(null);
    setAssigningProjectId(null);
    setEditingId(conv.id);
    setEditingTitle(conv.title);
  };

  const handleSaveEdit = async (id: string) => {
    const trimmed = editingTitle.trim();
    setEditingId(null);
    if (trimmed) {
      await onRenameConversation(id, trimmed);
    }
  };

  const sidebarContent = (
    <aside
      aria-label="سجل المحادثات والأقسام"
      className="h-full w-[284px] bg-[#080F1E] border-l border-[#16233E] flex flex-col select-none"
    >
      {/* Top Brand Header */}
      <div className="px-4 pt-3.5 pb-3 flex items-center justify-between gap-2 border-b border-[#121E36]">
        <div className="flex items-center gap-2.5 min-w-0">
          <RavenLogo size={32} className="shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-display text-base font-bold text-white tracking-wide whitespace-nowrap">
                RAVEN
              </span>
            </div>
            <span className="text-[10px] text-violet-300/80 block leading-none tracking-wider">
              by NOVA AI
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="إغلاق القائمة الجانبية"
          className="lg:hidden p-2 rounded-lg text-slate-400 hover:text-white hover:bg-[#121F3B] transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Compact Workspace Switcher */}
      <div className="px-2.5 pt-2.5 pb-2 border-b border-[#121E36] grid grid-cols-3 gap-1">
        {workspaceItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onChangeSection(item.id);
                onCloseMobile();
              }}
              className={`px-1.5 py-2 rounded-xl text-[10px] font-medium flex flex-col items-center justify-center gap-1 transition-colors border ${
                active
                  ? 'bg-violet-600/20 border-violet-500/50 text-violet-100'
                  : 'bg-[#0B1427] border-[#15223D] text-slate-400 hover:text-slate-200 hover:bg-[#0F1B34]'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-violet-300' : 'text-slate-400'}`} />
              <span className="truncate max-w-full leading-tight">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* New Chat Button, Project Filter & Search */}
      <div className="p-3 space-y-2">
        <button
          type="button"
          onClick={() => {
            onChangeSection('chat');
            onNewChat();
            onCloseMobile();
          }}
          className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 whitespace-nowrap"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>{labels.newChat}</span>
        </button>

        {projects.length > 0 && (
          <div className="flex items-center gap-1 overflow-x-auto raven-scroll pb-0.5">
            <button
              type="button"
              onClick={() => onChangeProjectFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-[11px] whitespace-nowrap border ${
                activeProjectFilter === 'all'
                  ? 'bg-blue-600/20 border-blue-500/50 text-blue-200'
                  : 'bg-[#0C162B] border-[#182747] text-slate-400'
              }`}
            >
              {labels.allProjects}
            </button>
            {projects.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onChangeProjectFilter(p.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] whitespace-nowrap border ${
                  activeProjectFilter === p.id
                    ? 'bg-violet-600/25 border-violet-500/50 text-violet-100'
                    : 'bg-[#0C162B] border-[#182747] text-slate-400 hover:text-slate-200'
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>
        )}

        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && searchQuery) {
                setSearchQuery('');
              }
            }}
            placeholder={appLanguage === 'en' ? 'Search conversations...' : 'ابحث في المحادثات...'}
            aria-label="ابحث في عناوين المحادثات"
            className="w-full bg-[#0D172D] border border-[#192848] focus:border-violet-500 rounded-xl pr-9 pl-8 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="مسح نص البحث"
              className="absolute left-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-white hover:bg-[#17284B] transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {archivedCount > 0 && (
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className={`w-full px-2.5 py-1.5 rounded-lg text-[11px] flex items-center justify-between border transition-colors ${
              showArchived
                ? 'bg-violet-600/20 border-violet-500/45 text-violet-200'
                : 'bg-[#0B1325] border-[#15223D] text-slate-400 hover:text-slate-200'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Archive className="w-3.5 h-3.5" />
              <span>{showArchived ? 'عرض المحادثات النشطة' : `المؤرشفة (${archivedCount})`}</span>
            </span>
          </button>
        )}
      </div>

      {/* Conversation History List */}
      <div className="flex-1 overflow-y-auto raven-scroll px-2.5 pb-3 space-y-4">
        {isLoadingConversations ? (
          <div className="space-y-2 px-1.5 pt-2">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-10 rounded-xl bg-[#0E182E] border border-[#16233F] animate-pulse"
              />
            ))}
          </div>
        ) : groups.length === 0 ? (
          <div className="px-3 py-8 text-center space-y-2">
            <p className="text-xs font-medium text-slate-400">
              {searchQuery.trim()
                ? 'لا توجد محادثات مطابقة'
                : showArchived
                ? 'لا توجد محادثات مؤرشفة'
                : 'لا توجد محادثات محفوظة بعد'}
            </p>
            <p className="text-[11px] text-slate-500">
              {searchQuery.trim()
                ? 'جرّب كلمة بحث أخرى'
                : 'ابدأ محادثة جديدة وسيتم حفظها تلقائياً في حسابك'}
            </p>
          </div>
        ) : (
          groups.map((group) => (
            <div key={group.label} className="space-y-1">
              <div className="px-2.5 py-1 text-[11px] font-medium text-slate-500">
                {group.label}
              </div>
              {group.items.map((conv) => {
                const isActive = conv.id === activeConversationId && activeSection === 'chat';
                const isEditing = editingId === conv.id;
                const isConfirmingDelete = confirmDeleteId === conv.id;
                const isAssigningProject = assigningProjectId === conv.id;
                const linkedProject = conv.projectId
                  ? projects.find((p) => p.id === conv.projectId)
                  : undefined;

                return (
                  <div
                    key={conv.id}
                    className={`group relative rounded-xl transition-colors ${
                      isActive
                        ? 'bg-[#132242] text-white border border-violet-500/45'
                        : 'text-slate-300 hover:bg-[#0E182E] border border-transparent'
                    }`}
                  >
                    {isEditing ? (
                      <div className="flex items-center gap-1 p-1.5">
                        <input
                          type="text"
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleSaveEdit(conv.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          autoFocus
                          maxLength={140}
                          className="flex-1 min-w-0 bg-[#070D1B] border border-violet-500 rounded-lg px-2 py-1 text-xs text-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveEdit(conv.id)}
                          aria-label="حفظ العنوان"
                          className="p-1.5 rounded-lg text-violet-300 hover:bg-[#192B52]"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          aria-label="إلغاء التعديل"
                          className="p-1.5 rounded-lg text-slate-400 hover:bg-[#192B52]"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : isConfirmingDelete ? (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-xs">
                        <span className="text-red-300 truncate">حذف المحادثة؟</span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              setConfirmDeleteId(null);
                              await onDeleteConversation(conv.id);
                            }}
                            className="px-2 py-1 rounded-md bg-red-600/90 hover:bg-red-500 text-white text-[11px] font-medium"
                          >
                            حذف
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 rounded-md bg-[#16233E] text-slate-300 text-[11px]"
                          >
                            إلغاء
                          </button>
                        </div>
                      </div>
                    ) : isAssigningProject ? (
                      <div className="p-2 space-y-1.5">
                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                          <span>ربط بمشروع</span>
                          <button type="button" onClick={() => setAssigningProjectId(null)}>
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                        <select
                          value={conv.projectId || ''}
                          onChange={async (e) => {
                            await onAssignConversationProject(conv.id, e.target.value);
                            setAssigningProjectId(null);
                          }}
                          className="w-full bg-[#070D1B] border border-[#223663] rounded-lg px-2 py-1 text-[11px] text-white"
                        >
                          <option value="">بدون مشروع</option>
                          {projects.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1 px-2.5 py-2">
                        <button
                          type="button"
                          onClick={() => {
                            onChangeSection('chat');
                            onSelectConversation(conv.id);
                            onCloseMobile();
                          }}
                          className="flex-1 min-w-0 flex items-center gap-2 text-right focus-visible:outline-none"
                        >
                          {conv.isPinned ? (
                            <Pin className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                          ) : (
                            <MessageSquare
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isActive ? 'text-violet-300' : 'text-slate-500'
                              }`}
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <span className="truncate block text-xs font-medium leading-relaxed">
                              {renderHighlightedTitle(conv.title, searchQuery)}
                            </span>
                            {linkedProject && (
                              <span className="text-[10px] text-violet-300/80 truncate block">
                                {linkedProject.name}
                              </span>
                            )}
                          </div>
                        </button>

                        <div
                          className={`flex items-center gap-0.5 shrink-0 transition-opacity ${
                            isActive
                              ? 'opacity-100'
                              : 'opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => void onTogglePinConversation(conv.id, !conv.isPinned)}
                            title={conv.isPinned ? 'إلغاء التثبيت' : 'تثبيت'}
                            aria-label={conv.isPinned ? 'إلغاء التثبيت' : 'تثبيت'}
                            className="p-1 rounded-md text-slate-400 hover:text-violet-300 hover:bg-[#192B52]"
                          >
                            {conv.isPinned ? (
                              <PinOff className="w-3 h-3" />
                            ) : (
                              <Pin className="w-3 h-3" />
                            )}
                          </button>

                          {projects.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setAssigningProjectId(conv.id)}
                              title="ربط بمشروع"
                              aria-label="ربط بمشروع"
                              className="p-1 rounded-md text-slate-400 hover:text-blue-300 hover:bg-[#192B52]"
                            >
                              <FolderOpen className="w-3 h-3" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleStartEdit(conv)}
                            title="تعديل العنوان"
                            aria-label="تعديل عنوان المحادثة"
                            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-[#192B52]"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              void onToggleArchiveConversation(conv.id, !conv.isArchived)
                            }
                            title={conv.isArchived ? 'إلغاء الأرشفة' : 'أرشفة'}
                            aria-label={conv.isArchived ? 'إلغاء الأرشفة' : 'أرشفة'}
                            className="p-1 rounded-md text-slate-400 hover:text-amber-300 hover:bg-[#192B52]"
                          >
                            {conv.isArchived ? (
                              <ArchiveRestore className="w-3 h-3" />
                            ) : (
                              <Archive className="w-3 h-3" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setConfirmDeleteId(conv.id);
                            }}
                            title="حذف"
                            aria-label="حذف المحادثة"
                            className="p-1 rounded-md text-slate-400 hover:text-red-300 hover:bg-red-950/50"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>

      {/* Bottom Actions & User Account */}
      <div className="border-t border-[#14203B] p-3 space-y-2 bg-[#070D1A]">
        {conversations.length > 0 && (
          <div>
            {confirmClearAll ? (
              <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-red-950/35 border border-red-900/50 text-xs">
                <span className="text-red-200 truncate">حذف السجل بالكامل؟</span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      setConfirmClearAll(false);
                      await onClearAllConversations();
                    }}
                    className="px-2 py-1 rounded-md bg-red-600 hover:bg-red-500 text-white text-[11px] font-medium"
                  >
                    تأكيد
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="px-2 py-1 rounded-md bg-[#14223F] text-slate-300 text-[11px]"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="w-full px-3 py-1.5 rounded-xl text-xs text-slate-400 hover:text-red-300 hover:bg-[#111B33] flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>مسح سجل المحادثات</span>
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onCloseMobile();
          }}
          className="w-full px-3 py-2 rounded-xl text-xs text-slate-300 hover:text-white hover:bg-[#111B33] flex items-center justify-between gap-2 transition-colors whitespace-nowrap"
        >
          <span className="flex items-center gap-2">
            <Settings className="w-3.5 h-3.5 text-violet-400 shrink-0" />
            <span>{labels.settings}</span>
          </span>
          <span className="text-[11px] text-slate-400">
            {appLanguage === 'en' ? 'Tone · ' : 'نبرة · '}
            {getVoiceToneLabel(voiceTone, appLanguage)}
          </span>
        </button>

        {/* Authenticated User Profile Row */}
        <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#0D162B] border border-[#182647]">
          <div className="flex items-center gap-2.5 min-w-0">
            {user.photoURL && !avatarFailed ? (
              <img
                src={user.photoURL}
                alt={displayName}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-8 h-8 rounded-lg object-cover shrink-0 border border-[#233966]"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-[#16274D] border border-violet-500/40 flex items-center justify-center text-xs font-bold text-violet-200 shrink-0">
                {initial}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{displayName}</p>
              <p className="text-[11px] text-slate-400 truncate" dir="ltr">
                {email}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void onSignOut()}
            aria-label={labels.signOut}
            title={labels.signOut}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-[#192A4F] transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {isDesktopOpen && <div className="hidden lg:block h-full shrink-0">{sidebarContent}</div>}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
            aria-hidden="true"
          />
          <div className="relative z-10 h-full shadow-2xl">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
