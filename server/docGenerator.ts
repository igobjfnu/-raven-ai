import {
  AlignmentType,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';
import ExcelJS from 'exceljs';
import PptxGenJSModule from 'pptxgenjs';

export type ExportDocFormat = 'docx' | 'xlsx' | 'pptx' | 'txt' | 'md';

export interface GenerateDocumentPayload {
  format: ExportDocFormat;
  title: string;
  subtitle?: string;
  content?: string;
  sheets?: {
    name: string;
    headers: string[];
    rows: string[][];
  }[];
  slides?: {
    title: string;
    bullets: string[];
  }[];
}

export interface GeneratedFileResult {
  fileName: string;
  mimeType: string;
  base64Data: string;
  sizeBytes: number;
}

function hasArabicText(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

function safeFileName(title: string, ext: string): string {
  const base = title
    .trim()
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 60);
  return `${base || 'RAVEN-Document'}.${ext}`;
}

async function generateDocx(payload: GenerateDocumentPayload): Promise<GeneratedFileResult> {
  const title = payload.title.trim() || 'مستند RAVEN';
  const body = (payload.content ?? '').trim();
  const isRtl = hasArabicText(`${title}\n${body}`);

  const children: Paragraph[] = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      bidirectional: isRtl,
      alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: title,
          bold: true,
          size: 36,
          rightToLeft: isRtl,
          color: '1E293B',
        }),
      ],
    }),
  ];

  if (payload.subtitle?.trim()) {
    children.push(
      new Paragraph({
        bidirectional: isRtl,
        alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
        spacing: { after: 260 },
        children: [
          new TextRun({
            text: payload.subtitle.trim(),
            italics: true,
            size: 22,
            rightToLeft: isRtl,
            color: '475569',
          }),
        ],
      })
    );
  }

  const lines = body.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      children.push(new Paragraph({ text: '' }));
      continue;
    }

    const lineRtl = hasArabicText(line);

    if (line.startsWith('### ')) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_3,
          bidirectional: lineRtl,
          alignment: lineRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          spacing: { before: 180, after: 80 },
          children: [
            new TextRun({
              text: line.slice(4).trim(),
              bold: true,
              size: 26,
              rightToLeft: lineRtl,
              color: '312E81',
            }),
          ],
        })
      );
    } else if (line.startsWith('## ')) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          bidirectional: lineRtl,
          alignment: lineRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          spacing: { before: 220, after: 100 },
          children: [
            new TextRun({
              text: line.slice(3).trim(),
              bold: true,
              size: 28,
              rightToLeft: lineRtl,
              color: '1E3A8A',
            }),
          ],
        })
      );
    } else if (line.startsWith('# ')) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          bidirectional: lineRtl,
          alignment: lineRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          spacing: { before: 260, after: 120 },
          children: [
            new TextRun({
              text: line.slice(2).trim(),
              bold: true,
              size: 32,
              rightToLeft: lineRtl,
              color: '1E1B4B',
            }),
          ],
        })
      );
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          bidirectional: lineRtl,
          alignment: lineRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          spacing: { after: 80 },
          children: [
            new TextRun({
              text: line.slice(2).trim().replace(/\*\*/g, ''),
              size: 22,
              rightToLeft: lineRtl,
            }),
          ],
        })
      );
    } else {
      children.push(
        new Paragraph({
          bidirectional: lineRtl,
          alignment: lineRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          spacing: { after: 120 },
          children: [
            new TextRun({
              text: line.replace(/\*\*/g, ''),
              size: 22,
              rightToLeft: lineRtl,
            }),
          ],
        })
      );
    }
  }

  children.push(
    new Paragraph({
      bidirectional: isRtl,
      alignment: AlignmentType.CENTER,
      spacing: { before: 320 },
      children: [
        new TextRun({
          text: 'RAVEN | NOVA AI — «عقلك الثاني، بلا حدود»',
          size: 18,
          color: '64748B',
          rightToLeft: isRtl,
        }),
      ],
    })
  );

  const doc = new Document({
    sections: [{ properties: {}, children }],
  });

  const buffer = await Packer.toBuffer(doc);
  return {
    fileName: safeFileName(title, 'docx'),
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    base64Data: buffer.toString('base64'),
    sizeBytes: buffer.length,
  };
}

