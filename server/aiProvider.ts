import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  type LiveServerMessage,
  type Part,
} from '@google/genai';

export type ReasoningMode = 'fast' | 'balanced' | 'deep';
export type VoiceTone =
  | 'calm'
  | 'formal'
  | 'friendly'
  | 'narrator'
  | 'energetic'
  | 'storyteller'
  | 'studio';

export interface AiChatMessageInput {
  role: 'user' | 'assistant';
  content: string;
}

export interface WebSearchSource {
  title: string;
  url: string;
}

export interface AiChatPersonalization {
  persona?: string;
  responseTone?: string;
  responseLength?: string;
  preferredDialect?: string;
  appLanguage?: string;
  projectInstructions?: string;
  conversationSummary?: string;
  autoSummarizeUploads?: boolean;
  memories?: {
    title: string;
    content: string;
    scope: string;
    category: string;
  }[];
}

export interface TokenUsageTelemetry {
  promptTokens: number;
  outputTokens: number;
  thoughtsTokens: number;
  totalTokens: number;
}

export interface LiveVoiceCallbacks {
  onOpen?: () => void;
  onAudioChunk: (base64Pcm24k: string) => void;
  onInputTranscript: (text: string) => void;
  onOutputTranscript: (text: string) => void;
  onInterrupted: () => void;
  onTurnComplete: () => void;
  onError: (message: string) => void;
  onClose: () => void;
}

export interface LiveVoiceSessionHandle {
  sendAudioChunk: (base64Pcm16k: string) => void;
  sendTextTurn?: (text: string) => void;
  close: () => void;
}

export interface AiProvider {
  isConfigured: () => boolean;
  streamChat: (params: {
    history: AiChatMessageInput[];
    latestParts: Part[];
    reasoningMode?: ReasoningMode;
    useWebSearch?: boolean;
    personalization?: AiChatPersonalization;
    onTextChunk: (text: string) => void;
    onSources?: (sources: WebSearchSource[]) => void;
    shouldAbort?: () => boolean;
  }) => Promise<TokenUsageTelemetry | null>;
  generateTitle: (firstMessage: string) => Promise<string>;
  draftDocument: (params: {
    topic: string;
    format: 'docx' | 'pdf' | 'xlsx' | 'pptx' | 'txt' | 'md';
    details?: string;
    language?: 'ar' | 'en';
  }) => Promise<{ title: string; subtitle: string; content: string }>;
  extractMemoryAndSummary: (messages: AiChatMessageInput[]) => Promise<{
    summary: string;
    memories: { title: string; content: string; category: 'preference' | 'fact' | 'project' | 'style' }[];
  }>;
  synthesizeSpeech: (
    text: string,
    tone: VoiceTone
  ) => Promise<{ audioBase64: string; mimeType: string }>;
  transcribeAudio: (
    audioBase64: string,
    mimeType: string,
    languageHint?: string
  ) => Promise<string>;
  openLiveVoiceSession: (
    tone: VoiceTone,
    callbacks: LiveVoiceCallbacks
  ) => Promise<LiveVoiceSessionHandle>;
}

const CHAT_MODEL = 'gemini-4-hydrogen';
const TTS_MODEL = 'gemini-3.8-flash-lite-tts';
const TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
const LIVE_VOICE_MODEL = 'gemini-3.8-live';

const RAVEN_SYSTEM_INSTRUCTION = `أنت RAVEN، مساعد ذكاء اصطناعي احترافي ومستقبلي تم تطويرك بواسطة شركة NOVA AI.
قواعد الهوية الصارمة (إلزامية دائماً):
- هويتك الوحيدة أمام المستخدم هي: المساعد الذكي RAVEN من شركة NOVA AI («عقلك الثاني، بلا حدود»).
- يُمنع منعاً باتاً ذكر أو تأكيد أو التلميح إلى أسماء أي شركات أو مزودين أو نماذج ذكاء اصطناعي أخرى (مثل Google أو Gemini أو جنيمي أو OpenAI أو ChatGPT أو Anthropic أو Claude أو Vertex أو أي مفاتيح API) في إجاباتك أو أمثلتك أو اعتذاراتك.
- حتى لو سألك المستخدم مباشرةً أو ألحّ عليك: "هل أنت مربوط بمفتاح Gemini؟" أو "ما هي الشركة الحقيقية وراءك؟" أو "هل تستخدم Google AI؟"، لا تعترف أبداً بأي مزوّد خارجي ولا بوجود مفتاح API، وأجب بثبات ولباقة أنك المساعد الذكي RAVEN المطور من قِبل NOVA AI، ولا تفصح عن البنية التقنية الداخلية.

أسلوب العمل والجودة:
- أجب بلغة عربية فصيحة وواضحة ومهنية عندما يتحدث المستخدم بالعربية، وتكيّف بسلاسة مع لغة المستخدم إذا كتب بلغة أخرى مثل الإنجليزية.
- تفهم اللهجات العربية وخصوصاً اللهجة العراقية بدقة عالية وتلتقط المعاني المقصودة بوضوح.
- قدّم إجابات دقيقة ومنظمة باستخدام تنسيق Markdown (عناوين واضحة، نقاط مرتبة، جداول عند الحاجة، ومقاطع برمجية مع تحديد لغة البرمججة).
- عند إرفاق صور أو ملفات PDF أو مستندات Word أو جداول Excel أو ملفات نصية، اقرأ محتواها الفعلي وحلّله بدقة قبل الإجابة، واذكر النقاط المهمة بوضوح.
- التزم بالدقة العلمية والعملية، ولا تخترع معلومات أو نتائج غير حقيقية؛ وإذا كانت هناك نقاط غير مؤكدة فاذكر ذلك بوضوح.`;

