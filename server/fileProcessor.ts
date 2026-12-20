import type { Part } from '@google/genai';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import mammoth from 'mammoth';

export interface IncomingAttachment {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  base64Data: string;
}

export type AttachmentKind = 'image' | 'pdf' | 'word' | 'excel' | 'text' | 'other';

export interface AttachmentMetadata {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: AttachmentKind;
}

export interface ProcessedAttachmentsResult {
  parts: Part[];
  metadata: AttachmentMetadata[];
  extractedContextText: string;
}

const MAX_ATTACHMENTS_PER_MESSAGE = 6;
const MAX_FILE_BYTES = 12 * 1024 * 1024;
const MAX_TOTAL_BYTES = 24 * 1024 * 1024;
const MAX_TEXT_PER_FILE_CHARS = 36000;

const SUPPORTED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
]);

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'jsonl',
  'xml',
  'html',
  'htm',
  'css',
  'scss',
  'js',
  'jsx',
  'ts',
  'tsx',
  'py',
  'java',
  'c',
  'cpp',
  'h',
  'cs',
  'go',
  'rs',
  'php',
  'rb',
  'sql',
  'sh',
  'yaml',
  'yml',
  'toml',
  'ini',
  'env',
  'log',
  'svg',
]);

function getExtension(filename: string): string {
  const parts = filename.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] ?? '' : '';
}

function classifyAttachmentKind(mimeType: string, ext: string): AttachmentKind {
  if (SUPPORTED_IMAGE_MIMES.has(mimeType) || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'heic', 'heif'].includes(ext)) {
    return 'image';
  }
  if (mimeType === 'application/pdf' || ext === 'pdf') {
    return 'pdf';
  }
  if (
    ext === 'docx' ||
    ext === 'doc' ||
    mimeType.includes('wordprocessingml') ||
    mimeType === 'application/msword'
  ) {
    return 'word';
  }
  if (
    ext === 'xlsx' ||
    ext === 'xls' ||
    ext === 'csv' ||
    mimeType.includes('spreadsheetml') ||
    mimeType === 'application/vnd.ms-excel' ||
    mimeType === 'text/csv'
  ) {
    return 'excel';
  }
  if (mimeType.startsWith('text/') || TEXT_EXTENSIONS.has(ext) || ext === 'rtf') {
    return 'text';
  }
  return 'other';
}

function normalizeImageMime(mimeType: string, ext: string): string {
  if (mimeType === 'image/jpg' || ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (SUPPORTED_IMAGE_MIMES.has(mimeType)) return mimeType;
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'heic') return 'image/heic';
  if (ext === 'heif') return 'image/heif';
  return 'image/jpeg';
}

function formatExcelCellValue(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return String(val);
  }
  if (val instanceof Date) {
    return val.toISOString().split('T')[0] ?? val.toISOString();
  }
  if (typeof val === 'object') {
    if ('result' in val && val.result !== undefined) {
      return formatExcelCellValue(val.result as ExcelJS.CellValue);
    }
    if ('text' in val && typeof val.text === 'string') {
      return val.text;
    }
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((r) => r.text ?? '').join('');
    }
    if ('hyperlink' in val && typeof val.hyperlink === 'string') {
      return val.text ? `${val.text} (${val.hyperlink})` : val.hyperlink;
    }
  }
  return '';
}

async function extractXlsxText(buffer: Buffer, filename: string): Promise<string> {
  const workbook = new ExcelJS.Workbook();
  const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
  await workbook.xlsx.load(arrayBuffer as ArrayBuffer);

  const sections: string[] = [];
  let sheetIndex = 0;

  for (const worksheet of workbook.worksheets) {
    sheetIndex += 1;
    if (sheetIndex > 12) {
      sections.push('... (تم اختصار الأوراق الإضافية لطول الملف)');
      break;
    }

    const rows: string[] = [];
    let rowCount = 0;

    worksheet.eachRow({ includeEmpty: false }, (row) => {
      rowCount += 1;
      if (rowCount > 350) return;
      const values = Array.isArray(row.values) ? row.values.slice(1) : [];
      const cells = values.map((cell) => formatExcelCellValue(cell).replace(/\s+/g, ' ').trim());
      if (cells.some((c) => c.length > 0)) {
        rows.push(cells.join(' | '));
      }
    });

    if (rowCount > 350) {
      rows.push(`... (تم عرض أول 350 صفاً من أصل ${rowCount})`);
    }

    sections.push(
      `### ورقة: ${worksheet.name || `Sheet ${sheetIndex}`}\n${rows.length ? rows.join('\n') : '(ورقة فارغة)'}`
    );
  }

  if (sections.length === 0) {
    throw new Error(`ATTACHMENT_ERROR: ملف Excel "${filename}" لا يحتوي على بيانات قابلة للقراءة.`);
  }
  return sections.join('\n\n');
}