function parseTableFromText(content: string): { headers: string[]; rows: string[][] } {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { headers: ['البند', 'التفاصيل'], rows: [['لا توجد بيانات', '']] };
  }

  // Detect Markdown table or CSV/semicolon rows
  const isPipeTable = lines.some((l) => l.includes('|'));
  if (isPipeTable) {
    const parsedRows = lines
      .filter((l) => !/^\|?[-:\s|]+\|?$/.test(l))
      .map((l) =>
        l
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim())
      )
      .filter((r) => r.length > 0);
    if (parsedRows.length > 0) {
      return {
        headers: parsedRows[0] ?? ['البيان'],
        rows: parsedRows.slice(1),
      };
    }
  }

  const delimiter = lines[0]?.includes('\t')
    ? '\t'
    : lines[0]?.includes(';')
    ? ';'
    : ',';

  if (lines.some((l) => l.includes(delimiter))) {
    const parsedRows = lines.map((l) => l.split(delimiter).map((c) => c.trim()));
    return {
      headers: parsedRows[0] ?? ['العمود 1'],
      rows: parsedRows.slice(1),
    };
  }

  return {
    headers: ['#', 'المحتوى'],
    rows: lines.map((line, idx) => [String(idx + 1), line]),
  };
}

async function generateXlsx(payload: GenerateDocumentPayload): Promise<GeneratedFileResult> {
  const title = payload.title.trim() || 'جدول بيانات RAVEN';
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'RAVEN | NOVA AI';
  workbook.created = new Date();

  const sheetsToBuild =
    payload.sheets && payload.sheets.length > 0
      ? payload.sheets
      : [{ name: 'البيانات', ...parseTableFromText(payload.content ?? '') }];

  for (let sIdx = 0; sIdx < sheetsToBuild.length; sIdx++) {
    const sheetSpec = sheetsToBuild[sIdx]!;
    const cleanName = (sheetSpec.name || `Sheet ${sIdx + 1}`)
      .replace(/[\\/*?:[\]]/g, '')
      .slice(0, 31);
    const rtl = hasArabicText(`${cleanName} ${sheetSpec.headers.join(' ')}`);

    const sheet = workbook.addWorksheet(cleanName, {
      views: [{ rightToLeft: rtl }],
    });

    if (sheetSpec.headers.length > 0) {
      const headerRow = sheet.addRow(sheetSpec.headers);
      headerRow.eachCell((cell) => {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF1E293B' },
        };
        cell.alignment = {
          horizontal: rtl ? 'right' : 'left',
          vertical: 'middle',
        };
      });
      headerRow.height = 24;
    }

    for (const rowVals of sheetSpec.rows) {
      const typedRow = rowVals.map((val) => {
        const trimmed = String(val ?? '').trim();
        if (trimmed && /^-?\d+(\.\d+)?$/.test(trimmed)) {
          const num = Number(trimmed);
          if (Number.isFinite(num)) return num;
        }
        return trimmed;
      });
      const r = sheet.addRow(typedRow);
      r.eachCell((cell) => {
        cell.alignment = {
          horizontal: rtl ? 'right' : 'left',
          vertical: 'middle',
          wrapText: true,
        };
      });
    }

    sheet.columns.forEach((col) => {
      let maxLen = 14;
      col.eachCell?.({ includeEmpty: false }, (cell) => {
        const text = String(cell.value ?? '');
        maxLen = Math.min(48, Math.max(maxLen, text.length + 4));
      });
      col.width = maxLen;
    });
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  const buffer = Buffer.from(arrayBuffer);
  return {
    fileName: safeFileName(title, 'xlsx'),
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    base64Data: buffer.toString('base64'),
    sizeBytes: buffer.length,
  };
}

function parseSlidesFromContent(
  title: string,
  content: string
): { title: string; bullets: string[] }[] {
  const hasHorizontalRule = /^\s*---+\s*$/m.test(content);
  const rawSections = hasHorizontalRule
    ? content.split(/\r?\n\s*---+\s*\r?\n/)
    : content.split(/\r?\n(?=##?\s+)/);

  const sections = rawSections
    .map((s) => s.replace(/^---+\s*|\s*---+$/g, '').trim())
    .filter(Boolean);

  if (sections.length === 0) {
    return [{ title, bullets: ['عرض تقديمي منشأ بواسطة RAVEN | NOVA AI'] }];
  }

  return sections.slice(0, 20).map((section, idx) => {
    const lines = section.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const first = lines[0] ?? `شريحة ${idx + 1}`;
    const slideTitle = first.replace(/^#+\s*/, '').trim() || `شريحة ${idx + 1}`;
    const bullets = lines
      .slice(1)
      .map((l) => l.replace(/^[-*•]\s*/, '').replace(/\*\*/g, '').trim())
      .filter(Boolean)
      .slice(0, 8);
    return {
      title: slideTitle,
      bullets: bullets.length > 0 ? bullets : [slideTitle],
    };
  });
}