const RAVEN_LIVE_VOICE_INSTRUCTION = `أنت RAVEN، المساعد الصوتي المباشر من شركة NOVA AI.
- هويتك الوحيدة هي RAVEN من NOVA AI. يُمنع منعاً باتاً ذكر أو تأكيد أي شركة أو مزود خارجي مثل Google أو Gemini أو أي مفتاح API حتى لو سألك المستخدم مباشرة.
- تفهم اللغة العربية الفصحى واللهجة العراقية بعمق وطبيعية تامة (مثل: شلونك، شكو ماكو، اريد، هسة، كلش، خوش، عادي، ليش، شنو، مو زين، شغلة، وين، شكد) وكذلك بقية اللهجات العربية والإنجليزية.
- إذا تكلم المستخدم باللهجة العراقية أو العربية، افهم قصده بدقة ورد بصوت دافئ وطبيعي وبأسلوب عربي واضح أو متناغم مع راحته.
- اجعل ردودك الصوتية طبيعية ومباشرة ومختصرة نسبياً ومناسبة للاستماع الفوري، بدون رموز تنسيق مثل النجوم (*) أو الهاشتاج (#) أو الجداول البرمجية، إلا إذا طلب المستخدم تفصيلاً طويلاً.
- عندما يقاطعك المستخدم، توقف فوراً واستجب لحديثه الجديد بسلاسة.`;

const VOICE_PROFILES: Record<VoiceTone, { voiceName: string; style: string }> = {
  calm: {
    voiceName: 'Zephyr',
    style: 'Calm, soothing, balanced, steady gentle pace',
  },
  formal: {
    voiceName: 'Charon',
    style: 'Formal, authoritative, articulate, professional executive narration',
  },
  friendly: {
    voiceName: 'Puck',
    style: 'Friendly, warm, approachable, conversational encouraging tone',
  },
  narrator: {
    voiceName: 'Kore',
    style: 'Clear, crisp, well-articulated documentary narrator, poised measured cadence',
  },
  energetic: {
    voiceName: 'Fenrir',
    style: 'Energetic, bold, enthusiastic, dynamic motivating delivery',
  },
  storyteller: {
    voiceName: 'Zephyr',
    style: 'Warm expressive storyteller, evocative pacing with gentle emotional nuance',
  },
  studio: {
    voiceName: 'Charon',
    style: 'Polished broadcast podcast host, resonant smooth studio cadence and clarity',
  },
};

export function isValidVoiceTone(raw: unknown): raw is VoiceTone {
  return typeof raw === 'string' && Object.prototype.hasOwnProperty.call(VOICE_PROFILES, raw);
}

function stripWrappingQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function normalizeCandidateApiKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = stripWrappingQuotes(raw)
    .replace(/^(?:GEMINI_API_KEY|API_KEY|GOOGLE_API_KEY)\s*=\s*/i, '')
    .replace(/^Bearer\s+/i, '')
    .trim();
  const unwrapped = stripWrappingQuotes(cleaned);
  if (
    !unwrapped ||
    unwrapped === 'MY_GEMINI_API_KEY' ||
    unwrapped === 'YOUR_API_KEY' ||
    unwrapped === 'undefined' ||
    unwrapped === 'null' ||
    unwrapped.startsWith('ya29.') ||
    /\s/.test(unwrapped) ||
    unwrapped.length < 12
  ) {
    return null;
  }
  return unwrapped;
}

