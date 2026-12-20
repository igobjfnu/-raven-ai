import type { ChatMessage, Conversation } from '../types/chat';

function formatArabicDateTime(ms: number): string {
  try {
    return new Intl.DateTimeFormat('ar-SA', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

function buildSafeFilename(title: string): string {
  const cleaned = title
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 48);
  return cleaned || 'conversation';
}

export function exportConversationAsTxt(
  conversation: Conversation | null,
  messages: ChatMessage[],
  userLabel: string
): void {
  if (messages.length === 0) return;

  const title = conversation?.title || 'محادثة RAVEN';
  const exportedAt = formatArabicDateTime(Date.now());
  const separator = '============================================================';
  const lineSeparator = '------------------------------------------------------------';

  const headerLines = [
    'RAVEN | NOVA AI — سجل المحادثة',
    separator,
    `العنوان: ${title}`,
    `المستخدم: ${userLabel}`,
    `تاريخ التصدير: ${exportedAt}`,
    `عدد الرسائل: ${messages.length}`,
    separator,
    '',
  ];

  const bodyLines = messages.flatMap((msg) => {
    const speaker = msg.role === 'user' ? 'المستخدم' : 'RAVEN (NOVA AI)';
    const time = formatArabicDateTime(msg.createdAtMs);
    const attachmentLine =
      msg.attachments && msg.attachments.length > 0
        ? `[مرفقات: ${msg.attachments.map((a) => a.name).join('، ')}]`
        : null;
    return [
      `[${speaker}] · ${time}`,
      ...(attachmentLine ? [attachmentLine] : []),
      msg.content,
      '',
      lineSeparator,
      '',
    ];
  });

  const textOutput = [...headerLines, ...bodyLines].join('\n');
  const blob = new Blob(['\uFEFF' + textOutput], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = `RAVEN-${buildSafeFilename(title)}.txt`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportConversationAsPdf(title: string): void {
  const previousTitle = document.title;
  document.title = `RAVEN - ${title || 'محادثة'}`;
  window.print();
  setTimeout(() => {
    document.title = previousTitle;
  }, 500);
}
