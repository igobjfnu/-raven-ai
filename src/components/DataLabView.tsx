import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookmarkPlus,
  Download,
  FileSpreadsheet,
  Loader2,
  Menu,
  PanelRight,
  Sparkles,
  Upload,
} from 'lucide-react';
import { consumeSseChatStream, downloadBase64File } from '../lib/i18n';
import type { AppLanguage, SavedItemFormat, SavedItemKind } from '../types/chat';
import { MarkdownRenderer } from './MarkdownRenderer';
import { RavenLogo } from './RavenLogo';

interface DataLabViewProps {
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

interface ParsedDataset {
  fileName: string;
  sheetNames: string[];
  activeSheet: string;
  headers: string[];
  rows: string[][];
}

interface ColumnStat {
  name: string;
  index: number;
  isNumeric: boolean;
  nonEmptyCount: number;
  missingCount: number;
  mean: number | null;
  median: number | null;
  min: number | null;
  max: number | null;
  stdDev: number | null;
  outlierCount: number;
}

function parseNumericValue(raw: string): number | null {
  const cleaned = raw.replace(/[,$\s%]/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function computeDatasetStats(dataset: ParsedDataset): {
  columns: ColumnStat[];
  duplicateRows: number;
  totalMissing: number;
} {
  const rowStrings = new Set<string>();
  let duplicateRows = 0;
  for (const r of dataset.rows) {
    const key = r.join('||');
    if (rowStrings.has(key)) duplicateRows++;
    else rowStrings.add(key);
  }

  let totalMissing = 0;
  const columns: ColumnStat[] = dataset.headers.map((name, colIdx) => {
    let missingCount = 0;
    const nums: number[] = [];
    let nonEmptyCount = 0;

    for (const r of dataset.rows) {
      const cell = (r[colIdx] ?? '').trim();
      if (!cell) {
        missingCount++;
        totalMissing++;
      } else {
        nonEmptyCount++;
        const n = parseNumericValue(cell);
        if (n !== null) nums.push(n);
      }
    }

    const isNumeric = nonEmptyCount > 0 && nums.length >= Math.ceil(nonEmptyCount * 0.7);
    if (!isNumeric || nums.length === 0) {
      return {
        name,
        index: colIdx,
        isNumeric: false,
        nonEmptyCount,
        missingCount,
        mean: null,
        median: null,
        min: null,
        max: null,
        stdDev: null,
        outlierCount: 0,
      };
    }

    const sorted = [...nums].sort((a, b) => a - b);
    const sum = sorted.reduce((a, b) => a + b, 0);
    const mean = sum / sorted.length;
    const mid = Math.floor(sorted.length / 2);
    const median =
      sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
    const variance =
      sorted.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / sorted.length;
    const stdDev = Math.sqrt(variance);

    const q1 = sorted[Math.floor(sorted.length * 0.25)];
    const q3 = sorted[Math.floor(sorted.length * 0.75)];
    const iqr = q3 - q1;
    const lowerFence = q1 - 1.5 * iqr;
    const upperFence = q3 + 1.5 * iqr;
    const outlierCount =
      iqr > 0 ? sorted.filter((v) => v < lowerFence || v > upperFence).length : 0;

    return {
      name,
      index: colIdx,
      isNumeric: true,
      nonEmptyCount,
      missingCount,
      mean,
      median,
      min: sorted[0],
      max: sorted[sorted.length - 1],
      stdDev,
      outlierCount,
    };
  });

  return { columns, duplicateRows, totalMissing };
}

export function DataLabView({
  appLanguage,
  isDesktopSidebarOpen,
  onToggleDesktopSidebar,
  onOpenMobileSidebar,
  getAuthToken,
  onSaveToLibrary,
}: DataLabViewProps) {
  const [dataset, setDataset] = useState<ParsedDataset | null>(null);
  const [pasteCsvText, setPasteCsvText] = useState('');
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const [chartType, setChartType] = useState<'bar' | 'line'>('bar');
  const [labelColIdx, setLabelColIdx] = useState<number>(0);
  const [valueColIdx, setValueColIdx] = useState<number>(1);

  const [aiInsight, setAiInsight] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stats = useMemo(() => (dataset ? computeDatasetStats(dataset) : null), [dataset]);

  const parseFileViaServer = async (fileName: string, base64Data: string, sheetIndex = 0) => {
    setIsLoadingFile(true);
    setErrorText(null);
    setAiInsight('');
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('يرجى تسجيل الدخول للمتابعة.');
      const res = await fetch('/api/data/parse', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ fileName, base64Data, sheetIndex }),
      });
      const data = (await res.json().catch(() => ({}))) as ParsedDataset & { error?: string };
      if (!res.ok || !Array.isArray(data.headers)) {
        throw new Error(data.error || 'تعذر قراءة ملف البيانات.');
      }
      const nextDataset: ParsedDataset = {
        fileName,
        sheetNames: data.sheetNames ?? [fileName],
        activeSheet: data.activeSheet ?? fileName,
        headers: data.headers,
        rows: data.rows ?? [],
      };
      setDataset(nextDataset);
      const computed = computeDatasetStats(nextDataset);
      const firstNum = computed.columns.find((c) => c.isNumeric);
      const firstLabel = computed.columns.find((c) => !c.isNumeric) ?? computed.columns[0];
      if (firstLabel) setLabelColIdx(firstLabel.index);
      if (firstNum) {
        setValueColIdx(firstNum.index);
      } else {
        setValueColIdx(computed.columns.length > 1 ? 1 : 0);
      }
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'تعذر تحليل ملف البيانات.');
    } finally {
      setIsLoadingFile(false);
    }
  };

  const handleFileUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] ?? '' : '';
      if (base64) {
        void parseFileViaServer(file.name, base64);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleLoadPastedCsv = () => {
    const clean = pasteCsvText.trim();
    if (!clean) return;
    const bytes = new TextEncoder().encode(clean);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    const base64 = btoa(binary);
    setShowPasteBox(false);
    void parseFileViaServer('pasted-data.csv', base64);
  };

  const handleAiSummarize = async () => {
    if (!dataset || !stats || isAnalyzing) return;
    setIsAnalyzing(true);
    setAiInsight('');
    setErrorText(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('يرجى تسجيل الدخول للمتابعة.');

      const summaryPayload = {
        fileName: dataset.fileName,
        rowCount: dataset.rows.length,
        columnCount: dataset.headers.length,
        duplicateRows: stats.duplicateRows,
        totalMissing: stats.totalMissing,
        columns: stats.columns.map((c) => ({
          name: c.name,
          type: c.isNumeric ? 'numeric' : 'text',
          missing: c.missingCount,
          mean: c.mean !== null ? Number(c.mean.toFixed(2)) : null,
          median: c.median !== null ? Number(c.median.toFixed(2)) : null,
          min: c.min,
          max: c.max,
          outliers: c.outlierCount,
        })),
        sampleRows: dataset.rows.slice(0, 8),
      };

      await consumeSseChatStream({
        token,
        body: {
          messages: [
            {
              role: 'user',
              content: `حلّل إحصائيات مجموعة البيانات التالية وقدّم تقريراً تنفيذياً واضحاً بالعربية يشمل: أهم الاتجاهات، ملاحظات الجودة والقيم المفقودة/الشاذة، وتوصيات عملية:\n\n\`\`\`json\n${JSON.stringify(summaryPayload, null, 2)}\n\`\`\``,
            },
          ],
          reasoningMode: 'balanced',
        },
        onText: (acc) => setAiInsight(acc),
      });
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'تعذر تلخيص البيانات عبر RAVEN.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleExportReportExcel = async () => {
    if (!dataset || !stats) return;
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('يرجى تسجيل الدخول للمتابعة.');

      const statsRows = stats.columns.map((c) => [
        c.name,
        c.isNumeric ? 'رقمي' : 'نصي',
        c.nonEmptyCount,
        c.missingCount,
        c.mean !== null ? c.mean.toFixed(2) : '-',
        c.median !== null ? c.median.toFixed(2) : '-',
        c.min !== null ? c.min : '-',
        c.max !== null ? c.max : '-',
        c.outlierCount,
      ]);

      const res = await fetch('/api/documents/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          format: 'xlsx',
          title: `تقرير تحليل: ${dataset.fileName}`,
          sheets: [
            {
              name: 'الإحصائيات',
              headers: ['العمود', 'النوع', 'القيم', 'المفقود', 'المتوسط', 'الوسيط', 'الأدنى', 'الأعلى', 'الشاذة'],
              rows: statsRows,
            },
            {
              name: 'البيانات',
              headers: dataset.headers,
              rows: dataset.rows.slice(0, 500),
            },
          ],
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
        throw new Error(data.error || 'تعذر تصدير التقرير.');
      }
      downloadBase64File(fileBase64, data.mimeType, data.fileName);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'تعذر تصدير التقرير.');
    }
  };

  const chartPoints = useMemo(() => {
    if (!dataset) return [];
    return dataset.rows
      .slice(0, 18)
      .map((row, idx) => ({
        label: (row[labelColIdx] || `#${idx + 1}`).slice(0, 14),
        value: parseNumericValue(row[valueColIdx] || '') ?? 0,
      }));
  }, [dataset, labelColIdx, valueColIdx]);

  const maxChartVal = Math.max(1, ...chartPoints.map((p) => Math.abs(p.value)));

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
          <BarChart3 className="w-4 h-4 text-violet-400 shrink-0" />
          <h1 className="text-sm font-semibold text-white truncate">
            {appLanguage === 'en' ? 'RAVEN Data Lab' : 'مختبر تحليل البيانات · RAVEN'}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPasteBox((v) => !v)}
            className="px-3 py-1.5 rounded-lg bg-[#0D162C] hover:bg-[#152447] border border-[#223663] text-xs text-slate-200"
          >
            لصق CSV
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>رفع Excel / CSV</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.tsv,.xlsx,.xls"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) handleFileUpload(f);
            }}
            className="hidden"
          />
        </div>
      </header>

      <div className="flex-1 overflow-y-auto raven-scroll p-4 sm:p-6">
        <div className="max-w-6xl mx-auto space-y-5">
          {errorText && (
            <div className="bg-red-950/45 border border-red-800/70 rounded-xl px-4 py-3 text-xs text-red-200">
              {errorText}
            </div>
          )}

          {showPasteBox && (
            <div className="bg-[#091122] border border-[#192848] rounded-2xl p-4 space-y-3">
              <label className="text-xs font-semibold text-white block">
                الصق بيانات CSV هنا (السطر الأول يجب أن يحتوي على أسماء الأعمدة)
              </label>
              <textarea
                dir="auto"
                rows={5}
                value={pasteCsvText}
                onChange={(e) => setPasteCsvText(e.target.value)}
                placeholder="الشهر,المبيعات,المصروفات&#10;يناير,12000,4500&#10;فبراير,15800,5100"
                className="w-full bg-[#060B16] border border-[#1A2B4F] rounded-xl p-3 text-xs font-mono-code text-slate-100 focus:outline-none focus:border-violet-500"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPasteBox(false)}
                  className="px-3 py-1.5 rounded-lg bg-[#0D162C] text-xs text-slate-300"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={handleLoadPastedCsv}
                  className="px-4 py-1.5 rounded-lg bg-violet-600 text-xs font-semibold text-white"
                >
                  تحليل البيانات
                </button>
              </div>
            </div>
          )}

          {isLoadingFile ? (
            <div className="bg-[#091122] border border-[#192848] rounded-2xl p-12 flex flex-col items-center justify-center gap-3 text-xs text-slate-300">
              <Loader2 className="w-6 h-6 animate-spin text-violet-400" />
              <span>جاري قراءة الجدول وحساب الإحصائيات...</span>
            </div>
          ) : !dataset || !stats ? (
            <div className="bg-[#091122] border border-dashed border-[#243B6E] rounded-2xl p-10 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-violet-600/15 border border-violet-500/35 flex items-center justify-center mx-auto">
                <FileSpreadsheet className="w-7 h-7 text-violet-400" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-lg font-bold text-white">
                  ارفع ملف Excel أو CSV لتحليله فوراً
                </h2>
                <p className="text-xs text-slate-400 max-w-lg mx-auto leading-relaxed">
                  يحسب مختبر البيانات المتوسط والوسيط والانحراف المعياري، يكشف القيم المفقودة والمكررة والشاذة، ويرسم المخططات البيانية مع تلخيص تنفيذي ذكي من RAVEN.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
                >
                  <Upload className="w-4 h-4" />
                  <span>رفع ملف Excel / CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPasteBox(true)}
                  className="px-4 py-2.5 rounded-xl bg-[#0E1933] hover:bg-[#15254A] border border-[#23396B] text-slate-200 text-xs"
                >
                  لصق بيانات CSV يدوياً
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Overview Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: 'عدد الصفوف', value: dataset.rows.length },
                  { label: 'عدد الأعمدة', value: dataset.headers.length },
                  { label: 'القيم المفقودة', value: stats.totalMissing },
                  { label: 'الصفوف المكررة', value: stats.duplicateRows },
                ].map((card) => (
                  <div
                    key={card.label}
                    className="bg-[#091122] border border-[#192848] rounded-xl p-3.5 space-y-1"
                  >
                    <div className="text-[11px] text-slate-400">{card.label}</div>
                    <div className="font-display text-xl font-bold text-white tabular-nums">
                      {card.value}
                    </div>
                  </div>
                ))}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#091122] border border-[#192848] rounded-2xl p-3.5">
                <div className="text-xs text-slate-300">
                  الملف الحالي: <strong className="text-white">{dataset.fileName}</strong>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isAnalyzing}
                    onClick={() => void handleAiSummarize()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-xs font-semibold"
                  >
                    {isAnalyzing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>تلخيص النتائج بذكاء RAVEN</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportReportExcel()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F1B35] hover:bg-[#17284E] border border-[#23396B] text-slate-200 text-xs"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-400" />
                    <span>تصدير Excel</span>
                  </button>
                </div>
              </div>

              {/* Interactive SVG Chart */}
              <div className="bg-[#091122] border border-[#192848] rounded-2xl p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-xs font-semibold text-white">المخطط البياني التفاعلي</h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <select
                      value={labelColIdx}
                      onChange={(e) => setLabelColIdx(Number(e.target.value))}
                      className="bg-[#060B16] border border-[#1A2B4F] rounded-lg px-2.5 py-1.5 text-slate-200"
                    >
                      {dataset.headers.map((h, i) => (
                        <option key={i} value={i}>
                          المحور: {h}
                        </option>
                      ))}
                    </select>
                    <select
                      value={valueColIdx}
                      onChange={(e) => setValueColIdx(Number(e.target.value))}
                      className="bg-[#060B16] border border-[#1A2B4F] rounded-lg px-2.5 py-1.5 text-slate-200"
                    >
                      {dataset.headers.map((h, i) => (
                        <option key={i} value={i}>
                          القيمة: {h}
                        </option>
                      ))}
                    </select>
                    <div className="flex rounded-lg border border-[#1A2B4F] overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setChartType('bar')}
                        className={`px-2.5 py-1 ${chartType === 'bar' ? 'bg-violet-600 text-white' : 'bg-[#060B16] text-slate-400'}`}
                      >
                        أعمدة
                      </button>
                      <button
                        type="button"
                        onClick={() => setChartType('line')}
                        className={`px-2.5 py-1 ${chartType === 'line' ? 'bg-violet-600 text-white' : 'bg-[#060B16] text-slate-400'}`}
                      >
                        خطي
                      </button>
                    </div>
                  </div>
                </div>

                {chartPoints.length > 0 && (
                  <div className="w-full overflow-x-auto raven-scroll">
                    <svg
                      viewBox="0 0 760 220"
                      className="w-full min-w-[520px] h-52 preserve-colors"
                      aria-label="مخطط بياني للبيانات"
                    >
                      <line x1="36" y1="180" x2="740" y2="180" stroke="#1E293B" strokeWidth="1" />
                      {chartType === 'bar' ? (
                        chartPoints.map((pt, i) => {
                          const slotW = 700 / chartPoints.length;
                          const barW = Math.max(10, slotW * 0.58);
                          const barH = Math.max(4, (Math.abs(pt.value) / maxChartVal) * 145);
                          const x = 40 + i * slotW + (slotW - barW) / 2;
                          const y = 180 - barH;
                          return (
                            <g key={i}>
                              <rect x={x} y={y} width={barW} height={barH} rx="4" fill="#7C3AED" opacity="0.88" />
                              <text
                                x={x + barW / 2}
                                y={Math.max(14, y - 5)}
                                textAnchor="middle"
                                fill="#CBD5E1"
                                fontSize="9"
                              >
                                {pt.value}
                              </text>
                              <text
                                x={x + barW / 2}
                                y="198"
                                textAnchor="middle"
                                fill="#94A3B8"
                                fontSize="9"
                              >
                                {pt.label}
                              </text>
                            </g>
                          );
                        })
                      ) : (
                        <>
                          <polyline
                            fill="none"
                            stroke="#8B5CF6"
                            strokeWidth="2.5"
                            points={chartPoints
                              .map((pt, i) => {
                                const x =
                                  chartPoints.length === 1
                                    ? 380
                                    : 55 + (i / (chartPoints.length - 1)) * 670;
                                const y = 180 - (Math.abs(pt.value) / maxChartVal) * 145;
                                return `${x},${y}`;
                              })
                              .join(' ')}
                          />
                          {chartPoints.map((pt, i) => {
                            const x =
                              chartPoints.length === 1
                                ? 380
                                : 55 + (i / (chartPoints.length - 1)) * 670;
                            const y = 180 - (Math.abs(pt.value) / maxChartVal) * 145;
                            return (
                              <g key={i}>
                                <circle cx={x} cy={y} r="4" fill="#3B82F6" />
                                <text x={x} y="198" textAnchor="middle" fill="#94A3B8" fontSize="9">
                                  {pt.label}
                                </text>
                              </g>
                            );
                          })}
                        </>
                      )}
                    </svg>
                  </div>
                )}
              </div>

              {/* Column Statistics Table */}
              <div className="bg-[#091122] border border-[#192848] rounded-2xl p-4 space-y-3 overflow-x-auto raven-scroll">
                <h3 className="text-xs font-semibold text-white">إحصائيات الأعمدة وجودة البيانات</h3>
                <table className="w-full text-right text-xs border-collapse min-w-[640px]">
                  <thead>
                    <tr className="border-b border-[#192848] text-slate-400">
                      <th className="py-2 px-2">العمود</th>
                      <th className="py-2 px-2">النوع</th>
                      <th className="py-2 px-2">المتوسط</th>
                      <th className="py-2 px-2">الوسيط</th>
                      <th className="py-2 px-2">الأدنى / الأعلى</th>
                      <th className="py-2 px-2">مفقود</th>
                      <th className="py-2 px-2">قيم شاذة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.columns.map((c) => (
                      <tr key={c.index} className="border-b border-[#121D36] text-slate-200">
                        <td className="py-2 px-2 font-medium text-white">{c.name}</td>
                        <td className="py-2 px-2 text-slate-400">{c.isNumeric ? 'رقمي' : 'نصي'}</td>
                        <td className="py-2 px-2 tabular-nums">{c.mean !== null ? c.mean.toFixed(2) : '—'}</td>
                        <td className="py-2 px-2 tabular-nums">{c.median !== null ? c.median.toFixed(2) : '—'}</td>
                        <td className="py-2 px-2 tabular-nums">
                          {c.min !== null && c.max !== null ? `${c.min} / ${c.max}` : '—'}
                        </td>
                        <td className="py-2 px-2 tabular-nums">
                          <span className={c.missingCount > 0 ? 'text-amber-300' : 'text-slate-400'}>
                            {c.missingCount}
                          </span>
                        </td>
                        <td className="py-2 px-2 tabular-nums">
                          {c.outlierCount > 0 ? (
                            <span className="inline-flex items-center gap-1 text-rose-300">
                              <AlertTriangle className="w-3 h-3" />
                              {c.outlierCount}
                            </span>
                          ) : (
                            '0'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* AI Executive Summary */}
              {(aiInsight || isAnalyzing) && (
                <div className="bg-[#091122] border border-violet-500/35 rounded-2xl p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#14203B]">
                    <div className="flex items-center gap-2">
                      <RavenLogo size={24} animated={isAnalyzing} />
                      <span className="text-xs font-semibold text-white">الملخص التحليلي الذكي</span>
                    </div>
                    {aiInsight && !isAnalyzing && (
                      <button
                        type="button"
                        onClick={async () => {
                          await onSaveToLibrary({
                            kind: 'data_report',
                            format: 'md',
                            title: `تحليل بيانات: ${dataset.fileName}`,
                            content: aiInsight,
                          });
                          setSavedNotice(true);
                          setTimeout(() => setSavedNotice(false), 2000);
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0F1B36] hover:bg-[#17284E] border border-[#233969] text-[11px] text-violet-200"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        <span>{savedNotice ? 'تم الحفظ' : 'حفظ التقرير في المكتبة'}</span>
                      </button>
                    )}
                  </div>
                  <MarkdownRenderer content={aiInsight} />
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}
