import 'dotenv/config';
import http from 'http';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import type { Part } from '@google/genai';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { WebSocketServer, type WebSocket } from 'ws';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import {
  createDefaultAiProvider,
  formatRavenPublicError,
  type AiChatMessageInput,
  type AiChatPersonalization,
  type LiveVoiceSessionHandle,
  type ReasoningMode,
  isValidVoiceTone,
  type VoiceTone,
} from './server/aiProvider.ts';
import {
  generateExportDocument,
  type ExportDocFormat,
} from './server/docGenerator.ts';
import { processIncomingAttachments } from './server/fileProcessor.ts';
import { consumeFairQuota } from './server/usageGuard.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolvePort(): number {
  const portFlagIndex = process.argv.indexOf('--port');
  if (portFlagIndex !== -1 && process.argv[portFlagIndex + 1]) {
    const parsed = Number(process.argv[portFlagIndex + 1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const eqFlag = process.argv.find((arg) => arg.startsWith('--port='));
  if (eqFlag) {
    const parsed = Number(eqFlag.split('=')[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  if (process.env.NODE_ENV !== 'production' && process.env.PORT === process.env.NGINX_PORT) {
    return Number(process.env.DEFAULT_APP_PORT) || 3000;
  }
  return Number(process.env.PORT) || 3000;
}

const PORT = resolvePort();
const aiProvider = createDefaultAiProvider();

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

interface AuthenticatedRequest extends Request {
  uid?: string;
}

const rateBuckets = new Map<string, number[]>();
const activeChatByUid = new Map<string, number>();
const activeMediaOpsByUid = new Map<string, number>();
const recentRequestIds = new Map<string, number>();
const REQUEST_ID_TTL_MS = 20_000;

function checkUserRateLimit(
  uid: string,
  bucket: string,
  maxRequests: number,
  windowMs: number
): boolean {
  const key = `${bucket}:${uid}`;
  const now = Date.now();
  const timestamps = (rateBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (timestamps.length >= maxRequests) {
    rateBuckets.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return true;
}

function registerUniqueRequestId(uid: string, requestId: unknown): boolean {
  if (typeof requestId !== 'string') return true;
  const cleanId = requestId.trim();
  if (!cleanId || cleanId.length > 128) return true;

  const now = Date.now();
  if (recentRequestIds.size > 500) {
    for (const [k, ts] of recentRequestIds.entries()) {
      if (now - ts > REQUEST_ID_TTL_MS) {
        recentRequestIds.delete(k);
      }
    }
  }

  const key = `${uid}:${cleanId}`;
  const prevTs = recentRequestIds.get(key);
  if (prevTs && now - prevTs < REQUEST_ID_TTL_MS) {
    return false;
  }
  recentRequestIds.set(key, now);
  return true;
}

function acquireConcurrencySlot(
  store: Map<string, number>,
  uid: string,
  maxConcurrent: number
): boolean {
  const current = store.get(uid) ?? 0;
  if (current >= maxConcurrent) {
    return false;
  }
  store.set(uid, current + 1);
  return true;
}

function releaseConcurrencySlot(store: Map<string, number>, uid: string): void {
  const current = store.get(uid) ?? 0;
  if (current <= 1) {
    store.delete(uid);
  } else {
    store.set(uid, current - 1);
  }
}

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول للمتابعة.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'تعذر التحقق من جلسة المستخدم. يرجى إعادة تسجيل الدخول.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.uid) {
      res.status(401).json({ error: 'جلسة المستخدم غير صالحة.' });
      return;
    }
    req.uid = decoded.uid;
    next();
  } catch (error) {
    console.error('Auth verification failed:', error);
    res.status(401).json({ error: 'انتهت صلاحية الجلسة. يرجى إعادة تسجيل الدخول.' });
  }
}

function sendWsJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '32mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'RAVEN-NOVA-AI',
      ready: aiProvider.isConfigured(),
    });
  });

  app.post('/api/chat', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.uid ?? 'unknown';
    const body = req.body as {
      messages?: unknown;
      reasoningMode?: ReasoningMode;
      useWebSearch?: boolean;
      personalization?: AiChatPersonalization;
      attachments?: unknown;
      requestId?: unknown;
    };

    const quota = consumeFairQuota(uid, body.useWebSearch ? 'search' : 'chat');
    if (!quota.allowed) {
      res.status(429).json({
        error: quota.reason || 'تشهد خدمة RAVEN ضغطاً مرتفعاً في الطلبات حالياً.',
        retryable: Boolean(quota.retryAfterSeconds),
      });
      return;
    }

    if (!registerUniqueRequestId(uid, body.requestId)) {
      const formatted = formatRavenPublicError(new Error('DUPLICATE_REQUEST'));
      res.status(formatted.status).json({ error: formatted.message, retryable: formatted.retryable });
      return;
    }

    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      res.status(400).json({ error: 'قائمة الرسائل مطلوبة.' });
      return;
    }

    const sanitizedMessages: AiChatMessageInput[] = [];
    for (const item of body.messages.slice(-50)) {
      if (
        !item ||
        typeof item !== 'object' ||
        (item.role !== 'user' && item.role !== 'assistant') ||
        typeof item.content !== 'string'
      ) {
        res.status(400).json({ error: 'صيغة الرسائل غير صالحة.' });
        return;
      }
      const trimmed = item.content.trim();
      if (!trimmed || trimmed.length > 64000) {
        res.status(400).json({ error: 'محتوى الرسالة فارغ أو يتجاوز الحد المسموح.' });
        return;
      }
      sanitizedMessages.push({ role: item.role, content: trimmed });
    }

    const latestMessage = sanitizedMessages[sanitizedMessages.length - 1];
    if (!latestMessage || latestMessage.role !== 'user') {
      res.status(400).json({ error: 'يجب أن تنتهي المحادثة برسالة من المستخدم.' });
      return;
    }

    if (!aiProvider.isConfigured()) {
      const formatted = formatRavenPublicError(new Error('MISSING_AI_KEY'));
      res.status(formatted.status).json({ error: formatted.message, retryable: formatted.retryable });
      return;
    }

    if (!acquireConcurrencySlot(activeChatByUid, uid, 1)) {
      const formatted = formatRavenPublicError(new Error('CONCURRENT_REQUEST_LIMIT'));
      res.status(formatted.status).json({ error: formatted.message, retryable: formatted.retryable });
      return;
    }

    let slotReleased = false;
    const releaseSlotOnce = () => {
      if (!slotReleased) {
        slotReleased = true;
        releaseConcurrencySlot(activeChatByUid, uid);
      }
    };

    let attachmentParts: Part[] = [];
    try {
      const processed = await processIncomingAttachments(body.attachments);
      attachmentParts = processed.parts;
    } catch (attachErr) {
      releaseSlotOnce();
      const formatted = formatRavenPublicError(attachErr);
      res.status(formatted.status).json({ error: formatted.message });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let clientClosed = false;
    res.on('close', () => {
      clientClosed = true;
      releaseSlotOnce();
    });

    try {
      const latestParts: Part[] = [
        ...attachmentParts,
        { text: latestMessage.content },
      ];

      const usage = await aiProvider.streamChat({
        history: sanitizedMessages.slice(0, -1),
        latestParts,
        reasoningMode: body.reasoningMode,
        useWebSearch: Boolean(body.useWebSearch),
        personalization: body.personalization,
        shouldAbort: () => clientClosed,
        onSources: (sources) => {
          if (!clientClosed && sources.length > 0) {
            res.write(`data: ${JSON.stringify({ sources })}\n\n`);
          }
        },
        onTextChunk: (text) => {
          if (!clientClosed) {
            res.write(`data: ${JSON.stringify({ text })}\n\n`);
          }
        },
      });

      if (usage) {
        console.info('[RAVEN-ADMIN-USAGE]', {
          uid,
          promptTokens: usage.promptTokens,
          outputTokens: usage.outputTokens,
          totalTokens: usage.totalTokens,
        });
      }

      if (!clientClosed) {
        res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
        res.end();
      }
    } catch (err) {
      console.error('RAVEN chat stream error:', err);
      if (!clientClosed) {
        const formatted = formatRavenPublicError(err);
        res.write(
          `data: ${JSON.stringify({ error: formatted.message, retryable: formatted.retryable })}\n\n`
        );
        res.end();
      }
    } finally {
      releaseSlotOnce();
    }
  });

  app.post('/api/title', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as { firstMessage?: unknown };
    if (typeof body.firstMessage !== 'string' || !body.firstMessage.trim()) {
      res.status(400).json({ error: 'الرسالة الأولى مطلوبة.' });
      return;
    }

    const prompt = body.firstMessage.trim().slice(0, 500);
    const fallbackTitle = prompt.length > 42 ? `${prompt.slice(0, 42)}...` : prompt;

    try {
      const cleanTitle = await aiProvider.generateTitle(prompt);
      res.json({ title: cleanTitle });
    } catch {
      res.json({ title: fallbackTitle });
    }
  });

  app.post('/api/tts', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.uid ?? 'unknown';
    if (!checkUserRateLimit(uid, 'tts', 24, 60_000)) {
      res.status(429).json({
        error: 'تشهد خدمة الصوت في RAVEN ضغطاً مرتفعاً حالياً. يرجى الانتظار قليلاً.',
      });
      return;
    }

    const body = req.body as { text?: unknown; tone?: unknown };
    if (typeof body.text !== 'string' || !body.text.trim()) {
      res.status(400).json({ error: 'النص المطلوب قراءته فارغ.' });
      return;
    }

    const cleanedText = body.text
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/[#*`>_~|[\]]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 3000);

    if (!cleanedText) {
      res.status(400).json({ error: 'لا يوجد نص قابل للقراءة الصوتية.' });
      return;
    }

    const tone: VoiceTone = isValidVoiceTone(body.tone) ? body.tone : 'calm';

    if (!acquireConcurrencySlot(activeMediaOpsByUid, uid, 2)) {
      const formatted = formatRavenPublicError(new Error('CONCURRENT_REQUEST_LIMIT'));
      res.status(formatted.status).json({ error: formatted.message });
      return;
    }

    try {
      const result = await aiProvider.synthesizeSpeech(cleanedText, tone);
      res.json(result);
    } catch (err) {
      console.error('RAVEN TTS error:', err);
      const formatted = formatRavenPublicError(err);
      res.status(formatted.status).json({ error: formatted.message });
    } finally {
      releaseConcurrencySlot(activeMediaOpsByUid, uid);
    }
  });

  app.post('/api/transcribe', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.uid ?? 'unknown';
    if (!checkUserRateLimit(uid, 'transcribe', 24, 60_000)) {
      res.status(429).json({
        error: 'تشهد خدمة التفريغ الصوتي في RAVEN ضغطاً مرتفعاً حالياً. يرجى الانتظار قليلاً.',
      });
      return;
    }

    const body = req.body as {
      audioBase64?: unknown;
      mimeType?: unknown;
      language?: unknown;
    };

    if (typeof body.audioBase64 !== 'string' || !body.audioBase64.trim()) {
      res.status(400).json({ error: 'المقطع الصوتي غير صالح أو فارغ.' });
      return;
    }

    const cleanAudio = body.audioBase64.includes(',')
      ? body.audioBase64.split(',')[1] ?? ''
      : body.audioBase64.trim();

    if (cleanAudio.length > 14 * 1024 * 1024) {
      res.status(400).json({ error: 'حجم المقطع الصوتي يتجاوز الحد المسموح.' });
      return;
    }

    const mimeType =
      typeof body.mimeType === 'string' && body.mimeType.startsWith('audio/')
        ? body.mimeType.split(';')[0]
        : 'audio/webm';

    if (!acquireConcurrencySlot(activeMediaOpsByUid, uid, 2)) {
      const formatted = formatRavenPublicError(new Error('CONCURRENT_REQUEST_LIMIT'));
      res.status(formatted.status).json({ error: formatted.message });
      return;
    }

    try {
      const text = await aiProvider.transcribeAudio(
        cleanAudio,
        mimeType,
        typeof body.language === 'string' ? body.language : undefined
      );
      res.json({ text });
    } catch (err) {
      console.error('RAVEN transcribe error:', err);
      const formatted = formatRavenPublicError(err);
      res.status(formatted.status).json({ error: formatted.message });
    } finally {
      releaseConcurrencySlot(activeMediaOpsByUid, uid);
    }
  });

  app.post('/api/documents/draft', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.uid ?? 'unknown';
    const quota = consumeFairQuota(uid, 'docs');
    if (!quota.allowed) {
      res.status(429).json({ error: quota.reason });
      return;
    }

    const body = req.body as {
      topic?: unknown;
      format?: unknown;
      details?: unknown;
      language?: unknown;
    };

    if (typeof body.topic !== 'string' || !body.topic.trim()) {
      res.status(400).json({ error: 'يرجى إدخال موضوع المستند المطلوب إنشاؤه.' });
      return;
    }

    const format =
      body.format === 'docx' ||
      body.format === 'pdf' ||
      body.format === 'xlsx' ||
      body.format === 'pptx' ||
      body.format === 'txt' ||
      body.format === 'md'
        ? body.format
        : 'docx';

    if (!aiProvider.isConfigured()) {
      const formatted = formatRavenPublicError(new Error('MISSING_AI_KEY'));
      res.status(formatted.status).json({ error: formatted.message });
      return;
    }

    try {
      const drafted = await aiProvider.draftDocument({
        topic: body.topic.trim().slice(0, 600),
        format,
        details: typeof body.details === 'string' ? body.details.trim().slice(0, 2000) : undefined,
        language: body.language === 'en' ? 'en' : 'ar',
      });
      res.json(drafted);
    } catch (err) {
      console.error('RAVEN document draft error:', err);
      const formatted = formatRavenPublicError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/documents/generate', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.uid ?? 'unknown';
    if (!checkUserRateLimit(uid, 'docgen', 30, 60_000)) {
      res.status(429).json({ error: 'طلبات تصدير الملفات كثيرة جداً حالياً. يرجى الانتظار قليلاً.' });
      return;
    }

    const body = req.body as {
      format?: unknown;
      title?: unknown;
      subtitle?: unknown;
      content?: unknown;
      sheets?: unknown;
      slides?: unknown;
    };

    const format: ExportDocFormat | null =
      body.format === 'docx' ||
      body.format === 'xlsx' ||
      body.format === 'pptx' ||
      body.format === 'txt' ||
      body.format === 'md'
        ? body.format
        : null;

    if (!format) {
      res.status(400).json({ error: 'صيغة الملف المطلوبة غير مدعومة.' });
      return;
    }

    if (typeof body.title !== 'string' || !body.title.trim()) {
      res.status(400).json({ error: 'عنوان الملف مطلوب.' });
      return;
    }

    try {
      const generated = await generateExportDocument({
        format,
        title: body.title.trim().slice(0, 160),
        subtitle: typeof body.subtitle === 'string' ? body.subtitle.trim().slice(0, 240) : undefined,
        content: typeof body.content === 'string' ? body.content.slice(0, 100000) : '',
        sheets: Array.isArray(body.sheets) ? (body.sheets as never) : undefined,
        slides: Array.isArray(body.slides) ? (body.slides as never) : undefined,
      });
      res.json(generated);
    } catch (err) {
      console.error('RAVEN document generation error:', err);
      res.status(500).json({ error: 'تعذر إنشاء الملف المطلوب. يرجى مراجعة البيانات والمحاولة مجدداً.' });
    }
  });

  app.post('/api/memory/extract', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.uid ?? 'unknown';
    const quota = consumeFairQuota(uid, 'chat');
    if (!quota.allowed) {
      res.status(429).json({ error: quota.reason });
      return;
    }

    const body = req.body as { messages?: unknown };
    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      res.status(400).json({ error: 'سجل الرسائل مطلوب لاستخلاص الذاكرة.' });
      return;
    }

    const sanitized: AiChatMessageInput[] = [];
    for (const item of body.messages.slice(-24)) {
      if (
        item &&
        typeof item === 'object' &&
        (item.role === 'user' || item.role === 'assistant') &&
        typeof item.content === 'string' &&
        item.content.trim()
      ) {
        sanitized.push({ role: item.role, content: item.content.trim().slice(0, 4000) });
      }
    }

    if (sanitized.length === 0) {
      res.status(400).json({ error: 'لا توجد رسائل صالحة للاستخلاص.' });
      return;
    }

    if (!aiProvider.isConfigured()) {
      const formatted = formatRavenPublicError(new Error('MISSING_AI_KEY'));
      res.status(formatted.status).json({ error: formatted.message });
      return;
    }

    try {
      const result = await aiProvider.extractMemoryAndSummary(sanitized);
      res.json(result);
    } catch (err) {
      console.error('RAVEN memory extract error:', err);
      const formatted = formatRavenPublicError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/data/parse', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.uid ?? 'unknown';
    if (!checkUserRateLimit(uid, 'dataparse', 20, 60_000)) {
      res.status(429).json({ error: 'طلبات تحليل الجداول كثيرة جداً حالياً. يرجى الانتظار قليلاً.' });
      return;
    }

    const body = req.body as {
      fileName?: unknown;
      base64Data?: unknown;
      sheetIndex?: unknown;
    };

    if (typeof body.fileName !== 'string' || typeof body.base64Data !== 'string' || !body.base64Data.trim()) {
      res.status(400).json({ error: 'ملف البيانات مطلوب.' });
      return;
    }

    const ext = body.fileName.toLowerCase().split('.').pop() ?? '';
    const cleanBase64 = body.base64Data.includes(',')
      ? body.base64Data.split(',')[1] ?? ''
      : body.base64Data.trim();

    if (cleanBase64.length > 16 * 1024 * 1024) {
      res.status(400).json({ error: 'حجم ملف البيانات يتجاوز الحد المسموح (12 ميجابايت).' });
      return;
    }

    try {
      const buffer = Buffer.from(cleanBase64, 'base64');

      if (ext === 'csv' || ext === 'tsv') {
        const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
        const delimiter = ext === 'tsv' ? '\t' : ',';
        const rawLines = text
          .split(/\r?\n/)
          .map((l) => l.trimEnd())
          .filter(Boolean)
          .slice(0, 1500);

        const parseLine = (line: string): string[] => {
          const cells: string[] = [];
          let current = '';
          let inQuotes = false;
          for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '"') {
              if (inQuotes && line[i + 1] === '"') {
                current += '"';
                i++;
              } else {
                inQuotes = !inQuotes;
              }
            } else if (ch === delimiter && !inQuotes) {
              cells.push(current.trim());
              current = '';
            } else {
              current += ch;
            }
          }
          cells.push(current.trim());
          return cells;
        };

        const parsed = rawLines.map(parseLine);
        const headers = (parsed[0] ?? []).slice(0, 40).map((h, i) => h || `عمود_${i + 1}`);
        const rows = parsed.slice(1).map((r) => headers.map((_, idx) => r[idx] ?? ''));
        res.json({
          sheetNames: [body.fileName],
          activeSheet: body.fileName,
          headers,
          rows,
        });
        return;
      }

      if (ext === 'xlsx' || ext === 'xls') {
        const ExcelJS = (await import('exceljs')).default;
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
        const sheetNames = workbook.worksheets.map((ws) => ws.name);
        if (sheetNames.length === 0) {
          res.status(400).json({ error: 'ملف Excel لا يحتوي على أي أوراق عمل.' });
          return;
        }
        const idx =
          typeof body.sheetIndex === 'number' &&
          body.sheetIndex >= 0 &&
          body.sheetIndex < workbook.worksheets.length
            ? body.sheetIndex
            : 0;
        const sheet = workbook.worksheets[idx];
        const allRows: string[][] = [];
        sheet.eachRow({ includeEmpty: false }, (row) => {
          if (allRows.length >= 1500) return;
          const values = Array.isArray(row.values) ? row.values.slice(1, 41) : [];
          const normalized = values.map((v) => {
            if (v === null || v === undefined) return '';
            if (typeof v === 'object' && 'result' in v) {
              return String((v as { result: unknown }).result ?? '');
            }
            if (typeof v === 'object' && 'text' in v) {
              return String((v as { text: unknown }).text ?? '');
            }
            return String(v);
          });
          if (normalized.some((c) => c.trim() !== '')) {
            allRows.push(normalized);
          }
        });

        const headers = (allRows[0] ?? []).map((h, i) => h.trim() || `عمود_${i + 1}`);
        const rows = allRows.slice(1).map((r) => headers.map((_, colIdx) => r[colIdx] ?? ''));
        res.json({
          sheetNames,
          activeSheet: sheet.name,
          headers,
          rows,
        });
        return;
      }

      res.status(400).json({ error: 'صيغة غير مدعومة في مختبر البيانات. يرجى رفع CSV أو XLSX.' });
    } catch (err) {
      console.error('RAVEN data parse error:', err);
      res.status(500).json({ error: 'تعذر قراءة وتحليل ملف البيانات. تأكد من سلامة الملف وصيغته.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    const urlPath = request.url?.split('?')[0] ?? '';
    if (urlPath === '/api/voice-live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (ws: WebSocket) => {
    let liveSession: LiveVoiceSessionHandle | null = null;
    let authenticatedUid: string | null = null;
    let isClosing = false;

    const authTimeout = setTimeout(() => {
      if (!authenticatedUid && !isClosing) {
        sendWsJson(ws, {
          type: 'error',
          message: 'انتهت مهلة بدء الجلسة الصوتية. يرجى المحاولة مرة أخرى.',
        });
        ws.close();
      }
    }, 10_000);

    const cleanup = () => {
      isClosing = true;
      clearTimeout(authTimeout);
      if (liveSession) {
        liveSession.close();
        liveSession = null;
      }
    };

    ws.on('message', async (rawData) => {
      if (isClosing) return;

      let parsed: {
        type?: string;
        token?: string;
        tone?: VoiceTone;
        data?: string;
      };
      try {
        parsed = JSON.parse(rawData.toString()) as typeof parsed;
      } catch {
        return;
      }

      if (parsed.type === 'start') {
        if (authenticatedUid) return;
        const token = typeof parsed.token === 'string' ? parsed.token.trim() : '';
        if (!token) {
          sendWsJson(ws, { type: 'error', message: 'يرجى تسجيل الدخول لاستخدام المحادثة الصوتية.' });
          ws.close();
          return;
        }

        try {
          const decoded = await adminAuth.verifyIdToken(token);
          if (!decoded.uid) {
            sendWsJson(ws, { type: 'error', message: 'جلسة المستخدم غير صالحة.' });
            ws.close();
            return;
          }
          authenticatedUid = decoded.uid;
          clearTimeout(authTimeout);
        } catch {
          sendWsJson(ws, { type: 'error', message: 'انتهت صلاحية الجلسة. يرجى إعادة تسجيل الدخول.' });
          ws.close();
          return;
        }

        if (!aiProvider.isConfigured()) {
          const formatted = formatRavenPublicError(new Error('MISSING_AI_KEY'));
          sendWsJson(ws, { type: 'error', message: formatted.message });
          ws.close();
          return;
        }

        const tone: VoiceTone = isValidVoiceTone(parsed.tone) ? parsed.tone : 'friendly';

        let readySent = false;
        const emitReadyOnce = () => {
          if (!readySent && !isClosing && ws.readyState === ws.OPEN) {
            readySent = true;
            sendWsJson(ws, { type: 'ready' });
          }
        };

        try {
          const openedSession = await aiProvider.openLiveVoiceSession(tone, {
            onOpen: emitReadyOnce,
            onAudioChunk: (audio) => {
              sendWsJson(ws, { type: 'audio', data: audio });
            },
            onInputTranscript: (text) => {
              sendWsJson(ws, { type: 'inputTranscript', text });
            },
            onOutputTranscript: (text) => {
              sendWsJson(ws, { type: 'outputTranscript', text });
            },
            onInterrupted: () => {
              sendWsJson(ws, { type: 'interrupted' });
            },
            onTurnComplete: () => {
              sendWsJson(ws, { type: 'turnComplete' });
            },
            onError: (message) => {
              sendWsJson(ws, { type: 'error', message });
            },
            onClose: () => {
              sendWsJson(ws, { type: 'closed' });
              if (ws.readyState === ws.OPEN) {
                ws.close();
              }
            },
          });
          if (isClosing || ws.readyState !== ws.OPEN) {
            openedSession.close();
            return;
          }
          liveSession = openedSession;
          emitReadyOnce();
        } catch (err) {
          console.error('Failed to open live voice session:', err);
          const formatted = formatRavenPublicError(err);
          sendWsJson(ws, { type: 'error', message: formatted.message });
          if (ws.readyState === ws.OPEN) {
            ws.close();
          }
        }
        return;
      }

      if (parsed.type === 'audio' && liveSession && typeof parsed.data === 'string') {
        liveSession.sendAudioChunk(parsed.data);
        return;
      }

      if (parsed.type === 'stop') {
        cleanup();
        ws.close();
      }
    });

    ws.on('close', cleanup);
    ws.on('error', cleanup);
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`RAVEN | NOVA AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