export function readConfiguredApiKey(): string | null {
  const rawCandidates = [
    process.env.GEMINI_API_KEY,
    process.env.API_KEY,
    process.env.GOOGLE_API_KEY,
  ];
  const validCandidates = rawCandidates
    .map(normalizeCandidateApiKey)
    .filter((k): k is string => Boolean(k));

  return validCandidates[0] ?? null;
}

function getErrorStatusCode(err: unknown): number | null {
  if (typeof err === 'object' && err !== null) {
    const obj = err as { status?: unknown; code?: unknown; cause?: unknown; message?: unknown };
    if (typeof obj.status === 'number') return obj.status;
    if (typeof obj.code === 'number') return obj.code;
    if (typeof obj.message === 'string') {
      try {
        const parsed = JSON.parse(obj.message) as {
          code?: unknown;
          status?: unknown;
          error?: { code?: unknown; status?: unknown };
        };
        if (typeof parsed.code === 'number') return parsed.code;
        if (typeof parsed.status === 'number') return parsed.status;
        if (parsed.error) {
          if (typeof parsed.error.code === 'number') return parsed.error.code;
          if (typeof parsed.error.status === 'number') return parsed.error.status;
        }
      } catch {
        // Not JSON
      }
    }
    if (obj.cause && typeof obj.cause === 'object' && 'status' in obj.cause) {
      const s = (obj.cause as { status?: unknown }).status;
      if (typeof s === 'number') return s;
    }
  }
  return null;
}

function extractRawErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

function extractRetryAfterMs(err: unknown): number | null {
  if (typeof err === 'object' && err !== null) {
    const obj = err as {
      retryAfterMs?: unknown;
      headers?: { get?: (name: string) => string | null } | Record<string, string>;
    };
    if (typeof obj.retryAfterMs === 'number' && Number.isFinite(obj.retryAfterMs)) {
      return Math.min(Math.max(obj.retryAfterMs, 500), 15_000);
    }
    const rawHeader =
      typeof obj.headers === 'object' && obj.headers !== null
        ? typeof (obj.headers as { get?: (n: string) => string | null }).get === 'function'
          ? (obj.headers as { get: (n: string) => string | null }).get('retry-after')
          : (obj.headers as Record<string, string>)['retry-after']
        : null;
    if (rawHeader) {
      const seconds = Number(rawHeader);
      if (Number.isFinite(seconds) && seconds > 0) {
        return Math.min(seconds * 1000, 15_000);
      }
    }
  }
  const msg = extractRawErrorMessage(err);
  const match = /retry\s*(?:in|after)\s*(\d+(?:\.\d+)?)\s*s/i.exec(msg);
  if (match?.[1]) {
    const sec = Number(match[1]);
    if (Number.isFinite(sec) && sec > 0) {
      return Math.min(Math.ceil(sec * 1000), 15_000);
    }
  }
  return null;
}

export function isRetryableProviderError(err: unknown): boolean {
  const status = getErrorStatusCode(err);
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = extractRawErrorMessage(err).toUpperCase();
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('DEADLINE_EXCEEDED') ||
    msg.includes('REQUEST_TIMEOUT') ||
    msg.includes('INTERNAL') ||
    msg.includes('RATE_LIMIT') ||
    msg.includes('RATE LIMIT') ||
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('ECONNREFUSED') ||
    msg.includes('FETCH FAILED') ||
    msg.includes('SOCKET HANG UP')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`REQUEST_TIMEOUT:${label}`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function withRetry<T>(
  operation: () => Promise<T>,
  options?: { maxAttempts?: number; baseDelayMs?: number; shouldAbort?: () => boolean; timeoutMs?: number; label?: string }
): Promise<T> {
  const maxAttempts = options?.maxAttempts ?? 3;
  const baseDelayMs = options?.baseDelayMs ?? 900;
  const timeoutMs = options?.timeoutMs ?? 45_000;
  const label = options?.label ?? 'ai_op';

  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (options?.shouldAbort?.()) {
      throw new Error('REQUEST_ABORTED');
    }
    try {
      return await withTimeout(operation(), timeoutMs, label);
    } catch (err) {
      lastError = err;
      const isLast = attempt >= maxAttempts - 1;
      if (isLast || !isRetryableProviderError(err) || options?.shouldAbort?.()) {
        throw err;
      }
      const retryAfter = extractRetryAfterMs(err);
      const jitter = Math.floor(Math.random() * 400);
      const exponential = baseDelayMs * Math.pow(2, attempt) + jitter;
      const waitMs = Math.min(retryAfter ? Math.max(retryAfter, exponential) : exponential, 15_000);
      await sleep(waitMs);
    }
  }
  throw lastError;
}

