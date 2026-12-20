import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Camera,
  Download,
  FlipHorizontal,
  FlipVertical,
  Image as ImageIcon,
  Loader2,
  Menu,
  PanelRight,
  RotateCw,
  Send,
  Sliders,
  Sparkles,
  Type,
  Upload,
  Wand2,
} from 'lucide-react';
import { preparePendingAttachments } from '../lib/attachmentHelpers';
import { consumeSseChatStream } from '../lib/i18n';
import type {
  AppLanguage,
  PendingAttachment,
  SavedItemFormat,
  SavedItemKind,
} from '../types/chat';
import { CameraCaptureModal } from './CameraCaptureModal';
import { MarkdownRenderer } from './MarkdownRenderer';
import { RavenLogo } from './RavenLogo';

type ImageStudioTab = 'vision' | 'editor' | 'generate';

interface ImageStudioViewProps {
  appLanguage: AppLanguage;
  isDesktopSidebarOpen: boolean;
  onToggleDesktopSidebar: () => void;
  onOpenMobileSidebar: () => void;
  getAuthToken: () => Promise<string | null>;
  onSendImageToChat: (attachment: PendingAttachment, prompt: string) => void;
  onSaveToLibrary: (item: {
    kind: SavedItemKind;
    format: SavedItemFormat;
    title: string;
    content: string;
  }) => Promise<void>;
}

const VISION_PRESETS = [
  {
    id: 'describe',
    label: 'وصف وتحليل شامل',
    prompt: 'صف هذه الصورة بالتفصيل وحلّل عناصرها الرئيسية وما تحتويه بوضوح.',
  },
  {
    id: 'ocr',
    label: 'استخراج النصوص (OCR)',
    prompt: 'استخرج جميع النصوص العربية والإنجليزية والأرقام الموجودة في هذه الصورة بدقة وتنسيق منظم.',
  },
  {
    id: 'charts',
    label: 'تحليل الجداول والمخططات',
    prompt: 'اقرأ البيانات والأرقام والمخططات في هذه الصورة وقدّم استنتاجات واضحة ومرتبة.',
  },
  {
    id: 'design',
    label: 'نقد التصميم والألوان',
    prompt: 'قيّم التصميم البصري والألوان والتوازن في هذه الصورة واقترح تحسينات عملية.',
  },
];