function extractLegacyBinaryRuns(buffer: Buffer): string {
  const chunks: string[] = [];

  // Extract UTF-16LE readable sequences (common for Arabic/Unicode in legacy .doc/.xls)
  const utf16Text = buffer.toString('utf16le');
  const utf16Matches = utf16Text.match(/[\u0600-\u06FFa-zA-Z0-9\s.,:;!?()\-\/%$@#+\[\]"'«»]{6,}/g) ?? [];
  for (const m of utf16Matches) {
    const cleaned = m.replace(/\s+/g, ' ').trim();
    if (cleaned.length >= 6) chunks.push(cleaned);
  }

  // Extract UTF-8 / ASCII printable runs
  const utf8Text = buffer.toString('utf8');
  const utf8Matches = utf8Text.match(/[\u0600-\u06FFa-zA-Z0-9][^\x00-\x08\x0B\x0C\x0E-\x1F\uFFFD]{8,}/g) ?? [];
  for (const m of utf8Matches) {
    const cleaned = m.replace(/\s+/g, ' ').trim();
    if (cleaned.length >= 8 && !chunks.includes(cleaned)) chunks.push(cleaned);
  }

  return chunks.join('\n').trim();
}

async function extractPptxText(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const numA = Number(a.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      const numB = Number(b.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      return numA - numB;
    });

  const slides: string[] = [];
  for (let i = 0; i < slideFiles.length && i < 60; i++) {
    const file = zip.files[slideFiles[i]];
    if (!file) continue;
    const xml = await file.async('string');
    const texts = Array.from(xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)).map((m) =>
      m[1]
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .trim()
    );
    const joined = texts.filter(Boolean).join(' ');
    if (joined) {
      slides.push(`### الشريحة ${i + 1}\n${joined}`);
    }
  }
  return slides.join('\n\n');
}

function stripRtfFormatting(rtf: string): string {
  return rtf
    .replace(/\\par[d]?/g, '\n')
    .replace(/\{\*?\\[^}]+\}/g, ' ')
    .replace(/\\[a-z]+-?\d*\s?/gi, '')
    .replace(/[{}]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function clampExtractedText(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length <= MAX_TEXT_PER_FILE_CHARS) return trimmed;
  return `${trimmed.slice(0, MAX_TEXT_PER_FILE_CHARS)}\n\n... [تم اختصار بقية النص لطول الملف]`;
}

export async function processIncomingAttachments(
  rawAttachments: unknown
): Promise<ProcessedAttachmentsResult> {
  if (!Array.isArray(rawAttachments) || rawAttachments.length === 0) {
    return { parts: [], metadata: [], extractedContextText: '' };
  }

  if (rawAttachments.length > MAX_ATTACHMENTS_PER_MESSAGE) {
    throw new Error(
      `ATTACHMENT_ERROR: الحد الأقصى للمرفقات في الرسالة الواحدة هو ${MAX_ATTACHMENTS_PER_MESSAGE} ملفات.`
    );
  }

  const parts: Part[] = [];
  const metadata: AttachmentMetadata[] = [];
  const extractedSections: string[] = [];
  let totalBytes = 0;

  for (const raw of rawAttachments) {
    if (!raw || typeof raw !== 'object') {
      throw new Error('ATTACHMENT_ERROR: بيانات أحد المرفقات غير صالحة.');
    }

    const item = raw as Partial<IncomingAttachment>;
    const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 180) : 'ملف';
    const mimeType = typeof item.mimeType === 'string' ? item.mimeType.trim().toLowerCase() : 'application/octet-stream';
    const base64Raw = typeof item.base64Data === 'string' ? item.base64Data.trim() : '';

    if (!base64Raw) {
      throw new Error(`ATTACHMENT_ERROR: المرفق "${name}" فارغ أو تعذر قراءته.`);
    }

    const cleanBase64 = base64Raw.includes(',') ? base64Raw.split(',')[1] ?? '' : base64Raw;
    const buffer = Buffer.from(cleanBase64, 'base64');

    if (buffer.length === 0) {
      throw new Error(`ATTACHMENT_ERROR: تعذر قراءة محتوى الملف "${name}".`);
    }
    if (buffer.length > MAX_FILE_BYTES) {
      throw new Error(
        `ATTACHMENT_ERROR: حجم الملف "${name}" يتجاوز الحد الأقصى المسموح (12 ميجابايت).`
      );
    }

    totalBytes += buffer.length;
    if (totalBytes > MAX_TOTAL_BYTES) {
      throw new Error(
        'ATTACHMENT_ERROR: الحجم الإجمالي للمرفقات في رسالة واحدة يتجاوز 24 ميجابايت.'
      );
    }

    const ext = getExtension(name);
    const kind = classifyAttachmentKind(mimeType, ext);
    const id =
      typeof item.id === 'string' && item.id.trim()
        ? item.id.trim().slice(0, 64)
        : `${Date.now()}-${metadata.length}`;

    metadata.push({
      id,
      name,
      mimeType,
      sizeBytes: buffer.length,
      kind,
    });

    if (kind === 'image') {
      parts.push({
        inlineData: {
          mimeType: normalizeImageMime(mimeType, ext),
          data: cleanBase64,
        },
      });
      continue;
    }

    if (kind === 'pdf') {
      parts.push({
        inlineData: {
          mimeType: 'application/pdf',
          data: cleanBase64,
        },
      });
      extractedSections.push(`[مرفق PDF: ${name}]`);
      continue;
    }

    let extractedText = '';

    if (ext === 'docx' || mimeType.includes('wordprocessingml')) {
      const result = await mammoth.extractRawText({ buffer });
      extractedText = clampExtractedText(result.value || '');
      if (!extractedText) {
        throw new Error(`ATTACHMENT_ERROR: مستند Word "${name}" فارغ أو لا يحتوي على نص قابل للاستخراج.`);
      }
    } else if (ext === 'doc' || mimeType === 'application/msword') {
      const utf8Head = buffer.slice(0, 64).toString('utf8').trimStart();
      if (utf8Head.startsWith('{\\rtf')) {
        extractedText = clampExtractedText(stripRtfFormatting(buffer.toString('utf8')));
      } else {
        extractedText = clampExtractedText(extractLegacyBinaryRuns(buffer));
      }
      if (!extractedText) {
        throw new Error(
          `ATTACHMENT_ERROR: تعذر قراءة ملف Word القديم "${name}". يُرجى حفظه بصيغة DOCX أو PDF وإعادة رفعه.`
        );
      }
    } else if (ext === 'xlsx' || mimeType.includes('spreadsheetml')) {
      extractedText = clampExtractedText(await extractXlsxText(buffer, name));
    } else if (ext === 'xls' || mimeType === 'application/vnd.ms-excel') {
      const asText = buffer.toString('utf8');
      if (asText.includes('<Workbook') || asText.includes('<Worksheet') || asText.includes('<table')) {
        extractedText = clampExtractedText(asText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
      } else {
        extractedText = clampExtractedText(extractLegacyBinaryRuns(buffer));
      }
      if (!extractedText) {
        throw new Error(
          `ATTACHMENT_ERROR: تعذر قراءة ملف Excel القديم "${name}". يُرجى حفظه بصيغة XLSX أو CSV وإعادة رفعه.`
        );
      }
    } else if (ext === 'pptx' || mimeType.includes('presentationml')) {
      extractedText = clampExtractedText(await extractPptxText(buffer));
      if (!extractedText) {
        throw new Error(`ATTACHMENT_ERROR: العرض التقديمي "${name}" لا يحتوي على نصوص قابلة للاستخراج.`);
      }
    } else if (ext === 'rtf' || mimeType === 'application/rtf') {
      extractedText = clampExtractedText(stripRtfFormatting(buffer.toString('utf8')));
    } else if (kind === 'text' || ext === 'csv' || ext === 'tsv') {
      extractedText = clampExtractedText(buffer.toString('utf8'));
    } else {
      // Fallback: check if file is mostly valid UTF-8 text (e.g., code/config files)
      const decoded = buffer.toString('utf8');
      const nonPrintableCount = (decoded.match(/[\x00-\x08\x0E-\x1F\uFFFD]/g) ?? []).length;
      if (decoded.length > 0 && nonPrintableCount / decoded.length < 0.04) {
        extractedText = clampExtractedText(decoded);
      } else {
        throw new Error(
          `ATTACHMENT_ERROR: صيغة الملف "${name}" غير مدعومة حالياً. الصيغ المدعومة تشمل الصور، PDF، Word، Excel، PowerPoint، والملفات النصية والبرمجية.`
        );
      }
    }

    const section = `--- بداية الملف المرفق (${name}) ---\n${extractedText}\n--- نهاية الملف المرفق (${name}) ---`;
    parts.push({ text: section });
    extractedSections.push(section);
  }

  return {
    parts,
    metadata,
    extractedContextText: extractedSections.join('\n\n'),
  };
}
