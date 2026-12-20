import { useState } from 'react';
import {
  BookmarkPlus,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Menu,
  PanelRight,
  Presentation,
  Printer,
  Sparkles,
} from 'lucide-react';
import { downloadBase64File, downloadTextFile } from '../lib/i18n';
import type { AppLanguage, SavedItemFormat, SavedItemKind } from '../types/chat';
import { MarkdownRenderer } from './MarkdownRenderer';
import { RavenLogo } from './RavenLogo';

type DocFormatOption = 'docx' | 'xlsx' | 'pptx' | 'pdf' | 'txt' | 'md';

interface DocumentStudioViewProps {
  appLanguage: AppLanguage;
  isDesktopSidebarOpen: boolean;
  onToggleDesktopSidebar: () => void;
  onOpenMobileSidebar: () => void;
  getAuthToken: () => Promise<string | null>;
  onSaveToLibrary: (item: {
    kind: SavedItemKind;
    format: SavedItemFormat;
    title: string;
    content: string;
  }) => Promise<void>;
}

const FORMAT_CARDS: {
  id: DocFormatOption;
  label: string;
  ext: string;
  hint: string;
  icon: typeof FileText;
}[] = [
  { id: 'docx', label: 'مستند Word', ext: '.docx', hint: 'تقارير، كتب، مقالات RTL', icon: FileText },
  { id: 'xlsx', label: 'جدول Excel', ext: '.xlsx', hint: 'جداول وقوائم منظمة', icon: FileSpreadsheet },
  { id: 'pptx', label: 'عرض PowerPoint', ext: '.pptx', hint: 'شرائح عرض تقديمي احترافية', icon: Presentation },
  { id: 'pdf', label: 'ملف PDF للطباعة', ext: '.pdf', hint: 'تنسيق طباعة عربي متقن', icon: Printer },
  { id: 'md', label: 'مستند Markdown', ext: '.md', hint: 'توثيق وملاحظات منظمة', icon: FileText },
  { id: 'txt', label: 'ملف نصي', ext: '.txt', hint: 'نص عادي متوافق عالمياً', icon: FileText },
];

