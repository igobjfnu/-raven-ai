import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
} from 'react';
import {
  ArrowUp,
  AudioLines,
  BookmarkPlus,
  Brain,
  Camera,
  Check,
  Copy,
  ExternalLink,
  FileCode2,
  FileDown,
  FileSpreadsheet,
  FileText,
  FileType2,
  Globe,
  Image as ImageIcon,
  Loader2,
  Menu,
  Mic,
  MicOff,
  Minimize2,
  PanelRight,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Share2,
  Square,
  SquarePen,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import { useSpeechRecognition, type SpeechLanguage } from '../hooks/useSpeechRecognition';
import {
  formatFileSizeArabic,
  preparePendingAttachments,
} from '../lib/attachmentHelpers';
import { getPersonalizedGreeting } from '../lib/i18n';
import type {
  AttachmentKind,
  ChatMessage,
  Conversation,
  MessageFeedback,
  PendingAttachment,
  ReasoningMode,
  StarterPrompt,
  UserPreferences,
} from '../types/chat';
import { getVoiceToneLabel } from '../lib/audioEffects';
import { CameraCaptureModal } from './CameraCaptureModal';
import { MarkdownRenderer } from './MarkdownRenderer';
import { RavenLogo } from './RavenLogo';

const SPEECH_LANG_LABELS: Record<SpeechLanguage, string> = {
  'ar-IQ': 'عراقي',
  'ar-SA': 'عربي',
  'en-US': 'EN',
};

type MessageSearchRoleFilter = 'all' | 'user' | 'assistant';

function normalizeSearchText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // Strip Arabic diacritics & tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ComposerDraftSeed {
  id: string;
  attachment?: PendingAttachment;
  prompt?: string;
}

interface ChatViewportProps {
  activeConversation: Conversation | null;
  messages: ChatMessage[];
  streamingMessage: ChatMessage | null;
  isLoadingMessages: boolean;
  isGenerating: boolean;
  isOnline: boolean;
  retryStatus?: string | null;
  reasoningMode: ReasoningMode;
  useWebSearch: boolean;
  preferences: UserPreferences;
  userDisplayName: string;
  speakingMessageId: string | null;
  loadingTtsMessageId: string | null;
  ttsError: string | null;
  errorText: string | null;
  isDesktopSidebarOpen: boolean;
  draftSeed?: ComposerDraftSeed | null;
  onConsumeDraftSeed?: () => void;
  onToggleDesktopSidebar: () => void;
  onOpenMobileSidebar: () => void;
  onNewChat: () => void;
  onChangeReasoningMode: (mode: ReasoningMode) => void;
  onToggleWebSearch: () => void;
  onSendMessage: (content: string, attachments?: PendingAttachment[]) => void;
  onEditUserMessage: (messageId: string, newContent: string) => Promise<void>;
  onStopGenerating: () => void;
  onRegenerateLast: () => void;
  onRetryError: () => void;
  onExportTxt: () => void;
  onExportPdf: () => void;
  onSpeakMessage: (id: string, text: string) => void;
  onStopSpeaking: () => void;
  onClearTtsError: () => void;
  onOpenSettings: () => void;
  onExitZenMode: () => void;
  onOpenVoiceCall: () => void;
  onRateMessage?: (messageId: string, feedback: MessageFeedback) => void;
  onSaveReplyToLibrary?: (msg: ChatMessage) => Promise<void>;
  onSaveReplyToMemory?: (msg: ChatMessage) => Promise<void>;
  getAuthToken: () => Promise<string | null>;
}

const STARTER_PROMPTS: StarterPrompt[] = [
  {
    id: 'science',
    title: 'تلخيص وشرح المفاهيم المعقدة',
    category: 'المعرفة والتعلّم',
    prompt: 'اشرح لي نظرية الحوسبة الكمية بأسلوب مبسط وواضح مع أمثلة من الواقع العملي.',
  },
  {
    id: 'writing',
    title: 'كتابة مقالات ورسائل احترافية',
    category: 'الكتابة والمحتوى',
    prompt: 'ساعدني في صياغة مقترح مشروع احترافي مقنع بالعربية لعرضه على المستثمرين.',
  },
  {
    id: 'strategy',
    title: 'التحليل والمقارنة واتخاذ القرار',
    category: 'الأعمال والتخطيط',
    prompt: 'قارن بين إطلاق متجر إلكتروني مستقل والبيع عبر المنصات الجاهزة من حيث التكلفة والنمو والمخاطر.',
  },
  {
    id: 'code',
    title: 'تطوير البرمجيات وحل المشكلات',
    category: 'الهندسة والبرمجة',
    prompt: 'اقترح بنية تقنية متكاملة وآمنة لبناء منصة خدمات سحابية عالية الأداء مع توضيح قاعدة البيانات.',
  },
];

const REASONING_MODES: { id: ReasoningMode; label: string }[] = [
  { id: 'fast', label: 'سريع' },
  { id: 'balanced', label: 'متوازن' },
  { id: 'deep', label: 'تفكير عميق' },
];

interface AttachmentMenuOption {
  id: string;
  label: string;
  hint: string;
  accept?: string;
  isCamera?: boolean;
  icon: typeof ImageIcon;
}

const ATTACHMENT_MENU_OPTIONS: AttachmentMenuOption[] = [
  {
    id: 'images',
    label: 'رفع الصور',
    hint: 'PNG, JPG, WEBP',
    accept: 'image/*',
    icon: ImageIcon,
  },
  {
    id: 'camera',
    label: 'التقاط صورة بالكاميرا',
    hint: 'تصوير مباشر',
    isCamera: true,
    icon: Camera,
  },
  {
    id: 'pdf',
    label: 'رفع PDF',
    hint: 'مستندات PDF',
    accept: '.pdf,application/pdf',
    icon: FileText,
  },
  {
    id: 'word',
    label: 'رفع ملفات Word',
    hint: 'DOCX, DOC',
    accept: '.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    icon: FileType2,
  },
  {
    id: 'excel',
    label: 'رفع ملفات Excel',
    hint: 'XLSX, XLS, CSV',
    accept: '.xlsx,.xls,.csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv',
    icon: FileSpreadsheet,
  },
  {
    id: 'txt',
    label: 'رفع ملفات TXT',
    hint: 'TXT, MD, JSON',
    accept: '.txt,.md,.markdown,.json,.log,.csv,.tsv,text/plain',
    icon: FileCode2,
  },
  {
    id: 'other',
    label: 'ملفات أخرى مدعومة',
    hint: 'PPTX, RTF, كود',
    accept: '.pptx,.rtf,.xml,.html,.htm,.yaml,.yml,.sql,.py,.js,.ts,.tsx,.jsx,.css',
    icon: Paperclip,
  },
];