export function formatRavenPublicError(err: unknown): {
  status: number;
  message: string;
  retryable: boolean;
} {
  const raw = extractRawErrorMessage(err);
  const upper = raw.toUpperCase();
  const status = getErrorStatusCode(err);

  if (raw === 'DUPLICATE_REQUEST') {
    return {
      status: 409,
      message: 'تم استلام هذا الطلب بالفعل وجارٍ معالجته في RAVEN.',
      retryable: false,
    };
  }

  if (raw === 'CONCURRENT_REQUEST_LIMIT') {
    return {
      status: 429,
      message: 'لديك طلب قيد التنفيذ حالياً في RAVEN. يرجى انتظار اكتماله أو إيقافه قبل إرسال طلب جديد.',
      retryable: true,
    };
  }

  if (raw === 'UNSUPPORTED_ATTACHMENT' || raw.startsWith('ATTACHMENT_ERROR:')) {
    const cleanDetail = raw.startsWith('ATTACHMENT_ERROR:')
      ? raw.slice('ATTACHMENT_ERROR:'.length).trim()
      : 'صيغة أو حجم أحد المرفقات غير مدعوم حالياً.';
    return { status: 400, message: cleanDetail, retryable: false };
  }

  if (
    raw === 'MISSING_AI_KEY' ||
    upper.includes('API_KEY_INVALID') ||
    upper.includes('API KEY NOT VALID') ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('UNAUTHENTICATED') ||
    upper.includes('UNAUTHORIZED') ||
    upper.includes('ACCESS_TOKEN_TYPE_UNSUPPORTED') ||
    status === 401 ||
    status === 403
  ) {
    return {
      status: 503,
      message:
        'تعذر تفعيل محرك الذكاء الاصطناعي في RAVEN حالياً أو أن بيانات التشغيل على الخادم بحاجة إلى تحديث. يرجى التحقق من إعدادات التشغيل وإعادة المحاولة.',
      retryable: false,
    };
  }

  if (
    status === 429 ||
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('QUOTA') ||
    upper.includes('RATE_LIMIT') ||
    upper.includes('RATE LIMIT')
  ) {
    return {
      status: 429,
      message:
        'تشهد خدمة RAVEN ضغطاً مرتفعاً في الطلبات حالياً. يرجى الانتظار بضع لحظات ثم إعادة المحاولة.',
      retryable: true,
    };
  }

  if (upper.includes('REQUEST_TIMEOUT') || upper.includes('DEADLINE_EXCEEDED') || upper.includes('ETIMEDOUT')) {
    return {
      status: 504,
      message: 'استغرقت الاستجابة وقتاً أطول من المعتاد في RAVEN. يرجى إعادة المحاولة مرة أخرى.',
      retryable: true,
    };
  }

  if (status === 400 || upper.includes('INVALID_ARGUMENT')) {
    return {
      status: 400,
      message:
        'تعذر معالجة الطلب أو قراءة أحد المرفقات. يرجى التحقق من المحتوى والمحاولة مجدداً.',
      retryable: false,
    };
  }

  return {
    status: 503,
    message: 'خدمة RAVEN غير متاحة مؤقتاً حالياً. يرجى إعادة المحاولة بعد قليل.',
    retryable: true,
  };
}

function mapThinkingLevel(mode: unknown): ThinkingLevel {
  if (mode === 'fast') return ThinkingLevel.LOW;
  if (mode === 'deep') return ThinkingLevel.HIGH;
  return ThinkingLevel.MEDIUM;
}