export function DocumentStudioView({
  appLanguage,
  isDesktopSidebarOpen,
  onToggleDesktopSidebar,
  onOpenMobileSidebar,
  getAuthToken,
  onSaveToLibrary,
}: DocumentStudioViewProps) {
  const [format, setFormat] = useState<DocFormatOption>('docx');
  const [topic, setTopic] = useState('');
  const [details, setDetails] = useState('');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [content, setContent] = useState('');

  const [isDrafting, setIsDrafting] = useState(false);
  const [isGeneratingFile, setIsGeneratingFile] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [printModeActive, setPrintModeActive] = useState(false);

  const handleDraftWithRaven = async () => {
    if (!topic.trim() || isDrafting) return;
    setIsDrafting(true);
    setErrorText(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('يرجى تسجيل الدخول للمتابعة.');

      const res = await fetch('/api/documents/draft', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          topic: topic.trim(),
          format,
          details: details.trim() || undefined,
          language: appLanguage,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        title?: string;
        subtitle?: string;
        content?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'تعذر صياغة المسودة عبر RAVEN.');
      }
      if (data.title) setTitle(data.title);
      if (data.subtitle) setSubtitle(data.subtitle);
      if (data.content) setContent(data.content);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'تعذر صياغة المسودة.');
    } finally {
      setIsDrafting(false);
    }
  };

  const handleExportDocument = async () => {
    const cleanTitle = title.trim() || topic.trim() || 'مستند RAVEN';
    if (!content.trim()) {
      setErrorText('يرجى كتابة المحتوى أو صياغته عبر RAVEN قبل التصدير.');
      return;
    }
    setErrorText(null);

    if (format === 'pdf') {
      setPrintModeActive(true);
      const prevTitle = document.title;
      document.title = `RAVEN - ${cleanTitle}`;
      setTimeout(() => {
        window.print();
        setTimeout(() => {
          document.title = prevTitle;
          setPrintModeActive(false);
        }, 400);
      }, 100);
      return;
    }

    if (format === 'txt' || format === 'md') {
      const header = subtitle.trim() ? `${cleanTitle}\n${subtitle.trim()}\n\n` : `${cleanTitle}\n\n`;
      downloadTextFile(
        `${header}${content}`,
        `RAVEN-doc.${format}`,
        format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8'
      );
      return;
    }

    setIsGeneratingFile(true);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('يرجى تسجيل الدخول للمتابعة.');

      const res = await fetch('/api/documents/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          format,
          title: cleanTitle,
          subtitle: subtitle.trim() || undefined,
          content,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        base64Data?: string;
        base64?: string;
        mimeType?: string;
        fileName?: string;
        error?: string;
      };
      const fileBase64 = data.base64Data ?? data.base64;
      if (!res.ok || !fileBase64 || !data.mimeType || !data.fileName) {
        throw new Error(data.error || 'تعذر إنشاء الملف المطلوب.');
      }
      downloadBase64File(fileBase64, data.mimeType, data.fileName);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'تعذر تصدير الملف.');
    } finally {
      setIsGeneratingFile(false);
    }
  };

  return (
    <>
      <main className="flex-1 min-w-0 h-full bg-[#050811] raven-grid-bg flex flex-col print:hidden">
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
            <FileText className="w-4 h-4 text-violet-400 shrink-0" />
            <h1 className="text-sm font-semibold text-white truncate">
              {appLanguage === 'en' ? 'RAVEN Document Studio' : 'استوديو إنشاء وتصدير الملفات · RAVEN'}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!content.trim()}
              onClick={async () => {
                await onSaveToLibrary({
                  kind: 'document',
                  format: format === 'pdf' ? 'pdf' : format,
                  title: title.trim() || topic.trim() || 'مستند محفوظ',
                  content,
                });
                setSavedNotice(true);
                setTimeout(() => setSavedNotice(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0D162C] hover:bg-[#152447] disabled:opacity-45 border border-[#223663] text-xs text-slate-200 transition-colors"
            >
              <BookmarkPlus className="w-3.5 h-3.5 text-violet-400" />
              <span className="hidden sm:inline">
                {savedNotice ? 'تم الحفظ' : 'حفظ في المكتبة'}
              </span>
            </button>

            <button
              type="button"
              disabled={isGeneratingFile || !content.trim()}
              onClick={() => void handleExportDocument()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
            >
              {isGeneratingFile ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>تنزيل {format.toUpperCase()}</span>
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto raven-scroll p-4 sm:p-6">
          <div className="max-w-5xl mx-auto space-y-5">
            {errorText && (
              <div className="bg-red-950/45 border border-red-800/70 rounded-xl px-4 py-3 text-xs text-red-200">
                {errorText}
              </div>
            )}

            {/* Format Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {FORMAT_CARDS.map((card) => {
                const Icon = card.icon;
                const active = format === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => setFormat(card.id)}
                    className={`p-3 rounded-xl border text-right transition-colors space-y-1 ${
                      active
                        ? 'bg-violet-600/20 border-violet-500 text-white'
                        : 'bg-[#091122] border-[#192848] hover:border-[#294073] text-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <Icon className={`w-4 h-4 ${active ? 'text-violet-300' : 'text-slate-400'}`} />
                      <span className="text-[10px] font-mono-code text-slate-400" dir="ltr">
                        {card.ext}
                      </span>
                    </div>
                    <div className="text-xs font-semibold">{card.label}</div>
                    <p className="text-[10px] text-slate-400 line-clamp-1">{card.hint}</p>
                  </button>
                );
              })}
            </div>

            {/* AI Drafting Assistant */}
            <div className="bg-[#091122] border border-[#192848] rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center gap-2">
                <RavenLogo size={24} animated={isDrafting} />
                <div>
                  <h2 className="text-xs sm:text-sm font-semibold text-white">
                    صياغة المحتوى تلقائياً بذكاء RAVEN
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    اكتب الموضوع وسيقوم RAVEN بتنظيم الهيكل المناسب للصيغة المختارة ({format.toUpperCase()})
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="مثال: خطة تسويقية لإطلاق متجر إلكتروني، أو جدول ميزانية شهرية..."
                  className="bg-[#060B16] border border-[#1A2B4F] focus:border-violet-500 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
                />
                <input
                  type="text"
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder="تفاصيل إضافية اختيارية (الجمهور، النقاط، اللغة)..."
                  className="bg-[#060B16] border border-[#1A2B4F] focus:border-violet-500 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!topic.trim() || isDrafting}
                  onClick={() => void handleDraftWithRaven()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                >
                  {isDrafting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>جاري الصياغة...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>مساعدة RAVEN في الصياغة</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Document Editor */}
            <div className="bg-[#091122] border border-[#192848] rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-400">عنوان الملف</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="عنوان المستند..."
                    className="w-full bg-[#060B16] border border-[#1A2B4F] focus:border-violet-500 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-white focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-400">عنوان فرعي (اختياري)</label>
                  <input
                    type="text"
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    placeholder="تاريخ أو وصف مختصر..."
                    className="w-full bg-[#060B16] border border-[#1A2B4F] focus:border-violet-500 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] text-slate-400">
                    {format === 'xlsx'
                      ? 'المحتوى (استخدم جدول Markdown مثل | عمود 1 | عمود 2 | أو CSV مفصول بفواصل)'
                      : format === 'pptx'
                      ? 'المحتوى (افصل كل شريحة بسطر يحتوي على --- واجعل السطر الأول عنواناً #)'
                      : 'محتوى المستند (يدعم عناوين Markdown #, ## والقوائم والفقرات)'}
                  </label>
                </div>
                <textarea
                  rows={14}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="اكتب المحتوى هنا أو استخدم زر الصياغة التلقائية بالأعلى..."
                  className="w-full bg-[#060B16] border border-[#1A2B4F] focus:border-violet-500 rounded-xl p-3.5 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none leading-relaxed raven-scroll"
                />
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Dedicated clean print surface for PDF export from Document Studio */}
      {printModeActive && (
        <section dir="rtl" className="hidden print:block bg-white text-slate-900 p-6 font-sans">
          <header className="border-b-2 border-slate-200 pb-4 mb-6">
            <p className="text-xs text-slate-500">RAVEN by NOVA AI</p>
            <h1 className="text-2xl font-bold text-slate-900 mt-1">
              {title.trim() || topic.trim() || 'مستند RAVEN'}
            </h1>
            {subtitle.trim() && <p className="text-sm text-slate-600 mt-1">{subtitle}</p>}
          </header>
          <MarkdownRenderer content={content} />
        </section>
      )}
    </>
  );
}