function AttachmentKindIcon({ kind }: { kind: AttachmentKind }) {
  switch (kind) {
    case 'image':
      return <ImageIcon className="w-4 h-4 text-blue-400 shrink-0" />;
    case 'pdf':
      return <FileText className="w-4 h-4 text-rose-400 shrink-0" />;
    case 'word':
      return <FileType2 className="w-4 h-4 text-sky-400 shrink-0" />;
    case 'excel':
      return <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />;
    case 'text':
      return <FileCode2 className="w-4 h-4 text-amber-300 shrink-0" />;
    default:
      return <Paperclip className="w-4 h-4 text-slate-300 shrink-0" />;
  }
}

export function ChatViewport({
  activeConversation,
  messages,
  streamingMessage,
  isLoadingMessages,
  isGenerating,
  isOnline,
  retryStatus,
  reasoningMode,
  useWebSearch,
  preferences,
  userDisplayName,
  speakingMessageId,
  loadingTtsMessageId,
  ttsError,
  errorText,
  isDesktopSidebarOpen,
  draftSeed,
  onConsumeDraftSeed,
  onToggleDesktopSidebar,
  onOpenMobileSidebar,
  onNewChat,
  onChangeReasoningMode,
  onToggleWebSearch,
  onSendMessage,
  onEditUserMessage,
  onStopGenerating,
  onRegenerateLast,
  onRetryError,
  onExportTxt,
  onExportPdf,
  onSpeakMessage,
  onStopSpeaking,
  onClearTtsError,
  onOpenSettings,
  onExitZenMode,
  onOpenVoiceCall,
  onRateMessage,
  onSaveReplyToLibrary,
  onSaveReplyToMemory,
  getAuthToken,
}: ChatViewportProps) {
  const isZenMode = preferences.zenMode;
  const [input, setInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedLibId, setSavedLibId] = useState<string | null>(null);
  const [savedMemId, setSavedMemId] = useState<string | null>(null);
  const [speechLang, setSpeechLang] = useState<SpeechLanguage>('ar-IQ');

  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingMsgText, setEditingMsgText] = useState('');
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchRoleFilter, setSearchRoleFilter] = useState<MessageSearchRoleFilter>('all');

  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [isPreparingFiles, setIsPreparingFiles] = useState(false);
  const [isAttachMenuOpen, setIsAttachMenuOpen] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const attachMenuContainerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!draftSeed) return;
    if (draftSeed.prompt) {
      setInput(draftSeed.prompt);
    }
    if (draftSeed.attachment) {
      setPendingAttachments((prev) =>
        prev.some((p) => p.id === draftSeed.attachment?.id)
          ? prev
          : [...prev, draftSeed.attachment!].slice(0, 6)
      );
    }
    onConsumeDraftSeed?.();
  }, [draftSeed, onConsumeDraftSeed]);

  const handleFinalTranscript = useCallback((transcript: string) => {
    setInput((prev) => {
      const trimmedPrev = prev.trimEnd();
      return trimmedPrev ? `${trimmedPrev} ${transcript}` : transcript;
    });
  }, []);

  const {
    isSupported: isSpeechSupported,
    isListening,
    isTranscribing,
    interimTranscript,
    speechError,
    stopListening,
    cancelListening,
    toggleListening,
    clearSpeechError,
  } = useSpeechRecognition({
    language: speechLang,
    onFinalTranscript: handleFinalTranscript,
    getAuthToken,
  });

  const isEn = preferences.appLanguage === 'en';
  const displayedMessages = streamingMessage ? [...messages, streamingMessage] : messages;
  const hasMessages = displayedMessages.length > 0;
  const isSearchActive = Boolean(searchQuery.trim()) || searchRoleFilter !== 'all';

  const filteredMessages = useMemo(() => {
    const normalizedQuery = normalizeSearchText(searchQuery);
    if (!normalizedQuery && searchRoleFilter === 'all') {
      return displayedMessages;
    }
    return displayedMessages.filter((msg) => {
      if (searchRoleFilter !== 'all' && msg.role !== searchRoleFilter) {
        return false;
      }
      if (!normalizedQuery) return true;
      const contentMatch = normalizeSearchText(msg.content).includes(normalizedQuery);
      if (contentMatch) return true;
      const attachmentMatch = msg.attachments?.some((att) =>
        normalizeSearchText(att.name).includes(normalizedQuery)
      );
      if (attachmentMatch) return true;
      const sourceMatch = msg.sources?.some(
        (src) =>
          normalizeSearchText(src.title).includes(normalizedQuery) ||
          normalizeSearchText(src.url).includes(normalizedQuery)
      );
      return Boolean(sourceMatch);
    });
  }, [displayedMessages, searchQuery, searchRoleFilter]);

  useEffect(() => {
    setIsSearchOpen(false);
    setSearchQuery('');
    setSearchRoleFilter('all');
  }, [activeConversation?.id]);

  useEffect(() => {
    if (isSearchOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 0);
    }
  }, [isSearchOpen]);

  useEffect(() => {
    const handleSearchShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f' && hasMessages) {
        event.preventDefault();
        setIsSearchOpen(true);
        window.setTimeout(() => searchInputRef.current?.focus(), 0);
      } else if (event.key === 'Escape' && isSearchOpen) {
        setIsSearchOpen(false);
        setSearchQuery('');
        setSearchRoleFilter('all');
      }
    };
    window.addEventListener('keydown', handleSearchShortcut);
    return () => window.removeEventListener('keydown', handleSearchShortcut);
  }, [hasMessages, isSearchOpen]);

  useEffect(() => {
    if (isSearchActive) return;
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [displayedMessages.length, streamingMessage?.content, isSearchActive]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input]);

  useEffect(() => {
    if (!isAttachMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (
        attachMenuContainerRef.current &&
        !attachMenuContainerRef.current.contains(event.target as Node)
      ) {
        setIsAttachMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsAttachMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isAttachMenuOpen]);

  const attachFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      setAttachmentError(null);
      setIsPreparingFiles(true);
      try {
        const result = await preparePendingAttachments(files, pendingAttachments, {
          autoCompressImages: preferences.autoCompressImages,
        });
        if (result.error) {
          setAttachmentError(result.error);
        } else {
          setPendingAttachments(result.next);
        }
      } catch (err) {
        setAttachmentError(
          err instanceof Error ? err.message : 'تعذر تحضير الملفات المرفقة.'
        );
      } finally {
        setIsPreparingFiles(false);
      }
    },
    [pendingAttachments, preferences.autoCompressImages]
  );

  const handleFileInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    void attachFiles(files);
  };

  const handleAttachmentOptionClick = (option: AttachmentMenuOption) => {
    setIsAttachMenuOpen(false);
    if (option.isCamera) {
      setIsCameraOpen(true);
      return;
    }
    if (fileInputRef.current) {
      fileInputRef.current.accept = option.accept ?? '*/*';
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleRemoveAttachment = (id: string) => {
    setPendingAttachments((prev) => prev.filter((item) => item.id !== id));
    setAttachmentError(null);
  };

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(event.clipboardData?.items ?? []);
    const pastedFiles = items
      .filter((item) => item.kind === 'file')
      .map((item) => item.getAsFile())
      .filter((f): f is File => Boolean(f));
    if (pastedFiles.length > 0) {
      event.preventDefault();
      void attachFiles(pastedFiles);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragOver(false);
    if (isGenerating) return;
    const dropped = Array.from(event.dataTransfer?.files ?? []);
    if (dropped.length > 0) {
      void attachFiles(dropped);
    }
  };

  const handleSubmit = () => {
    const combinedText = [input.trim(), interimTranscript.trim()].filter(Boolean).join(' ').trim();
    if (
      (!combinedText && pendingAttachments.length === 0) ||
      isGenerating ||
      isPreparingFiles ||
      !isOnline
    ) {
      return;
    }
    if (isListening) {
      cancelListening();
    }
    const finalPrompt =
      combinedText || 'يرجى قراءة وتحليل المرفقات المرسلة والإجابة عنها بالتفصيل.';
    const filesToSend = pendingAttachments;

    setInput('');
    setPendingAttachments([]);
    setAttachmentError(null);
    onSendMessage(finalPrompt, filesToSend);
  };

  const handleCopyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleCopyTranscript = async () => {
    if (messages.length === 0) return;
    const header = `RAVEN | by NOVA AI — ${activeConversation?.title || 'محادثة'}\n${'='.repeat(40)}\n\n`;
    const body = messages
      .map((m) => `[${m.role === 'user' ? userDisplayName : 'RAVEN'}]:\n${m.content}`)
      .join('\n\n---\n\n');
    try {
      await navigator.clipboard.writeText(header + body);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    } catch {
      // Ignore
    }
  };

  const cycleSpeechLang = () => {
    setSpeechLang((prev) => {
      if (prev === 'ar-IQ') return 'ar-SA';
      if (prev === 'ar-SA') return 'en-US';
      return 'ar-IQ';
    });
  };

  const lastAssistantId = [...messages].reverse().find((m) => m.role === 'assistant')?.id;
  const canSend =
    isOnline &&
    (Boolean(input.trim()) || Boolean(interimTranscript.trim()) || pendingAttachments.length > 0) &&
    !isGenerating &&
    !isPreparingFiles;

  const greetingText = getPersonalizedGreeting(userDisplayName, preferences.appLanguage);

  return (
    <main className="flex-1 min-w-0 h-full bg-[#050811] raven-grid-bg flex flex-col">
      {/* Top Bar */}
      {isZenMode ? (
        <header className="h-12 px-4 sm:px-6 border-b border-[#0E172B]/80 bg-[#050811]/85 backdrop-blur-md flex items-center justify-between gap-3 shrink-0">
          <div className="w-24 hidden sm:block" aria-hidden="true" />
          <h1 className="text-xs font-medium text-slate-400 truncate text-center">
            {activeConversation ? activeConversation.title : 'وضع القراءة · RAVEN'}
          </h1>
          <div className="flex items-center gap-1.5 shrink-0">
            {hasMessages && (
              <button
                type="button"
                onClick={() => setIsSearchOpen((prev) => !prev)}
                aria-pressed={isSearchOpen}
                aria-label={isEn ? 'Search conversation' : 'بحث داخل المحادثة'}
                title={isEn ? 'Search messages (Ctrl+F)' : 'بحث في الرسائل (Ctrl+F)'}
                className={`p-1.5 rounded-lg transition-colors ${
                  isSearchOpen
                    ? 'bg-violet-600/25 text-violet-200'
                    : 'text-slate-400 hover:text-white hover:bg-[#101C36]'
                }`}
              >
                <Search className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSettings}
              title="الإعدادات"
              aria-label="الإعدادات"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#101C36] transition-colors"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onExitZenMode}
              title="إنهاء وضع القراءة"
              aria-label="إنهاء وضع القراءة"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0C1529] hover:bg-[#142345] border border-[#1E3159] text-xs font-medium text-blue-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Minimize2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span>إنهاء وضع القراءة</span>
            </button>
          </div>
        </header>
      ) : (
        <header className="h-14 px-3 sm:px-5 border-b border-[#131F38] bg-[#060B16]/90 backdrop-blur-md flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onOpenMobileSidebar}
              aria-label="فتح سجل المحادثات"
              className="lg:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-[#111D38] transition-colors shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={onToggleDesktopSidebar}
              aria-label={isDesktopSidebarOpen ? 'إخفاء القائمة الجانبية' : 'إظهار القائمة الجانبية'}
              title={isDesktopSidebarOpen ? 'إخفاء القائمة الجانبية' : 'إظهار القائمة الجانبية'}
              className="hidden lg:inline-flex p-2 rounded-lg text-slate-400 hover:text-white hover:bg-[#111D38] transition-colors shrink-0"
            >
              <PanelRight className="w-5 h-5" />
            </button>

            <h1 className="text-sm font-semibold text-slate-100 truncate">
              {activeConversation ? activeConversation.title : 'محادثة جديدة · RAVEN'}
            </h1>
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap shrink-0">
            <span className="font-display font-bold text-slate-300">RAVEN</span>
            <span aria-hidden="true">·</span>
            <span>by NOVA AI</span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {hasMessages && (
              <button
                type="button"
                onClick={() => setIsSearchOpen((prev) => !prev)}
                aria-pressed={isSearchOpen}
                aria-label={isEn ? 'Search in conversation' : 'البحث داخل المحادثة'}
                title={isEn ? 'Search messages (Ctrl+F)' : 'البحث داخل المحادثة (Ctrl+F)'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isSearchOpen || isSearchActive
                    ? 'bg-[#132245] border-violet-500 text-white'
                    : 'bg-[#0C1529] hover:bg-[#132242] border-[#1B2C52] text-slate-200'
                }`}
              >
                <Search className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                <span className="hidden sm:inline">{isEn ? 'Search' : 'بحث'}</span>
              </button>
            )}

            {hasMessages && !isGenerating && (
              <>
                <button
                  type="button"
                  onClick={() => setIsShareOpen(true)}
                  title="مشاركة وتصدير المحادثة"
                  aria-label="مشاركة المحادثة"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0C1529] hover:bg-[#132242] border border-[#1B2C52] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
                >
                  <Share2 className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                  <span className="hidden sm:inline">مشاركة</span>
                </button>

                <button
                  type="button"
                  onClick={onExportPdf}
                  title="تصدير بصيغة PDF"
                  aria-label="تصدير بصيغة PDF"
                  className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0C1529] hover:bg-[#132242] border border-[#1B2C52] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
                >
                  <FileDown className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span>PDF</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onOpenSettings}
              title={`الإعدادات · ${getVoiceToneLabel(preferences.voiceTone, preferences.appLanguage)}`}
              aria-label="الإعدادات"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0C1529] hover:bg-[#132242] border border-[#1B2C52] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Settings className="w-3.5 h-3.5 text-violet-400 shrink-0" />
              <span className="hidden md:inline">الإعدادات</span>
            </button>

            <button
              type="button"
              onClick={onNewChat}
              title="محادثة جديدة"
              aria-label="محادثة جديدة"
              className="lg:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-[#111D38] transition-colors shrink-0"
            >
              <SquarePen className="w-4 h-4" />
            </button>
          </div>
        </header>
      )}

      {/* In-Conversation Quick Search Bar */}
      {isSearchOpen && hasMessages && (
        <div className="px-3 sm:px-5 py-2.5 border-b border-[#15223D] bg-[#070D1B]/95 backdrop-blur-md shrink-0">
          <div
            className={`mx-auto flex flex-col sm:flex-row sm:items-center gap-2 ${
              isZenMode ? 'max-w-2xl' : 'max-w-3xl'
            }`}
          >
            <div className="relative flex-1 min-w-0">
              <Search
                aria-hidden="true"
                className={`w-4 h-4 text-slate-400 pointer-events-none absolute top-1/2 -translate-y-1/2 ${
                  isEn ? 'left-3' : 'right-3'
                }`}
              />
              <input
                ref={searchInputRef}
                type="text"
                inputMode="search"
                enterKeyHint="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isEn
                    ? 'Search messages, attachments, or sources...'
                    : 'ابحث في رسائل المحادثة أو المرفقات أو المصادر...'
                }
                aria-label={isEn ? 'Search conversation messages' : 'البحث في رسائل المحادثة'}
                className={`w-full bg-[#0C162B] border border-[#1C2F56] focus:border-violet-500 rounded-xl py-1.5 text-xs sm:text-sm text-white placeholder:text-slate-500 outline-none transition-colors ${
                  isEn ? 'pl-9 pr-8' : 'pr-9 pl-8'
                }`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label={isEn ? 'Clear search text' : 'مسح نص البحث'}
                  className={`p-1 rounded-md text-slate-400 hover:text-white transition-colors absolute top-1/2 -translate-y-1/2 ${
                    isEn ? 'right-1.5' : 'left-1.5'
                  }`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
              <div
                role="group"
                aria-label={isEn ? 'Filter by sender' : 'تصفية حسب المرسل'}
                className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#050A14] border border-[#162442]"
              >
                {(
                  [
                    { id: 'all', labelAr: 'الكل', labelEn: 'All' },
                    { id: 'user', labelAr: 'رسائلي', labelEn: 'You' },
                    { id: 'assistant', labelAr: 'RAVEN', labelEn: 'RAVEN' },
                  ] as const
                ).map((tab) => {
                  const active = searchRoleFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSearchRoleFilter(tab.id)}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-violet-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {isEn ? tab.labelEn : tab.labelAr}
                    </button>
                  );
                })}
              </div>

              <span
                dir="ltr"
                className="text-[11px] text-slate-400 tabular-nums whitespace-nowrap min-w-[42px] text-center"
                aria-live="polite"
              >
                {filteredMessages.length} / {displayedMessages.length}
              </span>

              <button
                type="button"
                onClick={() => {
                  setIsSearchOpen(false);
                  setSearchQuery('');
                  setSearchRoleFilter('all');
                }}
                aria-label={isEn ? 'Close search bar' : 'إغلاق شريط البحث'}
                title={isEn ? 'Close (Esc)' : 'إغلاق (Esc)'}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#111D38] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Scrollable Message Viewport */}
      <div className="flex-1 overflow-y-auto raven-scroll px-3 sm:px-6 py-6">
        <div
          className={`mx-auto min-h-full flex flex-col transition-all duration-200 ${
            isZenMode ? 'max-w-2xl py-4' : 'max-w-3xl'
          }`}
        >
          {isLoadingMessages ? (
            <div className="space-y-6 py-6">
              {[1, 2, 3].map((item) => (
                <div key={item} className="space-y-2.5 animate-pulse">
                  <div className="h-4 w-28 rounded bg-[#101C36]" />
                  <div className="h-16 w-full rounded-2xl bg-[#0B1221] border border-[#16233F]" />
                </div>
              ))}
            </div>
          ) : !hasMessages ? (
            /* Empty / Personal Welcome State */
            <div className="my-auto py-8 flex flex-col items-center text-center space-y-8">
              <div className="space-y-4 flex flex-col items-center">
                <div className="p-2.5 rounded-2xl bg-[#0A1224] border border-violet-500/35 shadow-[0_0_40px_-10px_rgba(124,58,237,0.35)]">
                  <RavenLogo size={64} animated />
                </div>
                <div className="space-y-2">
                  <p className="text-xs font-medium text-violet-300 tracking-wide">
                    RAVEN · by NOVA AI
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-white text-balance">
                    {greetingText}
                  </h2>
                  <p className="text-sm text-slate-300 max-w-lg mx-auto leading-relaxed">
                    «عقلك الثاني، بلا حدود» — اسأل في العلوم، الكتابة، الترجمة، اللهجة العراقية والفصحى، البرمجة، تحليل الصور والملفات، أو ابحث مباشرة في الويب.
                  </p>
                </div>
              </div>

              <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3 text-right">
                {STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!isOnline || isGenerating}
                    onClick={() => onSendMessage(item.prompt)}
                    className="group bg-[#0A1222]/90 hover:bg-[#0F1B35] disabled:opacity-50 border border-[#192848] hover:border-violet-500/60 rounded-2xl p-4 text-right transition-colors space-y-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                  >
                    <div className="text-[11px] font-medium text-violet-400">
                      {item.category}
                    </div>
                    <div className="text-sm font-semibold text-white group-hover:text-violet-200 transition-colors">
                      {item.title}
                    </div>
                    <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                      {item.prompt}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            /* Active Message Thread: User ALWAYS Left, RAVEN ALWAYS Right */
            <div className={isZenMode ? 'space-y-9 pb-8' : 'space-y-6 pb-4'}>
              {isSearchActive && filteredMessages.length === 0 ? (
                <div className="my-12 flex flex-col items-center justify-center text-center gap-3 px-4 py-8 rounded-2xl bg-[#0A1222]/80 border border-[#192848]">
                  <Search className="w-6 h-6 text-slate-500" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-white">
                      {isEn
                        ? 'No matching messages found'
                        : 'لا توجد رسائل مطابقة لبحثك'}
                    </p>
                    <p className="text-xs text-slate-400">
                      {isEn
                        ? 'Try another keyword or reset the sender filter.'
                        : 'جرّب كلمة أخرى أو غيّر تصفية المرسل لعرض جميع الرسائل.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSearchRoleFilter('all');
                      searchInputRef.current?.focus();
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-[#102044] hover:bg-[#152B5C] border border-[#233C73] text-xs font-medium text-violet-200 transition-colors"
                  >
                    {isEn ? 'Reset Search' : 'مسح البحث والتصفية'}
                  </button>
                </div>
              ) : (
                filteredMessages.map((msg) => {
                const isUser = msg.role === 'user';
                const isCopied = copiedId === msg.id;
                const isLastAssistant = !isUser && msg.id === lastAssistantId && !isGenerating;
                const isEditingThis = isUser && editingMsgId === msg.id;

                if (isUser) {
                  return (
                    <div key={msg.id} dir="ltr" className="w-full flex flex-col items-start">
                      <div
                        dir="rtl"
                        className={`group bg-[#0F2046] border border-[#203B75] rounded-2xl rounded-tl-sm text-slate-100 text-right space-y-2.5 ${
                          isZenMode
                            ? 'max-w-[92%] sm:max-w-[82%] px-5 py-3.5'
                            : 'max-w-[90%] sm:max-w-[80%] px-4 py-3'
                        }`}
                      >
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div dir="rtl" className="flex flex-wrap justify-start gap-2">
                            {msg.attachments.map((att) =>
                              att.kind === 'image' && att.previewUrl ? (
                                <div
                                  key={att.id}
                                  className="rounded-xl overflow-hidden border border-[#294B94] bg-[#081228] max-w-[180px]"
                                >
                                  <img
                                    src={att.previewUrl}
                                    alt={att.name}
                                    className="max-h-36 w-auto object-cover"
                                  />
                                  <div className="px-2 py-1 text-[10px] text-slate-300 truncate text-right">
                                    {att.name}
                                  </div>
                                </div>
                              ) : (
                                <div
                                  key={att.id}
                                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#091530] border border-[#223E7A] text-xs text-slate-200 max-w-full"
                                >
                                  <AttachmentKindIcon kind={att.kind} />
                                  <span className="truncate max-w-[160px]">{att.name}</span>
                                  {att.sizeBytes > 0 && (
                                    <span className="text-[10px] text-slate-400 whitespace-nowrap">
                                      · {formatFileSizeArabic(att.sizeBytes)}
                                    </span>
                                  )}
                                </div>
                              )
                            )}
                          </div>
                        )}

                        {isEditingThis ? (
                          <div className="space-y-2 min-w-[240px] sm:min-w-[340px]">
                            <textarea
                              rows={3}
                              value={editingMsgText}
                              onChange={(e) => setEditingMsgText(e.target.value)}
                              className="w-full bg-[#070E1F] border border-violet-500 rounded-xl p-2.5 text-sm text-white focus:outline-none"
                            />
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingMsgId(null)}
                                className="px-3 py-1 rounded-lg bg-[#14223F] text-xs text-slate-300"
                              >
                                إلغاء
                              </button>
                              <button
                                type="button"
                                disabled={!editingMsgText.trim() || isGenerating}
                                onClick={async () => {
                                  const next = editingMsgText.trim();
                                  setEditingMsgId(null);
                                  if (next && next !== msg.content) {
                                    await onEditUserMessage(msg.id, next);
                                  }
                                }}
                                className="px-3 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
                              >
                                حفظ وإعادة التوليد
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p
                            dir="rtl"
                            className={`text-right whitespace-pre-wrap break-words ${
                              isZenMode
                                ? 'text-[17px] sm:text-[18px] leading-[1.85]'
                                : 'text-[15px] leading-[1.7]'
                            }`}
                          >
                            {msg.content}
                          </p>
                        )}
                      </div>

                      <div dir="rtl" className="mt-1.5 flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleCopyMessage(msg.id, msg.content)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-slate-500 hover:text-slate-300 transition-colors whitespace-nowrap"
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3 h-3 text-blue-400" />
                              <span>تم النسخ</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>نسخ</span>
                            </>
                          )}
                        </button>

                        {!isGenerating && !isEditingThis && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsgId(msg.id);
                              setEditingMsgText(msg.content);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-slate-500 hover:text-slate-300 transition-colors whitespace-nowrap"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>تعديل</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={msg.id}
                    dir="rtl"
                    className={`w-full flex items-start justify-start ${
                      isZenMode ? 'gap-4 sm:gap-5 px-1 sm:px-2' : 'gap-3 sm:gap-4'
                    }`}
                  >
                    <div className="shrink-0 mt-0.5">
                      <RavenLogo size={isZenMode ? 32 : 30} animated={Boolean(msg.isStreaming)} />
                    </div>
                    <div dir="rtl" className="flex-1 min-w-0 space-y-2.5 text-right">
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        <span className="font-display font-bold text-white">RAVEN</span>
                        <span aria-hidden="true">·</span>
                        <span>by NOVA AI</span>
                      </div>

                      {msg.content ? (
                        <MarkdownRenderer content={msg.content} zenMode={isZenMode} />
                      ) : (
                        <div className="flex items-center gap-2 py-1 text-sm text-slate-400">
                          <span className="inline-block w-2 h-4 bg-violet-400 animate-pulse rounded-xs" />
                          <span>RAVEN يفكر في صياغة الإجابة...</span>
                        </div>
                      )}

                      {/* Verified Web Search Sources */}
                      {msg.sources && msg.sources.length > 0 && (
                        <div className="bg-[#091224] border border-[#1B2C52] rounded-xl p-3 space-y-2">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-violet-300">
                            <Globe className="w-3.5 h-3.5" />
                            <span>المصادر الموثقة من الويب</span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {msg.sources.map((src, idx) => (
                              <a
                                key={`${src.url}-${idx}`}
                                href={src.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0E1832] hover:bg-[#16254A] border border-[#22396B] text-[11px] text-blue-200 max-w-xs truncate"
                              >
                                <span className="truncate">{src.title}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                            ))}
                          </div>
                        </div>
                      )}

                      {!msg.isStreaming && msg.content && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => void handleCopyMessage(msg.id, msg.content)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-[#0E182E] transition-colors whitespace-nowrap"
                          >
                            {isCopied ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-blue-400" />
                                <span>تم النسخ</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>نسخ</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              if (speakingMessageId === msg.id) {
                                onStopSpeaking();
                              } else {
                                onSpeakMessage(msg.id, msg.content);
                              }
                            }}
                            disabled={loadingTtsMessageId === msg.id || !isOnline}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-[#0E182E] disabled:opacity-70 transition-colors whitespace-nowrap"
                          >
                            {loadingTtsMessageId === msg.id ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
                                <span>تحضير...</span>
                              </>
                            ) : speakingMessageId === msg.id ? (
                              <>
                                <VolumeX className="w-3.5 h-3.5 text-blue-400" />
                                <span>إيقاف</span>
                              </>
                            ) : (
                              <>
                                <Volume2 className="w-3.5 h-3.5" />
                                <span>استماع</span>
                              </>
                            )}
                          </button>

                          {onSaveReplyToLibrary && (
                            <button
                              type="button"
                              onClick={async () => {
                                await onSaveReplyToLibrary(msg);
                                setSavedLibId(msg.id);
                                setTimeout(() => setSavedLibId(null), 1800);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs text-slate-400 hover:text-violet-200 hover:bg-[#0E182E] transition-colors whitespace-nowrap"
                            >
                              <BookmarkPlus className="w-3.5 h-3.5" />
                              <span>{savedLibId === msg.id ? 'حُفظ' : 'للمكتبة'}</span>
                            </button>
                          )}

                          {onSaveReplyToMemory && (
                            <button
                              type="button"
                              onClick={async () => {
                                await onSaveReplyToMemory(msg);
                                setSavedMemId(msg.id);
                                setTimeout(() => setSavedMemId(null), 1800);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs text-slate-400 hover:text-violet-200 hover:bg-[#0E182E] transition-colors whitespace-nowrap"
                            >
                              <Brain className="w-3.5 h-3.5" />
                              <span>{savedMemId === msg.id ? 'في الذاكرة' : 'للذاكرة'}</span>
                            </button>
                          )}

                          {isLastAssistant && (
                            <button
                              type="button"
                              disabled={!isOnline}
                              onClick={onRegenerateLast}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-[#0E182E] disabled:opacity-50 transition-colors whitespace-nowrap"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>إعادة التوليد</span>
                            </button>
                          )}

                          {onRateMessage && (
                            <div
                              role="group"
                              aria-label="تقييم الرد"
                              className="inline-flex items-center gap-1 mr-auto sm:mr-1"
                            >
                              <button
                                type="button"
                                aria-label="إعجاب بالرد"
                                aria-pressed={msg.feedback === 'like'}
                                title="رد مفيد"
                                onClick={() =>
                                  onRateMessage(
                                    msg.id,
                                    msg.feedback === 'like' ? 'none' : 'like'
                                  )
                                }
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs transition-colors whitespace-nowrap ${
                                  msg.feedback === 'like'
                                    ? 'bg-blue-500/15 text-blue-300 border border-blue-500/40'
                                    : 'text-slate-400 hover:text-white hover:bg-[#0E182E] border border-transparent'
                                }`}
                              >
                                <ThumbsUp className="w-3.5 h-3.5" />
                                <span className="sr-only sm:not-sr-only">مفيد</span>
                              </button>

                              <button
                                type="button"
                                aria-label="عدم إعجاب بالرد"
                                aria-pressed={msg.feedback === 'dislike'}
                                title="رد غير مفيد"
                                onClick={() =>
                                  onRateMessage(
                                    msg.id,
                                    msg.feedback === 'dislike' ? 'none' : 'dislike'
                                  )
                                }
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs transition-colors whitespace-nowrap ${
                                  msg.feedback === 'dislike'
                                    ? 'bg-violet-500/15 text-violet-300 border border-violet-500/40'
                                    : 'text-slate-400 hover:text-white hover:bg-[#0E182E] border border-transparent'
                                }`}
                              >
                                <ThumbsDown className="w-3.5 h-3.5" />
                                <span className="sr-only sm:not-sr-only">غير مفيد</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
              )}

              {errorText && (
                <div
                  role="alert"
                  className="bg-red-950/40 border border-red-800/70 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <p className="text-sm text-red-200 leading-relaxed">{errorText}</p>
                  <button
                    type="button"
                    onClick={onRetryError}
                    className="px-4 py-2 rounded-xl bg-red-600/80 hover:bg-red-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                  >
                    إعادة المحاولة
                  </button>
                </div>
              )}

              <div ref={threadEndRef} />
            </div>
          )}
        </div>
      </div>

      {/* Bottom Composer Dock */}
      <div className="px-3 sm:px-6 pb-3 sm:pb-5 pt-2 shrink-0">
        <div
          className={`mx-auto space-y-2 transition-all duration-200 ${
            isZenMode ? 'max-w-2xl' : 'max-w-3xl'
          }`}
        >
          {!isOnline && (
            <div
              role="status"
              aria-live="polite"
              className="bg-amber-950/50 border border-amber-700/70 rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-amber-200"
            >
              <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                انقطع الاتصال بالإنترنت حالياً. يرجى التحقق من الشبكة لمتابعة المحادثة مع RAVEN.
              </span>
            </div>
          )}

          {speechError && (
            <div
              role="alert"
              className="bg-red-950/45 border border-red-800/70 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs text-red-200"
            >
              <span>{speechError}</span>
              <button
                type="button"
                onClick={clearSpeechError}
                aria-label="إغلاق تنبيه الميكروفون"
                className="p-1 rounded-md hover:bg-red-900/50 text-red-300 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {attachmentError && (
            <div
              role="alert"
              className="bg-red-950/45 border border-red-800/70 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs text-red-200"
            >
              <span>{attachmentError}</span>
              <button
                type="button"
                onClick={() => setAttachmentError(null)}
                aria-label="إغلاق تنبيه المرفقات"
                className="p-1 rounded-md hover:bg-red-900/50 text-red-300 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {ttsError && (
            <div
              role="alert"
              className="bg-red-950/45 border border-red-800/70 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs text-red-200"
            >
              <span>{ttsError}</span>
              <button
                type="button"
                onClick={onClearTtsError}
                aria-label="إغلاق تنبيه القراءة الصوتية"
                className="p-1 rounded-md hover:bg-red-900/50 text-red-300 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {isGenerating && (preferences.showThinkingIndicator || retryStatus) && (
            <div
              role="status"
              aria-live="polite"
              className="raven-typing-card bg-[#081022]/95 border border-violet-500/35 rounded-xl px-3.5 py-2 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <RavenLogo size={22} animated className="relative shrink-0" />
                <div className="flex items-center gap-1.5 text-xs min-w-0">
                  <span className="font-display font-bold text-white whitespace-nowrap">
                    RAVEN
                  </span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="text-violet-300 font-medium animate-pulse whitespace-nowrap">
                    {retryStatus || (useWebSearch ? 'يبحث ويفكّر في الرد...' : 'جارٍ التفكير والكتابة...')}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
                {[0, 220, 440].map((delay) => (
                  <span
                    key={delay}
                    style={{ animationDelay: `${delay}ms` }}
                    className="raven-typing-dot w-1.5 h-1.5 rounded-full bg-violet-400"
                  />
                ))}
              </div>
            </div>
          )}

          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!isGenerating) setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
            className={`bg-[#0A1222] border rounded-2xl p-2.5 sm:p-3 transition-colors shadow-lg shadow-black/40 ${
              isDragOver
                ? 'border-violet-400 ring-2 ring-violet-500/40 bg-[#0D1A34]'
                : isListening
                ? 'border-blue-500 ring-1 ring-blue-500/40'
                : 'border-[#1C2D50] focus-within:border-violet-500'
            }`}
          >
            {isListening && (
              <div
                role="status"
                aria-live="polite"
                className="mb-2.5 px-3 py-2.5 rounded-xl bg-[#0D1A36] border border-blue-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex items-center gap-1 h-5 shrink-0" aria-hidden="true">
                    {[0, 120, 240, 160, 80, 200].map((delay, idx) => (
                      <span
                        key={idx}
                        style={{ animationDelay: `${delay}ms` }}
                        className="raven-wave-bar w-1 h-4 rounded-full bg-blue-400"
                      />
                    ))}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-blue-200 flex items-center gap-2">
                      <span>جاري الاستماع الآن</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-blue-400">{SPEECH_LANG_LABELS[speechLang]}</span>
                    </div>
                    {interimTranscript && (
                      <p dir="auto" className="text-xs text-slate-300 truncate mt-0.5">
                        {interimTranscript}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={stopListening}
                    className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold"
                  >
                    إنهاء التحدث
                  </button>
                  <button
                    type="button"
                    onClick={cancelListening}
                    className="px-2.5 py-1 rounded-lg bg-[#122244] hover:bg-[#192F5C] text-slate-300 text-[11px]"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}

            {isTranscribing && (
              <div
                role="status"
                aria-live="polite"
                className="mb-2.5 px-3 py-2 rounded-xl bg-[#0D1A36] border border-blue-500/35 flex items-center gap-2.5 text-xs text-blue-200"
              >
                <Loader2 className="w-4 h-4 animate-spin text-blue-400 shrink-0" />
                <span>جاري تحويل الكلام إلى نص بدقة...</span>
              </div>
            )}

            {(pendingAttachments.length > 0 || isPreparingFiles) && (
              <div className="mb-2.5 pb-2.5 border-b border-[#14203B] flex flex-wrap items-center gap-2">
                {pendingAttachments.map((att) =>
                  att.kind === 'image' && att.previewUrl ? (
                    <div
                      key={att.id}
                      className="relative group rounded-xl overflow-hidden border border-[#22396B] bg-[#081228] w-20 h-20 shrink-0"
                    >
                      <img
                        src={att.previewUrl}
                        alt={att.name}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveAttachment(att.id)}
                        aria-label={`إزالة ${att.name}`}
                        className="absolute top-1 left-1 w-5 h-5 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-red-600 transition-colors"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <div
                      key={att.id}
                      className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#0D1933] border border-[#22396B] text-xs text-slate-200 max-w-[230px]"
                    >
                      <AttachmentKindIcon kind={att.kind} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{att.name}</div>
                        <div className="text-[10px] text-slate-400">
                          {formatFileSizeArabic(att.sizeBytes)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveAttachment(att.id)}
                        aria-label={`إزالة ${att.name}`}
                        className="p-0.5 rounded-md text-slate-400 hover:text-red-300"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )
                )}

                {isPreparingFiles && (
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#0D1933] border border-[#22396B] text-xs text-blue-300">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>جاري تجهيز الملفات...</span>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-end gap-2">
              <div ref={attachMenuContainerRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setIsAttachMenuOpen((prev) => !prev)}
                  disabled={isGenerating}
                  aria-label="إضافة مرفقات أو صور"
                  aria-expanded={isAttachMenuOpen}
                  title="إرفاق صور أو ملفات"
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-colors shrink-0 ${
                    isAttachMenuOpen
                      ? 'bg-violet-600 border-violet-500 text-white'
                      : 'bg-[#0E1832] hover:bg-[#152447] border-[#1F345E] text-violet-300 hover:text-white disabled:opacity-50'
                  }`}
                >
                  <Plus
                    className={`w-5 h-5 transition-transform duration-150 ${
                      isAttachMenuOpen ? 'rotate-45' : ''
                    }`}
                  />
                </button>

                {isAttachMenuOpen && (
                  <div
                    role="menu"
                    aria-label="خيارات إرفاق الملفات والصور"
                    className="absolute bottom-full right-0 mb-2.5 w-64 bg-[#091224] border border-[#1F335E] rounded-2xl p-1.5 shadow-2xl z-30 space-y-0.5"
                  >
                    {ATTACHMENT_MENU_OPTIONS.map((option) => {
                      const Icon = option.icon;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          role="menuitem"
                          onClick={() => handleAttachmentOptionClick(option)}
                          className="w-full px-3 py-2 rounded-xl hover:bg-[#122142] text-right flex items-center justify-between gap-2.5 transition-colors"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Icon className="w-4 h-4 text-violet-400 shrink-0" />
                            <span className="text-xs font-medium text-slate-100 truncate">
                              {option.label}
                            </span>
                          </span>
                          <span className="text-[10px] text-slate-500 shrink-0" dir="ltr">
                            {option.hint}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  onChange={handleFileInputChange}
                  className="hidden"
                />
              </div>

              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onPaste={handlePaste}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (preferences.sendOnEnter && !e.shiftKey) {
                      e.preventDefault();
                      handleSubmit();
                    } else if (!preferences.sendOnEnter && (e.ctrlKey || e.metaKey)) {
                      e.preventDefault();
                      handleSubmit();
                    }
                  }
                }}
                placeholder={
                  isListening
                    ? 'تحدث الآن وسيظهر النص هنا تلقائياً...'
                    : 'اكتب رسالتك إلى RAVEN أو أرفق ملفات أو صوراً...'
                }
                aria-label="اكتب رسالتك إلى RAVEN"
                className="flex-1 min-w-0 bg-transparent resize-none px-1.5 py-2 text-[15px] text-slate-100 placeholder:text-slate-500 focus:outline-none max-h-[180px] raven-scroll leading-relaxed"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#14203B] mt-1.5">
              {/* Reasoning Mode + Web Search Toggle */}
              <div className="flex flex-wrap items-center gap-1.5">
                <div
                  role="group"
                  aria-label="مستوى التفكير"
                  className="flex items-center gap-1 p-1 bg-[#060B16] border border-[#162442] rounded-xl"
                >
                  {REASONING_MODES.map((mode) => {
                    const selected = reasoningMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => onChangeReasoningMode(mode.id)}
                        disabled={isGenerating}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          selected
                            ? 'bg-violet-600 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {mode.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={onToggleWebSearch}
                  disabled={isGenerating}
                  aria-pressed={useWebSearch}
                  title="تفعيل البحث المباشر في الويب مع عرض المصادر"
                  className={`min-h-[34px] px-2.5 py-1 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    useWebSearch
                      ? 'bg-blue-600/20 border-blue-400/60 text-blue-200'
                      : 'bg-[#060B16] border-[#162442] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>بحث الويب</span>
                </button>
              </div>

              {/* Voice Input, Direct Voice Call & Send/Stop Controls */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {isSpeechSupported && (
                  <>
                    <button
                      type="button"
                      onClick={cycleSpeechLang}
                      disabled={isListening || isTranscribing || isGenerating}
                      title="تبديل لهجة ولغة الإملاء الصوتي (عراقي / عربي / إنجليزي)"
                      aria-label="تبديل لغة الإملاء الصوتي"
                      className="min-h-[40px] px-2.5 py-2 rounded-xl bg-[#070E1C] hover:bg-[#101C36] border border-[#1A2A4D] disabled:opacity-50 text-xs font-medium text-slate-300 transition-colors whitespace-nowrap shrink-0"
                    >
                      {SPEECH_LANG_LABELS[speechLang]}
                    </button>

                    <button
                      type="button"
                      onClick={toggleListening}
                      disabled={isGenerating || isTranscribing}
                      title={isListening ? 'إيقاف الإملاء الصوتي' : 'تحدث لكتابة النص'}
                      aria-label={isListening ? 'إيقاف الإملاء الصوتي' : 'تحدث لكتابة النص'}
                      aria-pressed={isListening}
                      className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                        isListening
                          ? 'bg-blue-600/25 border-blue-400 text-blue-200 hover:bg-blue-600/35'
                          : 'bg-[#0C1529] hover:bg-[#132242] border-[#1B2C52] text-slate-200 disabled:opacity-50'
                      }`}
                    >
                      {isListening ? (
                        <>
                          <MicOff className="w-4 h-4 text-blue-300 shrink-0" />
                          <span className="hidden sm:inline">إيقاف</span>
                        </>
                      ) : (
                        <>
                          <Mic className="w-4 h-4 text-blue-400 shrink-0" />
                          <span className="hidden sm:inline">إملاء</span>
                        </>
                      )}
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={onOpenVoiceCall}
                  disabled={isGenerating}
                  title="محادثة صوتية مباشرة مع RAVEN"
                  aria-label="محادثة صوتية مباشرة مع RAVEN"
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-[#0F2046] hover:bg-[#162D61] border border-violet-500/45 disabled:opacity-50 text-xs font-semibold text-blue-100 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <AudioLines className="w-4 h-4 text-violet-300 shrink-0" />
                  <span className="hidden sm:inline">صوت مباشر</span>
                </button>

                {isGenerating ? (
                  <button
                    type="button"
                    onClick={onStopGenerating}
                    aria-label="إيقاف التوليد"
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[#162647] hover:bg-[#1E335E] border border-blue-500/40 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>إيقاف</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={!canSend}
                    aria-label="إرسال الرسالة"
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:bg-[#101B34] disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>إرسال</span>
                    <ArrowUp className="w-4 h-4 shrink-0" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {!isZenMode && (
            <p className="text-[11px] text-slate-500 text-center">
              RAVEN by NOVA AI · قد ترتكب أنظمة الذكاء الاصطناعي أخطاء، يُنصح بمراجعة المعلومات المهمة.
            </p>
          )}
        </div>
      </div>

      {/* Share Conversation Modal */}
      {isShareOpen && (
        <div
          dir="rtl"
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setIsShareOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#091122] border border-[#1E3159] rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Share2 className="w-4 h-4 text-violet-400" />
                <span>مشاركة وتصدير المحادثة</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsShareOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              اختر طريقة مشاركة أو حفظ هذه المحادثة بأمان دون نشر بيانات حسابك.
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => void handleCopyTranscript()}
                className="w-full px-4 py-2.5 rounded-xl bg-[#0E1832] hover:bg-[#16254A] border border-[#22396B] text-xs font-medium text-white flex items-center justify-between"
              >
                <span>نسخ المحادثة كاملة للحافظة</span>
                {shareCopied ? (
                  <Check className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Copy className="w-4 h-4 text-violet-400" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  onExportTxt();
                  setIsShareOpen(false);
                }}
                className="w-full px-4 py-2.5 rounded-xl bg-[#0E1832] hover:bg-[#16254A] border border-[#22396B] text-xs font-medium text-white flex items-center justify-between"
              >
                <span>تصدير كملف نصي (.txt)</span>
                <FileText className="w-4 h-4 text-blue-400" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsShareOpen(false);
                  onExportPdf();
                }}
                className="w-full px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white flex items-center justify-between"
              >
                <span>طباعة / حفظ كـ PDF</span>
                <FileDown className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      <CameraCaptureModal
        isOpen={isCameraOpen}
        onCapture={(file) => void attachFiles([file])}
        onClose={() => setIsCameraOpen(false)}
      />
    </main>
  );
}