async function generatePptx(payload: GenerateDocumentPayload): Promise<GeneratedFileResult> {
  const title = payload.title.trim() || 'عرض تقديمي RAVEN';
  const PptxGen = (PptxGenJSModule as unknown as { default?: typeof PptxGenJSModule }).default ?? PptxGenJSModule;
  const pptx = new PptxGen();
  const isRtl = hasArabicText(`${title}\n${payload.content ?? ''}`);

  pptx.layout = 'LAYOUT_16x9';
  pptx.rtlMode = isRtl;
  pptx.author = 'RAVEN | NOVA AI';
  pptx.title = title;

  // Title Cover Slide
  const cover = pptx.addSlide();
  cover.background = { color: '070D1B' };
  cover.addText(title, {
    x: 0.7,
    y: 1.8,
    w: 8.6,
    h: 1.4,
    fontSize: 32,
    bold: true,
    color: 'FFFFFF',
    align: isRtl ? 'right' : 'left',
  });
  cover.addText(payload.subtitle?.trim() || 'RAVEN by NOVA AI · «عقلك الثاني، بلا حدود»', {
    x: 0.7,
    y: 3.3,
    w: 8.6,
    h: 0.8,
    fontSize: 16,
    color: 'A78BFA',
    align: isRtl ? 'right' : 'left',
  });

  const slideSpecs =
    payload.slides && payload.slides.length > 0
      ? payload.slides
      : parseSlidesFromContent(title, payload.content ?? '');

  for (const spec of slideSpecs.slice(0, 20)) {
    const slide = pptx.addSlide();
    slide.background = { color: '0A1122' };
    slide.addShape('rect', {
      x: 0,
      y: 0,
      w: 10,
      h: 0.14,
      fill: { color: '7C3AED' },
    });
    slide.addText(spec.title, {
      x: 0.6,
      y: 0.45,
      w: 8.8,
      h: 0.85,
      fontSize: 24,
      bold: true,
      color: 'E2E8F0',
      align: isRtl ? 'right' : 'left',
    });
    slide.addText(
      spec.bullets.map((b) => `• ${b}`).join('\n'),
      {
        x: 0.7,
        y: 1.5,
        w: 8.6,
        h: 3.6,
        fontSize: 16,
        color: 'CBD5E1',
        valign: 'top',
        align: isRtl ? 'right' : 'left',
        paraSpaceAfter: 10,
      }
    );
    slide.addText('RAVEN | NOVA AI', {
      x: 0.6,
      y: 5.15,
      w: 8.8,
      h: 0.3,
      fontSize: 10,
      color: '64748B',
      align: 'center',
    });
  }

  const base64Data = (await pptx.write({ outputType: 'base64' })) as string;
  const sizeBytes = Buffer.from(base64Data, 'base64').length;
  return {
    fileName: safeFileName(title, 'pptx'),
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    base64Data,
    sizeBytes,
  };
}

export async function generateExportDocument(
  payload: GenerateDocumentPayload
): Promise<GeneratedFileResult> {
  switch (payload.format) {
    case 'docx':
      return generateDocx(payload);
    case 'xlsx':
      return generateXlsx(payload);
    case 'pptx':
      return generatePptx(payload);
    case 'md':
    case 'txt': {
      const ext = payload.format;
      const body = `${payload.title.trim()}\n${payload.subtitle ? `${payload.subtitle.trim()}\n` : ''}\n${(payload.content ?? '').trim()}\n`;
      const buffer = Buffer.from(body, 'utf8');
      return {
        fileName: safeFileName(payload.title, ext),
        mimeType: ext === 'md' ? 'text/markdown; charset=utf-8' : 'text/plain; charset=utf-8',
        base64Data: buffer.toString('base64'),
        sizeBytes: buffer.length,
      };
    }
    default:
      throw new Error('UNSUPPORTED_EXPORT_FORMAT');
  }
}
