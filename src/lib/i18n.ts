import type { AppLanguage } from '../types/chat';

export function getPersonalizedGreeting(displayName: string, lang: AppLanguage): string {
  const hour = new Date().getHours();
  const cleanName = displayName.trim() || (lang === 'en' ? 'Friend' : 'صديقي');

  if (lang === 'en') {
    if (hour < 12) return `Good morning, ${cleanName}`;
    if (hour < 18) return `Good afternoon, ${cleanName}`;
    return `Good evening, ${cleanName}`;
  }

  if (hour < 12) return `صباح الخير، ${cleanName}`;
  if (hour < 17) return `نهارك سعيد، ${cleanName}`;
  return `مساء الخير، ${cleanName}`;
}

export function downloadBase64File(base64: string, mimeType: string, fileName: string): void {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadTextFile(
  content: string,
  fileName: string,
  mimeType = 'text/plain;charset=utf-8'
): void {
  const blob = new Blob(['\uFEFF' + content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function consumeSseChatStream(params: {
  token: string;
  body: Record<string, unknown>;
  onText: (accumulated: string) => void;
  onSources?: (sources: { title: string; url: string }[]) => void;
  signal?: AbortSignal;
}): Promise<string> {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.token}`,
    },
    body: JSON.stringify(params.body),
    signal: params.signal,
  });

  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'تعذر تنفيذ الطلب عبر RAVEN حالياً.');
  }

  if (!response.body) {
    throw new Error('لم يتم استلام استجابة من الخادم.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let accumulated = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const jsonStr = trimmed.slice(5).trim();
      if (!jsonStr) continue;

      let payload: {
        text?: string;
        sources?: { title: string; url: string }[];
        error?: string;
      };
      try {
        payload = JSON.parse(jsonStr) as typeof payload;
      } catch {
        continue;
      }

      if (payload.error) {
        throw new Error(payload.error);
      }
      if (Array.isArray(payload.sources) && params.onSources) {
        params.onSources(payload.sources);
      }
      if (payload.text) {
        accumulated += payload.text;
        params.onText(accumulated);
      }
    }
  }

  return accumulated;
}

export const UI_LABELS = {
  ar: {
    chat: 'المحادثة',
    images: 'استوديو الصور',
    documents: 'إنشاء الملفات',
    codelab: 'مختبر البرمجة',
    datalab: 'تحليل البيانات',
    library: 'المكتبة والذاكرة',
    newChat: 'محادثة جديدة',
    settings: 'الإعدادات',
    signOut: 'تسجيل الخروج',
    webSearch: 'بحث الويب',
    pinned: 'المثبتة',
    archived: 'المؤرشفة',
    allProjects: 'الكل',
  },
  en: {
    chat: 'Chat',
    images: 'Image Studio',
    documents: 'Document Studio',
    codelab: 'Code Lab',
    datalab: 'Data Lab',
    library: 'Library & Memory',
    newChat: 'New Chat',
    settings: 'Settings',
    signOut: 'Sign Out',
    webSearch: 'Web Search',
    pinned: 'Pinned',
    archived: 'Archived',
    allProjects: 'All',
  },
} as const;
