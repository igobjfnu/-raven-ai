export type QuotaCategory = 'chat' | 'search' | 'tts' | 'transcribe' | 'docs' | 'live';

interface DailyBucket {
  dayKey: string;
  counts: Record<QuotaCategory, number>;
}

const DAILY_LIMITS: Record<QuotaCategory, number> = {
  chat: 120,
  search: 45,
  tts: 60,
  transcribe: 60,
  docs: 80,
  live: 25,
};

const MINUTE_LIMITS: Record<QuotaCategory, number> = {
  chat: 24,
  search: 12,
  tts: 20,
  transcribe: 20,
  docs: 20,
  live: 8,
};

const minuteStore = new Map<string, number[]>();
const dailyStore = new Map<string, DailyBucket>();

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export interface QuotaCheckResult {
  allowed: boolean;
  reason?: string;
  retryAfterSeconds?: number;
}

export function consumeFairQuota(uid: string, category: QuotaCategory): QuotaCheckResult {
  const now = Date.now();
  const minuteKey = `${category}:${uid}`;
  const recentTimestamps = (minuteStore.get(minuteKey) ?? []).filter((ts) => now - ts < 60_000);
  const minuteMax = MINUTE_LIMITS[category];

  if (recentTimestamps.length >= minuteMax) {
    minuteStore.set(minuteKey, recentTimestamps);
    const oldest = recentTimestamps[0] ?? now;
    const retryAfterSeconds = Math.max(5, Math.ceil((60_000 - (now - oldest)) / 1000));
    return {
      allowed: false,
      retryAfterSeconds,
      reason:
        'وصلت إلى الحد السريع للطلبات المجانية في الدقيقة الحالية. يرجى الانتظار قليلاً للحفاظ على استقرار الحصة المتاحة.',
    };
  }

  const today = getTodayKey();
  let bucket = dailyStore.get(uid);
  if (!bucket || bucket.dayKey !== today) {
    bucket = {
      dayKey: today,
      counts: { chat: 0, search: 0, tts: 0, transcribe: 0, docs: 0, live: 0 },
    };
    dailyStore.set(uid, bucket);
  }

  const dailyMax = DAILY_LIMITS[category];
  if (bucket.counts[category] >= dailyMax) {
    return {
      allowed: false,
      reason:
        'تم استهلاك الحصة اليومية العادلة لهذه الخدمة في النسخة المجانية من RAVEN. يمكنك متابعة استعراض محادثاتك ومكتبتك، أو المحاولة غداً عند تجدد الحصة.',
    };
  }

  recentTimestamps.push(now);
  minuteStore.set(minuteKey, recentTimestamps);
  bucket.counts[category] += 1;

  if (bucket.counts[category] % 10 === 0) {
    console.info('[RAVEN-QUOTA]', {
      uid,
      day: today,
      category,
      used: bucket.counts[category],
      limit: dailyMax,
    });
  }

  return { allowed: true };
}