export function ImageStudioView({
  appLanguage,
  isDesktopSidebarOpen,
  onToggleDesktopSidebar,
  onOpenMobileSidebar,
  getAuthToken,
  onSendImageToChat,
  onSaveToLibrary,
}: ImageStudioViewProps) {
  const [activeTab, setActiveTab] = useState<ImageStudioTab>('vision');
  const [loadedImage, setLoadedImage] = useState<PendingAttachment | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);

  // Vision analysis state
  const [visionPrompt, setVisionPrompt] = useState(VISION_PRESETS[0].prompt);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  // Real Canvas Editor state
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [grayscale, setGrayscale] = useState(0);
  const [sepia, setSepia] = useState(0);
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [captionText, setCaptionText] = useState('');
  const [captionPosition, setCaptionPosition] = useState<'bottom' | 'top'>('bottom');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImgObjRef = useRef<HTMLImageElement | null>(null);

  const handleFilesSelected = async (files: File[]) => {
    const imgFile = files.find((f) => f.type.startsWith('image/'));
    if (!imgFile) {
      setImageError('يرجى اختيار ملف صورة صالح (PNG, JPG, WEBP).');
      return;
    }
    setImageError(null);
    const prepared = await preparePendingAttachments([imgFile], []);
    if (prepared.error || prepared.next.length === 0) {
      setImageError(prepared.error || 'تعذر تحميل الصورة.');
      return;
    }
    setLoadedImage(prepared.next[0]);
    setAnalysisResult('');
  };

  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const img = loadedImgObjRef.current;
    if (!canvas || !img) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const swapped = rotation === 90 || rotation === 270;
    const targetW = swapped ? img.naturalHeight : img.naturalWidth;
    const targetH = swapped ? img.naturalWidth : img.naturalHeight;

    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(targetW || 1, targetH || 1));
    canvas.width = Math.max(1, Math.round(targetW * scale));
    canvas.height = Math.max(1, Math.round(targetH * scale));

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%) grayscale(${grayscale}%) sepia(${sepia}%)`;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);

    const drawW = img.naturalWidth * scale;
    const drawH = img.naturalHeight * scale;
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    if (captionText.trim()) {
      ctx.save();
      const fontSize = Math.max(18, Math.round(canvas.width * 0.036));
      ctx.font = `700 ${fontSize}px "IBM Plex Sans Arabic", "Cairo", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const barH = Math.round(fontSize * 1.9);
      const yPos = captionPosition === 'top' ? 0 : canvas.height - barH;
      ctx.fillStyle = 'rgba(5, 8, 17, 0.72)';
      ctx.fillRect(0, yPos, canvas.width, barH);
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(captionText.trim(), canvas.width / 2, yPos + barH / 2, canvas.width - 32);
      ctx.restore();
    }
  }, [brightness, contrast, saturation, grayscale, sepia, rotation, flipH, flipV, captionText, captionPosition]);

  useEffect(() => {
    if (!loadedImage?.previewUrl) {
      loadedImgObjRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      loadedImgObjRef.current = img;
      renderCanvas();
    };
    img.src = loadedImage.previewUrl;
  }, [loadedImage, renderCanvas]);

  useEffect(() => {
    if (activeTab === 'editor') {
      renderCanvas();
    }
  }, [activeTab, renderCanvas]);

  const handleResetFilters = () => {
    setBrightness(100);
    setContrast(100);
    setSaturation(100);
    setGrayscale(0);
    setSepia(0);
    setRotation(0);
    setFlipH(false);
    setFlipV(false);
    setCaptionText('');
  };

  const handleRunVisionAnalysis = async () => {
    if (!loadedImage || isAnalyzing) return;
    setIsAnalyzing(true);
    setImageError(null);
    setAnalysisResult('');
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('يرجى تسجيل الدخول للمتابعة.');
      await consumeSseChatStream({
        token,
        body: {
          messages: [{ role: 'user', content: visionPrompt.trim() || VISION_PRESETS[0].prompt }],
          reasoningMode: 'balanced',
          attachments: [
            {
              id: loadedImage.id,
              name: loadedImage.name,
              mimeType: loadedImage.mimeType,
              sizeBytes: loadedImage.sizeBytes,
              base64Data: loadedImage.base64Data,
            },
          ],
        },
        onText: (acc) => setAnalysisResult(acc),
      });
    } catch (err) {
      setImageError(err instanceof Error ? err.message : 'تعذر تحليل الصورة حالياً.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleDownloadEditedPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `RAVEN-edited-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleSendEditedToChat = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const base64Data = dataUrl.split(',')[1] ?? '';
    const editedAttachment: PendingAttachment = {
      id: `edited-${Date.now()}`,
      name: `RAVEN-edited-${loadedImage?.name || 'image.png'}`,
      mimeType: 'image/png',
      sizeBytes: Math.round((base64Data.length * 3) / 4),
      kind: 'image',
      base64Data,
      previewUrl: dataUrl,
    };
    onSendImageToChat(editedAttachment, 'حلّل هذه الصورة المعدلة واشرح تفاصيلها.');
  };

  return (
    <main className="flex-1 min-w-0 h-full bg-[#050811] raven-grid-bg flex flex-col">
      {/* Header */}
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
          <ImageIcon className="w-4 h-4 text-violet-400 shrink-0" />
          <h1 className="text-sm font-semibold text-white truncate">
            {appLanguage === 'en' ? 'RAVEN Image Studio' : 'استوديو الصور · RAVEN'}
          </h1>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>رفع صورة</span>
          </button>
          <button
            type="button"
            onClick={() => setIsCameraOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0D162C] hover:bg-[#152447] border border-[#223663] text-slate-200 text-xs font-medium transition-colors"
          >
            <Camera className="w-3.5 h-3.5 text-violet-400" />
            <span className="hidden sm:inline">الكاميرا</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              void handleFilesSelected(files);
            }}
            className="hidden"
          />
        </div>
      </header>

      {/* Tabs */}
      <div className="px-4 sm:px-6 pt-4">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center gap-2 border-b border-[#14203B] pb-3">
          {(
            [
              { id: 'vision', label: 'التحليل البصري واستخراج النصوص', icon: Sparkles },
              { id: 'editor', label: 'محرر الصور الحقيقي', icon: Sliders },
              { id: 'generate', label: 'توليد الصور بالذكاء', icon: Wand2 },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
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

      {/* Body */}
      <div className="flex-1 overflow-y-auto raven-scroll p-4 sm:p-6">
        <div className="max-w-5xl mx-auto space-y-5">
          {imageError && (
            <div className="bg-red-950/45 border border-red-800/70 rounded-xl px-4 py-3 text-xs text-red-200">
              {imageError}
            </div>
          )}

          {activeTab === 'generate' ? (
            <div className="bg-[#091122] border border-[#1B2C52] rounded-2xl p-6 sm:p-8 space-y-4 text-center max-w-2xl mx-auto my-6">
              <div className="w-12 h-12 rounded-2xl bg-violet-600/15 border border-violet-500/35 flex items-center justify-center mx-auto">
                <Wand2 className="w-6 h-6 text-violet-400" />
              </div>
              <h2 className="font-display text-lg font-bold text-white">
                توليد الصور من النص يتطلب تفعيل نموذج مدفوع
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                للحفاظ على استقرار التطبيق ضمن الباقة المجانية بدون أي تكاليف مخفية أو نتائج وهمية، تم فصل توليد الصور النصية لأن نماذج توليد الصور تتطلب فئة مدفوعة في مزوّد الذكاء الاصطناعي.
              </p>
              <p className="text-xs text-slate-400 leading-relaxed">
                يمكنك حالياً استخدام <strong className="text-white">التحليل البصري واستخراج النصوص (OCR)</strong> و<strong className="text-white">محرر الصور الحقيقي</strong> بالكامل مجاناً دون قيود.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('vision')}
                  className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold transition-colors"
                >
                  الانتقال إلى التحليل البصري
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('editor')}
                  className="px-4 py-2 rounded-xl bg-[#0F1B35] hover:bg-[#16274D] border border-[#243B6E] text-slate-200 text-xs font-medium transition-colors"
                >
                  فتح محرر الصور
                </button>
              </div>
            </div>
          ) : !loadedImage ? (
            <div className="bg-[#091122] border border-dashed border-[#243B6E] rounded-2xl p-10 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-violet-600/15 border border-violet-500/35 flex items-center justify-center mx-auto">
                <ImageIcon className="w-7 h-7 text-violet-400" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-lg font-bold text-white">
                  ارفع صورة أو التقطها بالكاميرا للبدء
                </h2>
                <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                  يدعم استوديو الصور قراءة النصوص واستخراج البيانات وتحليل المخططات وتعديل الإضاءة والألوان وإضافة نصوص وتصديرها بجودة عالية.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold transition-colors"
                >
                  <Upload className="w-4 h-4" />
                  <span>اختيار صورة من الجهاز</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsCameraOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0E1933] hover:bg-[#15254A] border border-[#23396B] text-slate-200 text-xs font-medium transition-colors"
                >
                  <Camera className="w-4 h-4 text-violet-400" />
                  <span>تصوير بالكاميرا</span>
                </button>
              </div>
            </div>
          ) : activeTab === 'vision' ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Left/Top: Image Preview + Controls */}
              <div className="bg-[#091122] border border-[#192848] rounded-2xl p-4 space-y-4">
                <div className="rounded-xl overflow-hidden bg-[#04060D] border border-[#15223D] flex items-center justify-center p-2 max-h-[320px]">
                  <img
                    src={loadedImage.previewUrl}
                    alt={loadedImage.name}
                    className="max-h-[296px] w-auto object-contain rounded-lg"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {VISION_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setVisionPrompt(preset.prompt)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#0E182E] hover:bg-[#162547] border border-[#203462] text-[11px] text-slate-200 transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <textarea
                  rows={3}
                  value={visionPrompt}
                  onChange={(e) => setVisionPrompt(e.target.value)}
                  placeholder="اكتب ما تريد معرفته عن الصورة..."
                  className="w-full bg-[#060B16] border border-[#1A2B4F] focus:border-violet-500 rounded-xl p-3 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isAnalyzing}
                    onClick={() => void handleRunVisionAnalysis()}
                    className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
                  >
                    {isAnalyzing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>جاري التحليل...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        <span>تحليل الصورة بـ RAVEN</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => onSendImageToChat(loadedImage, visionPrompt)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#0F1E3F] hover:bg-[#162A56] border border-[#243D75] text-blue-200 text-xs font-medium transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>إرسال للمحادثة</span>
                  </button>
                </div>
              </div>

              {/* Right/Bottom: AI Analysis Output */}
              <div className="bg-[#091122] border border-[#192848] rounded-2xl p-4 sm:p-5 flex flex-col space-y-3 min-h-[360px]">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#14203B]">
                  <div className="flex items-center gap-2">
                    <RavenLogo size={24} animated={isAnalyzing} />
                    <span className="text-xs font-semibold text-white">نتيجة التحليل البصري</span>
                  </div>
                  {analysisResult && !isAnalyzing && (
                    <button
                      type="button"
                      onClick={async () => {
                        await onSaveToLibrary({
                          kind: 'note',
                          format: 'md',
                          title: `تحليل صورة: ${loadedImage.name}`,
                          content: analysisResult,
                        });
                        setSavedNotice(true);
                        setTimeout(() => setSavedNotice(false), 2000);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0F1B36] hover:bg-[#17284E] border border-[#233969] text-[11px] text-violet-200 transition-colors"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                      <span>{savedNotice ? 'تم الحفظ في المكتبة' : 'حفظ في المكتبة'}</span>
                    </button>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto raven-scroll">
                  {analysisResult ? (
                    <MarkdownRenderer content={analysisResult} />
                  ) : isAnalyzing ? (
                    <div className="flex items-center gap-2 text-xs text-slate-400 py-8 justify-center">
                      <RavenLogo size={28} animated />
                      <span>RAVEN يقرأ الصورة ويستخلص التفاصيل...</span>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-500 text-center py-12">
                      اختر نوع التحليل واضغط «تحليل الصورة بـ RAVEN» لعرض النتائج هنا.
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* Real Canvas Editor */
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 bg-[#091122] border border-[#192848] rounded-2xl p-4 flex flex-col items-center justify-center space-y-4">
                <div className="w-full rounded-xl overflow-hidden bg-[#04060D] border border-[#14203B] p-2 flex items-center justify-center min-h-[320px] max-h-[520px]">
                  <canvas
                    ref={canvasRef}
                    className="max-w-full max-h-[490px] w-auto h-auto object-contain rounded-lg"
                  />
                </div>
                <div className="w-full flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="px-3 py-2 rounded-xl bg-[#0E182E] hover:bg-[#162547] border border-[#213563] text-xs text-slate-300"
                  >
                    إعادة التعديلات للأصل
                  </button>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSendEditedToChat}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F2046] hover:bg-[#172F66] border border-blue-500/40 text-xs font-medium text-blue-100"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>تحليل المعدلة في المحادثة</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadEditedPng}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>تنزيل PNG</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="bg-[#091122] border border-[#192848] rounded-2xl p-4 space-y-4">
                <h3 className="text-xs font-semibold text-white pb-2 border-b border-[#14203B]">
                  أدوات التعديل المباشر
                </h3>

                <div className="space-y-3">
                  {(
                    [
                      { label: 'السطوع', val: brightness, set: setBrightness, min: 40, max: 180 },
                      { label: 'التباين', val: contrast, set: setContrast, min: 40, max: 180 },
                      { label: 'التشبع اللوني', val: saturation, set: setSaturation, min: 0, max: 200 },
                      { label: 'أبيض وأسود', val: grayscale, set: setGrayscale, min: 0, max: 100 },
                      { label: 'تأثير كلاسيكي', val: sepia, set: setSepia, min: 0, max: 100 },
                    ] as const
                  ).map((ctrl) => (
                    <div key={ctrl.label} className="space-y-1">
                      <div className="flex justify-between text-[11px] text-slate-300">
                        <span>{ctrl.label}</span>
                        <span className="tabular-nums text-violet-300">{ctrl.val}%</span>
                      </div>
                      <input
                        type="range"
                        min={ctrl.min}
                        max={ctrl.max}
                        value={ctrl.val}
                        onChange={(e) => ctrl.set(Number(e.target.value))}
                        className="w-full accent-violet-500"
                      />
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-[#14203B] space-y-2">
                  <span className="text-[11px] text-slate-400 block">التدوير والانعكاس</span>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setRotation((r) => (((r + 90) % 360) as 0 | 90 | 180 | 270))}
                      className="py-2 rounded-xl bg-[#0D172D] hover:bg-[#152447] border border-[#1E3159] text-xs text-slate-200 flex items-center justify-center gap-1"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>90°</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFlipH((v) => !v)}
                      className={`py-2 rounded-xl border text-xs flex items-center justify-center gap-1 ${
                        flipH
                          ? 'bg-violet-600/25 border-violet-500 text-violet-200'
                          : 'bg-[#0D172D] border-[#1E3159] text-slate-200'
                      }`}
                    >
                      <FlipHorizontal className="w-3.5 h-3.5" />
                      <span>أفقي</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFlipV((v) => !v)}
                      className={`py-2 rounded-xl border text-xs flex items-center justify-center gap-1 ${
                        flipV
                          ? 'bg-violet-600/25 border-violet-500 text-violet-200'
                          : 'bg-[#0D172D] border-[#1E3159] text-slate-200'
                      }`}
                    >
                      <FlipVertical className="w-3.5 h-3.5" />
                      <span>رأسي</span>
                    </button>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#14203B] space-y-2">
                  <label className="text-[11px] text-slate-300 flex items-center gap-1.5">
                    <Type className="w-3.5 h-3.5 text-violet-400" />
                    <span>إضافة نص / عنوان على الصورة</span>
                  </label>
                  <input
                    type="text"
                    value={captionText}
                    onChange={(e) => setCaptionText(e.target.value)}
                    placeholder="اكتب عنواناً اختيارياً..."
                    className="w-full bg-[#060B16] border border-[#1A2B4F] rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-violet-500"
                  />
                  <div className="flex gap-2">
                    {(['bottom', 'top'] as const).map((pos) => (
                      <button
                        key={pos}
                        type="button"
                        onClick={() => setCaptionPosition(pos)}
                        className={`flex-1 py-1.5 rounded-lg text-[11px] border ${
                          captionPosition === pos
                            ? 'bg-violet-600/20 border-violet-500 text-violet-200'
                            : 'bg-[#0D172D] border-[#192848] text-slate-400'
                        }`}
                      >
                        {pos === 'bottom' ? 'أسفل الصورة' : 'أعلى الصورة'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <CameraCaptureModal
        isOpen={isCameraOpen}
        onCapture={(file) => void handleFilesSelected([file])}
        onClose={() => setIsCameraOpen(false)}
      />
    </main>
  );
}
