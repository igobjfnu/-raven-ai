import { useState } from 'react';
import {
  BookmarkPlus,
  Bug,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  Loader2,
  Menu,
  PanelRight,
  Play,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { consumeSseChatStream, downloadTextFile } from '../lib/i18n';
import type { AppLanguage, SavedItemFormat, SavedItemKind } from '../types/chat';
import { MarkdownRenderer } from './MarkdownRenderer';
import { RavenLogo } from './RavenLogo';

type CodeLang = 'html' | 'typescript' | 'python' | 'sql' | 'javascript' | 'css';

interface CodeLabViewProps {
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

const LANG_OPTIONS: { id: CodeLang; label: string; ext: string }[] = [
  { id: 'html', label: 'HTML / CSS / JS', ext: 'html' },
  { id: 'typescript', label: 'TypeScript', ext: 'ts' },
  { id: 'python', label: 'Python', ext: 'py' },
  { id: 'sql', label: 'SQL', ext: 'sql' },
  { id: 'javascript', label: 'JavaScript', ext: 'js' },
  { id: 'css', label: 'CSS', ext: 'css' },
];

function extractFirstCodeBlock(markdown: string): string | null {
  const match = markdown.match(/```[a-zA-Z0-9_-]*\n([\s\S]*?)```/);
  return match?.[1]?.trim() || null;
}

export function CodeLabView({
  appLanguage,
  isDesktopSidebarOpen,
  onToggleDesktopSidebar,
  onOpenMobileSidebar,
  getAuthToken,
  onSaveToLibrary,
}: CodeLabViewProps) {
  const [language, setLanguage] = useState<CodeLang>('html');
  const [code, setCode] = useState(
    `<div style="font-family: system-ui; padding: 24px; background: #091122; color: #f8fafc; border-radius: 16px; text-align: center;">\n  <h2 style="color: #a78bfa;">RAVEN Code Lab</h2>\n  <p>اكتب شيفرة HTML أو اطلب من RAVEN بناء واجهة تفاعلية ومعاينتها فوراً.</p>\n</div>`
  );
  const [taskPrompt, setTaskPrompt] = useState('');
  const [assistantOutput, setAssistantOutput] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [showLivePreview, setShowLivePreview] = useState(true);
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const runCodeAction = async (
    action: 'generate' | 'debug' | 'explain' | 'optimize' | 'project'
  ) => {
    if (isRunning) return;
    setIsRunning(true);
    setErrorText(null);
    setAssistantOutput('');

    const instructionsByAction: Record<typeof action, string> = {
      generate: `أنشئ كود ${language.toUpperCase()} نظيفاً ومتكاملاً ومباشراً للتنفيذ حسب المطلوب: ${taskPrompt || 'نموذج عملي احترافي'}. ضع الكود الكامل داخل كتلة كود واحدة مع شرح مختصر.`,
      debug: `راجع الكود التالي بلغة ${language.toUpperCase()}، حدد الأخطاء البرمجية أو المنطقية بدقة، وقدّم النسخة المصححة كاملة:\n${taskPrompt ? `ملاحظة المستخدم: ${taskPrompt}\n` : ''}\n\`\`\`${language}\n${code}\n\`\`\``,
      explain: `اشرح الكود التالي خطوة بخطوة بأسلوب واضح ومنظم مع توضيح نقاط القوة أو أي مخاطر محتملة:\n\n\`\`\`${language}\n${code}\n\`\`\``,
      optimize: `حسّن أداء وجودة وأمان الكود التالي بلغة ${language.toUpperCase()} مع تقديم النسخة المحسنة كاملة:\n\n\`\`\`${language}\n${code}\n\`\`\``,
      project: `صمّم بنية مشروع مصغر متكامل بلغة ${language.toUpperCase()} للمتطلب التالي: ${taskPrompt || 'تطبيق عملي حديث'}، مع شيفرة جاهزة للتشغيل.`,
    };

    try {
      const token = await getAuthToken();
      if (!token) throw new Error('يرجى تسجيل الدخول للمتابعة.');

      await consumeSseChatStream({
        token,
        body: {
          messages: [{ role: 'user', content: instructionsByAction[action] }],
          reasoningMode: action === 'project' || action === 'debug' ? 'deep' : 'balanced',
        },
        onText: (acc) => setAssistantOutput(acc),
      });
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'تعذر معالجة طلب البرمجة.');
    } finally {
      setIsRunning(false);
    }
  };

  const extractedBlock = extractFirstCodeBlock(assistantOutput);
  const currentExt = LANG_OPTIONS.find((l) => l.id === language)?.ext ?? 'txt';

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
          <Code2 className="w-4 h-4 text-violet-400 shrink-0" />
          <h1 className="text-sm font-semibold text-white truncate">
            {appLanguage === 'en' ? 'RAVEN Code Lab' : 'مختبر البرمجة والتطوير · RAVEN'}
          </h1>
        </div>

        <div className="flex items-center gap-1.5">
          {language === 'html' && (
            <button
              type="button"
              onClick={() => setShowLivePreview((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                showLivePreview
                  ? 'bg-violet-600/20 border-violet-500 text-violet-200'
                  : 'bg-[#0D162C] border-[#223663] text-slate-300'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">معاينة حية</span>
            </button>
          )}

          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(code).catch(() => {});
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0D162C] hover:bg-[#152447] border border-[#223663] text-xs text-slate-200"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{copied ? 'نُسخ' : 'نسخ'}</span>
          </button>

          <button
            type="button"
            onClick={() => downloadTextFile(code, `raven-snippet.${currentExt}`)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0D162C] hover:bg-[#152447] border border-[#223663] text-xs text-slate-200"
          >
            <Download className="w-3.5 h-3.5 text-violet-400" />
            <span className="hidden sm:inline">تنزيل</span>
          </button>

          <button
            type="button"
            disabled={!code.trim()}
            onClick={async () => {
              await onSaveToLibrary({
                kind: 'code',
                format: 'code',
                title: taskPrompt.trim().slice(0, 80) || `كود ${language.toUpperCase()}`,
                content: `\`\`\`${language}\n${code}\n\`\`\``,
              });
              setSavedNotice(true);
              setTimeout(() => setSavedNotice(false), 2000);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{savedNotice ? 'تم الحفظ' : 'حفظ'}</span>
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto raven-scroll p-4 sm:p-5">
        <div className="max-w-6xl mx-auto space-y-4">
          {errorText && (
            <div className="bg-red-950/45 border border-red-800/70 rounded-xl px-4 py-3 text-xs text-red-200">
              {errorText}
            </div>
          )}

          {/* Controls Bar */}
          <div className="bg-[#091122] border border-[#192848] rounded-2xl p-3.5 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {LANG_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLanguage(opt.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    language === opt.id
                      ? 'bg-violet-600 border-violet-500 text-white'
                      : 'bg-[#060B16] border-[#1A2B4F] text-slate-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={taskPrompt}
                onChange={(e) => setTaskPrompt(e.target.value)}
                placeholder="صف ما تريد بناءه أو تعديله أو المشكلة البرمجية..."
                className="flex-1 bg-[#060B16] border border-[#1A2B4F] focus:border-violet-500 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-slate-100 focus:outline-none"
              />
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => void runCodeAction('generate')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>إنشاء كود</span>
                </button>
                <button
                  type="button"
                  disabled={isRunning || !code.trim()}
                  onClick={() => void runCodeAction('debug')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0F1B35] hover:bg-[#17284E] border border-[#23396B] text-slate-200 text-xs"
                >
                  <Bug className="w-3.5 h-3.5 text-rose-400" />
                  <span>تصحيح</span>
                </button>
                <button
                  type="button"
                  disabled={isRunning || !code.trim()}
                  onClick={() => void runCodeAction('explain')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0F1B35] hover:bg-[#17284E] border border-[#23396B] text-slate-200 text-xs"
                >
                  <Play className="w-3.5 h-3.5 text-blue-400" />
                  <span>شرح</span>
                </button>
                <button
                  type="button"
                  disabled={isRunning || !code.trim()}
                  onClick={() => void runCodeAction('optimize')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0F1B35] hover:bg-[#17284E] border border-[#23396B] text-slate-200 text-xs"
                >
                  <Wrench className="w-3.5 h-3.5 text-emerald-400" />
                  <span>تحسين</span>
                </button>
              </div>
            </div>
          </div>

          {/* Split Editor & Output/Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-[#091122] border border-[#192848] rounded-2xl p-3 flex flex-col space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400 px-1">
                <span>محرر الشيفرة ({language.toUpperCase()})</span>
                <span className="font-mono-code text-[11px]" dir="ltr">
                  .{currentExt}
                </span>
              </div>
              <textarea
                dir="ltr"
                rows={16}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                spellCheck={false}
                className="w-full flex-1 bg-[#050811] border border-[#162442] focus:border-violet-500 rounded-xl p-3.5 font-mono-code text-xs sm:text-[13px] text-slate-100 leading-relaxed focus:outline-none raven-scroll"
              />
            </div>

            <div className="space-y-4 flex flex-col">
              {language === 'html' && showLivePreview && (
                <div className="bg-[#091122] border border-[#192848] rounded-2xl p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-300 px-1">
                    <span className="flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5 text-violet-400" />
                      <span>معاينة HTML الحية</span>
                    </span>
                  </div>
                  <iframe
                    title="RAVEN Live HTML Preview"
                    sandbox="allow-scripts"
                    srcDoc={code}
                    className="w-full h-56 rounded-xl bg-white border border-[#1E3159]"
                  />
                </div>
              )}

              <div className="flex-1 bg-[#091122] border border-[#192848] rounded-2xl p-4 flex flex-col space-y-3 min-h-[260px]">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#14203B]">
                  <div className="flex items-center gap-2">
                    <RavenLogo size={22} animated={isRunning} />
                    <span className="text-xs font-semibold text-white">تحليل وتوليد RAVEN</span>
                  </div>
                  {extractedBlock && !isRunning && (
                    <button
                      type="button"
                      onClick={() => setCode(extractedBlock)}
                      className="px-2.5 py-1 rounded-lg bg-violet-600/20 hover:bg-violet-600/35 border border-violet-500/45 text-[11px] font-medium text-violet-200 transition-colors"
                    >
                      تطبيق الكود في المحرر
                    </button>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto raven-scroll max-h-[380px]">
                  {assistantOutput ? (
                    <MarkdownRenderer content={assistantOutput} />
                  ) : isRunning ? (
                    <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
                      <Loader2 className="w-4 h-4 animate-spin text-violet-400" />
                      <span>RAVEN يعالج الشيفرة...</span>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-500 text-center py-10">
                      اكتب وصفاً واضغط «إنشاء كود» أو الصق شيفرتك واستخدم «تصحيح» أو «شرح» أو «تحسين».
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