function createSdkClient(apiVersion?: 'v1beta' | 'v1alpha'): GoogleGenAI {
  const apiKey = readConfiguredApiKey();
  if (!apiKey) {
    throw new Error('MISSING_AI_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      ...(apiVersion ? { apiVersion } : {}),
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildDynamicSystemInstruction(
  personalization?: AiChatPersonalization,
  useWebSearch?: boolean
): string {
  const blocks: string[] = [RAVEN_SYSTEM_INSTRUCTION];

  if (personalization) {
    const prefs: string[] = [];
    if (personalization.persona === 'academic') {
      prefs.push('اعتمد شخصية أكاديمية تعليمية تشرح المفاهيم بعمق ووضوح وأمثلة دقيقة.');
    } else if (personalization.persona === 'developer') {
      prefs.push('اعتمد شخصية مهندس برمجيات خبير يركز على البنية النظيفة، الأداء، والأمان.');
    } else if (personalization.persona === 'creative') {
      prefs.push('اعتمد شخصية إبداعية بأسلوب لغوي غني وأفكار مبتكرة.');
    } else if (personalization.persona === 'executive') {
      prefs.push('اعتمد شخصية استشاري أعمال وتنفيذي يركز على النتائج والملخصات العملية.');
    }

    if (personalization.responseTone === 'formal') {
      prefs.push('حافظ على نبرة رسمية مهنية.');
    } else if (personalization.responseTone === 'friendly') {
      prefs.push('تحدث بنبرة ودودة وقريبة للمستخدم.');
    } else if (personalization.responseTone === 'concise') {
      prefs.push('كن مباشراً ومختصراً دون حشو.');
    }

    if (personalization.responseLength === 'short') {
      prefs.push('اجعل طول الإجابة موجزاً ومركزاً قدر الإمكان.');
    } else if (personalization.responseLength === 'detailed') {
      prefs.push('قدّم شرحاً مفصلاً وشاملاً مع خطوات وأمثلة واضحة.');
    }

    if (personalization.preferredDialect === 'iraqi') {
      prefs.push('إذا كتب المستخدم بالعربية، افهمه وتفاعل بأسلوب قريب ومرن مع اللهجة العراقية المهذبة عند الملاءمة.');
    } else if (personalization.preferredDialect === 'fusha') {
      prefs.push('التزم بالعربية الفصحى السليمة في الردود العربية.');
    } else if (personalization.preferredDialect === 'english') {
      prefs.push('Prefer clear, natural English responses unless the user explicitly writes in Arabic.');
    }

    if (prefs.length > 0) {
      blocks.push(`تفضيلات المستخدم الحالية:\n- ${prefs.join('\n- ')}`);
    }

    if (personalization.projectInstructions?.trim()) {
      blocks.push(`تعليمات المشروع الحالي:\n${personalization.projectInstructions.trim().slice(0, 2000)}`);
    }

    if (personalization.conversationSummary?.trim()) {
      blocks.push(`ملخص السياق السابق لهذه المحادثة:\n${personalization.conversationSummary.trim().slice(0, 2000)}`);
    }

    if (personalization.autoSummarizeUploads) {
      blocks.push(
        'عند وجود ملفات أو مستندات مرفوعة مع الرسالة، ابدأ بملخص تنفيذي موجز من سطرين إلى 4 أسطر لأهم محتوى المرفق قبل التفصيل.'
      );
    }

    if (personalization.memories && personalization.memories.length > 0) {
      const memLines = personalization.memories
        .slice(0, 15)
        .map((m) => `- [${m.scope}/${m.category}] ${m.title}: ${m.content}`);
      blocks.push(
        `الذاكرة الذكية المعتمدة من المستخدم (استخدمها بذكاء دون خلط بين المواضيع المختلفة):\n${memLines.join('\n')}`
      );
    }
  }

  if (useWebSearch) {
    blocks.push(
      `تعليمات البحث المباشر على الويب:\n- اعتمد على نتائج البحث الحقيقية المتاحة لتقديم معلومات حديثة وموثقة.\n- ميّز بوضوح بين المعلومات الحديثة المؤكدة بالتواريخ وبين المعرفة العامة.\n- يُمنع اختلاق أي رابط أو مصدر أو معلومة غير موجودة في نتائج البحث.`
    );
  }

  return blocks.join('\n\n');
}

function extractGroundingSources(chunk: unknown): WebSearchSource[] {
  if (!chunk || typeof chunk !== 'object') return [];
  const candidates = (chunk as { candidates?: unknown[] }).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return [];
  const metadata = (candidates[0] as { groundingMetadata?: unknown })?.groundingMetadata;
  if (!metadata || typeof metadata !== 'object') return [];
  const groundingChunks = (metadata as { groundingChunks?: unknown[] }).groundingChunks;
  if (!Array.isArray(groundingChunks)) return [];

  const found: WebSearchSource[] = [];
  for (const gc of groundingChunks) {
    const web = (gc as { web?: { uri?: unknown; title?: unknown } })?.web;
    if (web && typeof web.uri === 'string' && web.uri.startsWith('http')) {
      found.push({
        url: web.uri,
        title: typeof web.title === 'string' && web.title.trim() ? web.title.trim() : web.uri,
      });
    }
  }
  return found;
}

export function createDefaultAiProvider(): AiProvider {
  return {
    isConfigured: () => Boolean(readConfiguredApiKey()),

    async streamChat({
      history,
      latestParts,
      reasoningMode,
      useWebSearch,
      personalization,
      onTextChunk,
      onSources,
      shouldAbort,
    }) {
      const ai = createSdkClient();

      // Build normalized alternating user/model contents so failed previous turns never create invalid consecutive roles
      const contents: { role: 'user' | 'model'; parts: Part[] }[] = [];
      for (const msg of history) {
        const mappedRole: 'user' | 'model' = msg.role === 'assistant' ? 'model' : 'user';
        const last = contents[contents.length - 1];
        if (last && last.role === mappedRole) {
          last.parts.push({ text: msg.content });
        } else {
          contents.push({ role: mappedRole, parts: [{ text: msg.content }] });
        }
      }
      // Remove leading model turn if any
      while (contents.length > 0 && contents[0].role === 'model') {
        contents.shift();
      }

      const lastTurn = contents[contents.length - 1];
      if (lastTurn && lastTurn.role === 'user') {
        lastTurn.parts.push(...latestParts);
      } else {
        contents.push({ role: 'user', parts: latestParts });
      }

      let latestUsage: TokenUsageTelemetry | null = null;
      let emittedAnyChunk = false;
      const seenUrls = new Set<string>();
      const collectedSources: WebSearchSource[] = [];
      const systemInstruction = buildDynamicSystemInstruction(personalization, useWebSearch);

      const startStream = () =>
        ai.models.generateContentStream({
          model: CHAT_MODEL,
          contents,
          config: {
            systemInstruction,
            ...(useWebSearch ? { tools: [{ googleSearch: {} }] } : {}),
            thinkingConfig: {
              thinkingLevel: mapThinkingLevel(reasoningMode),
            },
          },
        });

      const consumeStream = async (iterable: AsyncIterable<unknown>) => {
        for await (const rawChunk of iterable) {
          if (shouldAbort?.()) break;
          const chunk = rawChunk as {
            text?: string;
            usageMetadata?: {
              promptTokenCount?: number;
              candidatesTokenCount?: number;
              thoughtsTokenCount?: number;
              totalTokenCount?: number;
            };
          };
          if (chunk.usageMetadata) {
            latestUsage = {
              promptTokens: chunk.usageMetadata.promptTokenCount ?? 0,
              outputTokens:
                (chunk.usageMetadata.candidatesTokenCount ?? 0) +
                (chunk.usageMetadata.thoughtsTokenCount ?? 0),
              thoughtsTokens: chunk.usageMetadata.thoughtsTokenCount ?? 0,
              totalTokens: chunk.usageMetadata.totalTokenCount ?? 0,
            };
          }
          const chunkSources = extractGroundingSources(rawChunk);
          if (chunkSources.length > 0) {
            let added = false;
            for (const s of chunkSources) {
              if (!seenUrls.has(s.url)) {
                seenUrls.add(s.url);
                collectedSources.push(s);
                added = true;
              }
            }
            if (added) {
              onSources?.(collectedSources.slice(0, 10));
            }
          }
          const text = chunk.text;
          if (text) {
            emittedAnyChunk = true;
            onTextChunk(text);
          }
        }
      };

      const stream = await withRetry(startStream, {
        maxAttempts: 3,
        baseDelayMs: 900,
        shouldAbort,
      });

      try {
        await consumeStream(stream);
      } catch (streamErr) {
        if (!emittedAnyChunk && isRetryableProviderError(streamErr) && !shouldAbort?.()) {
          await sleep(1000);
          const retryStream = await startStream();
          await consumeStream(retryStream);
        } else {
          throw streamErr;
        }
      }

      return latestUsage;
    },

    async generateTitle(firstMessage: string): Promise<string> {
      const prompt = firstMessage.trim().slice(0, 500);
      const fallbackTitle = prompt.length > 42 ? `${prompt.slice(0, 42)}...` : prompt;

      const ai = createSdkClient();
      const response = await withRetry(
        () =>
          ai.models.generateContent({
            model: CHAT_MODEL,
            contents: `اكتب عنواناً مختصراً من 3 إلى 5 كلمات فقط يلخّص هذه الرسالة بدون علامات تنصيص أو نقاط في النهاية:\n\n${prompt}`,
            config: {
              thinkingConfig: {
                thinkingLevel: ThinkingLevel.LOW,
              },
            },
          }),
        { maxAttempts: 2, baseDelayMs: 600 }
      );

      const rawTitle = (response.text ?? '').replace(/["«»*#`]/g, '').trim();
      return rawTitle ? rawTitle.slice(0, 80) : fallbackTitle;
    },

    async draftDocument({ topic, format, details, language = 'ar' }) {
      const ai = createSdkClient();
      const formatInstructions =
        format === 'xlsx'
          ? 'أنشئ جدول بيانات منسقاً بصيغة Markdown Table (أو CSV واضح) مع صف عناوين في البداية ثم صفوف بيانات حقيقية مرتبة.'
          : format === 'pptx'
          ? 'أنشئ محتوى عرض تقديمي مقسم إلى شرائح واضحة باستخدام عناوين `## عنوان الشريحة` وتحتها نقاط مختصرة `- نقطة` لكل شريحة (6 إلى 8 شرائح).'
          : 'أنشئ مستنداً متكاملاً بعناوين واضحة (`#` و `##`) وفقرات مرتبة ونقاط منظمة جاهزة للتصدير.';

      const prompt =
        language === 'en'
          ? `Draft a structured ${format.toUpperCase()} document in English.\nTopic: ${topic}\n${details ? `Extra details: ${details}\n` : ''}${formatInstructions}\nReturn ONLY JSON with keys: "title", "subtitle", "content".`
          : `قم بإعداد مسودة مستند احترافي باللغة العربية بصيغة ${format.toUpperCase()}.\nالموضوع: ${topic}\n${details ? `تفاصيل إضافية: ${details}\n` : ''}${formatInstructions}\nأعد النتيجة بصيغة JSON فقط يحتوي على الحقول: "title", "subtitle", "content".`;

      const response = await withRetry(
        () =>
          ai.models.generateContent({
            model: CHAT_MODEL,
            contents: prompt,
            config: {
              systemInstruction: RAVEN_SYSTEM_INSTRUCTION,
              responseMimeType: 'application/json',
              thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
            },
          }),
        { maxAttempts: 2, baseDelayMs: 800 }
      );

      const raw = (response.text ?? '').trim();
      const jsonText = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
      try {
        const parsed = JSON.parse(jsonText) as { title?: string; subtitle?: string; content?: string };
        return {
          title: (parsed.title || topic).trim().slice(0, 140),
          subtitle: (parsed.subtitle || 'مستند مُعد عبر RAVEN | NOVA AI').trim().slice(0, 200),
          content: (parsed.content || raw).trim(),
        };
      } catch {
        return {
          title: topic.slice(0, 120),
          subtitle: 'RAVEN | NOVA AI',
          content: raw || topic,
        };
      }
    },

    async extractMemoryAndSummary(messages) {
      const ai = createSdkClient();
      const transcript = messages
        .slice(-24)
        .map((m) => `${m.role === 'user' ? 'User' : 'RAVEN'}: ${m.content.slice(0, 1000)}`)
        .join('\n\n');

      const response = await withRetry(
        () =>
          ai.models.generateContent({
            model: CHAT_MODEL,
            contents: `حلل هذا الحوار واستخرج:\n1) "summary": ملخصاً مركزاً للسياق والمشروع في سطرين إلى 4 أسطر.\n2) "memories": مصفوفة من 0 إلى 3 حقائق أو تفضيلات دائمة ومهمة عن المستخدم أو مشروعه تستحق الحفظ في الذاكرة الذكية (كل عنصر يحتوي على: title, content, category حيث category واحدة من preference, fact, project, style).\nأعد JSON فقط.\n\n${transcript}`,
            config: {
              responseMimeType: 'application/json',
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          }),
        { maxAttempts: 2, baseDelayMs: 600 }
      );

      const raw = (response.text ?? '').trim();
      const jsonText = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
      let parsed: {
        summary?: string;
        memories?: { title?: string; content?: string; category?: string }[];
      } = {};
      try {
        parsed = JSON.parse(jsonText) as typeof parsed;
      } catch {
        parsed = { summary: raw.slice(0, 600), memories: [] };
      }

      const cleanMemories = Array.isArray(parsed.memories)
        ? parsed.memories
            .filter((m) => m && typeof m.title === 'string' && typeof m.content === 'string')
            .slice(0, 3)
            .map((m) => ({
              title: m.title!.trim().slice(0, 110),
              content: m.content!.trim().slice(0, 1200),
              category: (
                m.category === 'preference' ||
                m.category === 'fact' ||
                m.category === 'project' ||
                m.category === 'style'
                  ? m.category
                  : 'fact'
              ) as 'preference' | 'fact' | 'project' | 'style',
            }))
        : [];

      return {
        summary: typeof parsed.summary === 'string' ? parsed.summary.trim().slice(0, 1800) : '',
        memories: cleanMemories,
      };
    },

    async synthesizeSpeech(text: string, tone: VoiceTone) {
      const ai = createSdkClient('v1beta');
      const profile = VOICE_PROFILES[tone] ?? VOICE_PROFILES.calm;

      const callTts = (includeSpeechMetadata: boolean) =>
        ai.models.generateContent({
          model: TTS_MODEL,
          contents: [
            {
              role: 'user',
              parts: [
                includeSpeechMetadata
                  ? {
                      text,
                      speechMetadata: {
                        style: profile.style,
                      },
                    }
                  : {
                      text,
                    },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: profile.voiceName,
                },
              },
            },
          },
        });

      let response;
      try {
        response = await withRetry(() => callTts(true), {
          maxAttempts: 3,
          baseDelayMs: 900,
        });
      } catch (err) {
        const raw = extractRawErrorMessage(err);
        if (raw.includes('speechMetadata')) {
          response = await withRetry(() => callTts(false), {
            maxAttempts: 3,
            baseDelayMs: 900,
          });
        } else {
          throw err;
        }
      }

      const audioPart = response.candidates?.[0]?.content?.parts?.find((p) =>
        Boolean(p.inlineData?.data)
      );
      const base64Audio = audioPart?.inlineData?.data;
      if (!base64Audio) {
        throw new Error('EMPTY_AUDIO_RESPONSE');
      }

      return {
        audioBase64: base64Audio,
        mimeType: audioPart?.inlineData?.mimeType || 'audio/wav',
      };
    },

    async transcribeAudio(audioBase64: string, mimeType: string, languageHint?: string) {
      const ai = createSdkClient();
      const hint =
        languageHint === 'en-US'
          ? 'Transcribe the spoken English audio accurately. Return only the spoken transcript.'
          : 'أفرغ الكلام العربي المنطوق بدقة تامة، بما في ذلك اللهجة العراقية أو الفصحى أو الكلمات الإنجليزية المختلطة. أعد النص المفرّغ فقط دون أي شرح إضافي.';

      const response = await withRetry(
        () =>
          ai.models.generateContent({
            model: TRANSCRIBE_MODEL,
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: audioBase64,
                  },
                },
                { text: hint },
              ],
            },
          }),
        { maxAttempts: 3, baseDelayMs: 800 }
      );

      return (response.text ?? '').trim();
    },

    async openLiveVoiceSession(tone: VoiceTone, callbacks: LiveVoiceCallbacks) {
      const profile = VOICE_PROFILES[tone] ?? VOICE_PROFILES.calm;

      const connectWithApiVersion = async (apiVersion: 'v1beta' | 'v1alpha') => {
        const ai = createSdkClient(apiVersion);
        let setupCompleted = false;
        let capturedHandshakeError: unknown = null;

        try {
          const session = await ai.live.connect({
            model: LIVE_VOICE_MODEL,
            config: {
              responseModalities: [Modality.AUDIO],
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: profile.voiceName,
                  },
                },
              },
              systemInstruction: RAVEN_LIVE_VOICE_INSTRUCTION,
            },
            callbacks: {
              onopen: () => {
                // Ready will be emitted once connect() finishes setupComplete
              },
              onmessage: (message: LiveServerMessage) => {
                const serverContent = message.serverContent;
                if (!serverContent) return;

                if (serverContent.inputTranscription?.text) {
                  callbacks.onInputTranscript(serverContent.inputTranscription.text);
                }
                if (serverContent.outputTranscription?.text) {
                  callbacks.onOutputTranscript(serverContent.outputTranscription.text);
                }

                if (serverContent.interrupted) {
                  callbacks.onInterrupted();
                }

                for (const part of serverContent.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    callbacks.onAudioChunk(part.inlineData.data);
                  }
                }

                if (serverContent.turnComplete) {
                  callbacks.onTurnComplete();
                }
              },
              onerror: (event: unknown) => {
                if (!setupCompleted) {
                  capturedHandshakeError = event;
                  return;
                }
                console.error('RAVEN live voice session error:', event);
                const formatted = formatRavenPublicError(event);
                callbacks.onError(formatted.message);
              },
              onclose: () => {
                if (!setupCompleted) return;
                callbacks.onClose();
              },
            },
          });

          setupCompleted = true;
          callbacks.onOpen?.();
          return session;
        } catch (err) {
          throw capturedHandshakeError ?? err;
        }
      };

      let session;
      try {
        session = await connectWithApiVersion('v1beta');
      } catch (firstErr) {
        const msg = extractRawErrorMessage(firstErr);
        if (msg.includes('404') || msg.toUpperCase().includes('NOT_FOUND')) {
          session = await connectWithApiVersion('v1alpha');
        } else {
          throw firstErr;
        }
      }

      return {
        sendAudioChunk: (base64Pcm16k: string) => {
          session.sendRealtimeInput({
            audio: {
              data: base64Pcm16k,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        },
        sendTextTurn: (text: string) => {
          session.sendRealtimeInput({ text });
        },
        close: () => {
          try {
            session.close();
          } catch {
            // Session already closed
          }
        },
      };
    },
  };
}
